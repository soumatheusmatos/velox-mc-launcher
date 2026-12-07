use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::time::Instant;
use tauri::{AppHandle, Emitter};

use crate::accounts::{
    has_licensed_environment, load_accounts_store, load_secret_tokens, AccountKind,
};
use crate::auth::ensure_valid_microsoft_session;
use crate::cache::{app_data_dir, LauncherProfile};
use crate::discord_rpc::set_playing_presence;
use crate::java::{detect_java_installations, recommended_jvm_args};
use crate::mc_runtime::{launch_minecraft_instance, SpawnGameRequest};
use crate::modrinth::{
    disable_iris_shader, ensure_mod_installed, ensure_shader_installed, reconcile_managed_mods,
    set_active_shader_file_impl,
};

const MOJANG_MANIFEST_URL: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchPreparationReport {
    pub profile_id: String,
    pub mc_version: String,
    pub loader: String,
    pub auth_mode: String, // "microsoft" | "offline" | "none"
    pub player_name: Option<String>,
    pub player_uuid: Option<String>,
    pub license_verified: bool,
    pub ready_to_launch: bool,
    pub launched_pid: Option<u32>,
    pub reused_appdata_mc: bool,
    pub mods_ready: usize,
    pub mods_from_cache: usize,
    pub jvm_args: Vec<String>,
    pub elapsed_ms: u128,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LaunchProgressEvent {
    stage: String,
}

/// Refreshes Mojang's official version manifest in the background and caches it locally.
pub async fn warm_mojang_manifest_cache() -> Result<String, String> {
    let cache_path = app_data_dir().join("cache").join("version_manifest_v2.json");
    let client = reqwest::Client::builder()
        .user_agent("VeloxMC/0.4.0")
        .build()
        .map_err(|e| e.to_string())?;

    let text = client
        .get(MOJANG_MANIFEST_URL)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;

    fs::write(&cache_path, &text).map_err(|e| e.to_string())?;
    Ok(cache_path.to_string_lossy().to_string())
}

fn emit_stage(app: &AppHandle, msg: &str) {
    let _ = app.emit(
        "launch-progress",
        LaunchProgressEvent {
            stage: msg.to_string(),
        },
    );
}

/// Syncs Fabric optimization mods, ensures Mojang/Fabric runtime files (reusing %APPDATA%\.minecraft when available),
/// and launches the actual Minecraft Java process!
pub async fn prepare_and_launch_game(
    app: &AppHandle,
    profile: LauncherProfile,
    account_id: Option<String>,
    azure_client_id: String,
    java_path: Option<String>,
) -> Result<LaunchPreparationReport, String> {
    let start = Instant::now();
    let store = load_accounts_store();

    let resolved_id = account_id.or(store.active_account_id.clone());
    let active_account = resolved_id
        .as_deref()
        .and_then(|id| store.accounts.iter().find(|a| a.id == id).cloned());

    let jvm_args = recommended_jvm_args(&profile.jvm_preset, profile.memory_mb);

    // 1. Validate account session before launching
    let (auth_mode, player_name, player_uuid, license_verified, user_type, access_token) =
        match active_account {
            Some(acc) if acc.kind == AccountKind::Microsoft => {
                emit_stage(app, "Validando sessão oficial Microsoft...");
                let refreshed =
                    ensure_valid_microsoft_session(&azure_client_id, &acc.id).await?;
                let secrets = load_secret_tokens(&refreshed.id)?;
                (
                    "microsoft".to_string(),
                    refreshed.username,
                    refreshed.uuid,
                    refreshed.license_verified,
                    "msa".to_string(),
                    secrets.mc_access_token,
                )
            }
            Some(acc) => {
                let licensed_env = has_licensed_environment(&store);
                if !licensed_env {
                    let elapsed_ms = start.elapsed().as_millis();
                    return Ok(LaunchPreparationReport {
                        profile_id: profile.id,
                        mc_version: profile.mc_version,
                        loader: format!("{} {}", profile.loader, profile.loader_version),
                        auth_mode: "offline".into(),
                        player_name: Some(acc.username),
                        player_uuid: Some(acc.uuid),
                        license_verified: false,
                        ready_to_launch: false,
                        launched_pid: None,
                        reused_appdata_mc: false,
                        mods_ready: 0,
                        mods_from_cache: 0,
                        jvm_args,
                        elapsed_ms,
                        message: "Nenhuma instalação oficial local (.minecraft) ou conta Microsoft licenciada detectada para iniciar o modo offline.".into(),
                    });
                }
                (
                    "offline".to_string(),
                    acc.username,
                    acc.uuid,
                    true,
                    "legacy".to_string(),
                    "0".to_string(),
                )
            }
            None => {
                let elapsed_ms = start.elapsed().as_millis();
                return Ok(LaunchPreparationReport {
                    profile_id: profile.id,
                    mc_version: profile.mc_version,
                    loader: format!("{} {}", profile.loader, profile.loader_version),
                    auth_mode: "none".into(),
                    player_name: None,
                    player_uuid: None,
                    license_verified: false,
                    ready_to_launch: false,
                    launched_pid: None,
                    reused_appdata_mc: false,
                    mods_ready: 0,
                    mods_from_cache: 0,
                    jvm_args,
                    elapsed_ms,
                    message: "Selecione uma conta Microsoft ou um perfil offline para iniciar o jogo.".into(),
                });
            }
        };

    // 2. Sync Fabric API + open-source Modrinth performance mods (only for Fabric profiles)
    let mut mods_ready = 0usize;
    let mut mods_from_cache = 0usize;
    if profile.loader.eq_ignore_ascii_case("fabric") {
        emit_stage(app, "Sincronizando Fabric API, Sodium, Iris e dependências...");
        let mut slugs = profile.enabled_mods.clone();
        if !slugs.is_empty() && !slugs.iter().any(|s| s == "fabric-api") {
            slugs.insert(0, "fabric-api".into());
        }

        let mut handles = Vec::new();
        for slug in slugs {
            let profile_id = profile.id.clone();
            let mc_version = profile.mc_version.clone();
            handles.push(tokio::spawn(async move {
                ensure_mod_installed(&profile_id, &slug, &mc_version).await
            }));
        }

        let mut desired_mod_files: HashSet<String> = HashSet::new();
        let mut had_sync_errors = false;
        for handle in handles {
            match handle.await {
                Ok(Ok(res)) => {
                    mods_ready += 1;
                    if res.cached {
                        mods_from_cache += 1;
                    }
                    for fname in res.all_filenames {
                        desired_mod_files.insert(fname);
                    }
                }
                _ => {
                    had_sync_errors = true;
                }
            }
        }

        // Remove stale Velox-managed mod jars (while never deleting manual user jars)
        reconcile_managed_mods(&profile.id, &desired_mod_files, !had_sync_errors);

        // 2b. Download & pre-configure selected Iris shaderpack from Modrinth, or activate local .zip, or disable shaders
        if let Some(shader_ref) = profile
            .active_shader
            .as_deref()
            .filter(|s| !s.is_empty() && *s != "none")
        {
            if shader_ref.to_lowercase().ends_with(".zip") {
                let _ = set_active_shader_file_impl(&profile.id, Some(shader_ref));
            } else {
                emit_stage(app, &format!("Sincronizando shader Iris ({})...", shader_ref));
                let _ = ensure_shader_installed(&profile.id, shader_ref, &profile.mc_version).await;
            }
        } else {
            disable_iris_shader(&profile.id);
        }
    }

    // 3. Resolve Java 21 path (off main thread if fallback detection is needed)
    let resolved_java = match java_path.filter(|p| !p.trim().is_empty()) {
        Some(p) => p,
        None => tokio::task::spawn_blocking(detect_java_installations)
            .await
            .ok()
            .and_then(|list| list.into_iter().next())
            .map(|j| j.path)
            .ok_or_else(|| {
                "Nenhum Java 21 encontrado. Instale o OpenJDK 21 para rodar o Minecraft 1.21+."
                    .to_string()
            })?,
    };

    // 4. Resolve Mojang + Fabric libraries/assets (reusing %APPDATA%\.minecraft) and spawn Java!
    let spawned = launch_minecraft_instance(
        app,
        SpawnGameRequest {
            profile_id: profile.id.clone(),
            mc_version: profile.mc_version.clone(),
            loader: profile.loader.clone(),
            fabric_loader_version: profile.loader_version.clone(),
            java_path: resolved_java,
            jvm_args: jvm_args.clone(),
            username: player_name.clone(),
            uuid: player_uuid.clone(),
            user_type,
            access_token,
        },
        |stage| emit_stage(app, stage),
    )
    .await?;

    let elapsed_ms = start.elapsed().as_millis();
    set_playing_presence(&profile.mc_version, &profile.name);
    emit_stage(app, &format!("Minecraft iniciado (PID {})!", spawned.pid));

    Ok(LaunchPreparationReport {
        profile_id: profile.id,
        mc_version: profile.mc_version.clone(),
        loader: format!("{} {}", profile.loader, profile.loader_version),
        auth_mode,
        player_name: Some(player_name.clone()),
        player_uuid: Some(player_uuid),
        license_verified,
        ready_to_launch: true,
        launched_pid: Some(spawned.pid),
        reused_appdata_mc: spawned.reused_appdata_mc,
        mods_ready,
        mods_from_cache,
        jvm_args,
        elapsed_ms,
        message: format!(
            "Minecraft {} iniciado como {} (PID {}, {} bibliotecas, {} mods prontos em {} ms)!",
            profile.mc_version,
            player_name,
            spawned.pid,
            spawned.classpath_entries,
            mods_ready,
            elapsed_ms
        ),
    })
}
