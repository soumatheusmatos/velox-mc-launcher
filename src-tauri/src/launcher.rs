use serde::Serialize;
use std::fs;
use std::time::Instant;

use crate::accounts::{has_licensed_environment, load_accounts_store, AccountKind};
use crate::auth::ensure_valid_microsoft_session;
use crate::cache::{app_data_dir, LauncherProfile};
use crate::java::recommended_jvm_args;
use crate::modrinth::ensure_mod_installed;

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
    pub mods_ready: usize,
    pub mods_from_cache: usize,
    pub jvm_args: Vec<String>,
    pub elapsed_ms: u128,
    pub message: String,
}

/// Refreshes Mojang's official version manifest in the background and caches it locally.
pub async fn warm_mojang_manifest_cache() -> Result<String, String> {
    let cache_path = app_data_dir().join("cache").join("version_manifest_v2.json");
    let client = reqwest::Client::builder()
        .user_agent("VeloxMC/0.3.0")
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

/// Prepares the optimized Fabric + Sodium/Iris engine for either an official Microsoft account
/// (with automatic token renewal & license verification) or an independent local offline profile
/// (strictly for licensed local installations without fabricating official tokens).
pub async fn prepare_fast_launch(
    profile: LauncherProfile,
    account_id: Option<String>,
    azure_client_id: String,
) -> Result<LaunchPreparationReport, String> {
    let start = Instant::now();
    let store = load_accounts_store();

    let resolved_id = account_id.or(store.active_account_id.clone());
    let active_account = resolved_id
        .as_deref()
        .and_then(|id| store.accounts.iter().find(|a| a.id == id).cloned());

    // Sync open-source Modrinth performance mods in parallel
    let mut handles = Vec::new();
    for slug in profile.enabled_mods.clone() {
        let profile_id = profile.id.clone();
        let mc_version = profile.mc_version.clone();
        handles.push(tokio::spawn(async move {
            ensure_mod_installed(&profile_id, &slug, &mc_version).await
        }));
    }

    let mut mods_ready = 0usize;
    let mut mods_from_cache = 0usize;
    for handle in handles {
        if let Ok(Ok(res)) = handle.await {
            mods_ready += 1;
            if res.cached {
                mods_from_cache += 1;
            }
        }
    }

    let jvm_args = recommended_jvm_args(&profile.jvm_preset, profile.memory_mb);

    let report = match active_account {
        Some(acc) if acc.kind == AccountKind::Microsoft => {
            let refreshed = ensure_valid_microsoft_session(&azure_client_id, &acc.id).await?;
            let elapsed_ms = start.elapsed().as_millis();
            LaunchPreparationReport {
                profile_id: profile.id,
                mc_version: profile.mc_version,
                loader: format!("{} {}", profile.loader, profile.loader_version),
                auth_mode: "microsoft".into(),
                player_name: Some(refreshed.username.clone()),
                player_uuid: Some(refreshed.uuid.clone()),
                license_verified: refreshed.license_verified,
                ready_to_launch: refreshed.license_verified,
                mods_ready,
                mods_from_cache,
                jvm_args,
                elapsed_ms,
                message: format!(
                    "Sessão oficial Microsoft ({}) validada e engine pronta em {} ms ({} mods em cache).",
                    refreshed.username, elapsed_ms, mods_from_cache
                ),
            }
        }
        Some(acc) => {
            let licensed_env = has_licensed_environment(&store);
            let elapsed_ms = start.elapsed().as_millis();
            let message = if licensed_env {
                format!(
                    "Perfil offline \"{}\" pronto para instalação licenciada local em {} ms (sem token Microsoft fabricado).",
                    acc.username, elapsed_ms
                )
            } else {
                format!(
                    "Perfil offline \"{}\" preparado em {} ms. Para iniciar o jogo no modo offline, conecte uma conta Microsoft licenciada ao menos uma vez ou utilize uma instalação oficial local do Minecraft.",
                    acc.username, elapsed_ms
                )
            };
            LaunchPreparationReport {
                profile_id: profile.id,
                mc_version: profile.mc_version,
                loader: format!("{} {}", profile.loader, profile.loader_version),
                auth_mode: "offline".into(),
                player_name: Some(acc.username),
                player_uuid: Some(acc.uuid),
                license_verified: licensed_env,
                ready_to_launch: licensed_env,
                mods_ready,
                mods_from_cache,
                jvm_args,
                elapsed_ms,
                message,
            }
        }
        None => {
            let elapsed_ms = start.elapsed().as_millis();
            LaunchPreparationReport {
                profile_id: profile.id,
                mc_version: profile.mc_version,
                loader: format!("{} {}", profile.loader, profile.loader_version),
                auth_mode: "none".into(),
                player_name: None,
                player_uuid: None,
                license_verified: false,
                ready_to_launch: false,
                mods_ready,
                mods_from_cache,
                jvm_args,
                elapsed_ms,
                message: format!(
                    "Engine pronta em {} ms. Selecione uma conta Microsoft oficial ou um perfil offline na aba Contas.",
                    elapsed_ms
                ),
            }
        }
    };

    Ok(report)
}
