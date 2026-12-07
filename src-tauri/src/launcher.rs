use serde::Serialize;
use std::fs;
use std::time::Instant;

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
    pub mods_ready: usize,
    pub mods_from_cache: usize,
    pub jvm_args: Vec<String>,
    pub elapsed_ms: u128,
    pub requires_microsoft_auth: bool,
    pub message: String,
}

/// Refreshes Mojang's official version manifest in the background and caches it locally.
pub async fn warm_mojang_manifest_cache() -> Result<String, String> {
    let cache_path = app_data_dir().join("cache").join("version_manifest_v2.json");
    let client = reqwest::Client::builder()
        .user_agent("VeloxLauncher/0.1.0")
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

/// Syncs Sodium, Iris, and core Fabric optimizations in parallel and prepares fast JVM arguments.
/// Official Microsoft OAuth access token is required before invoking the Minecraft JVM process.
pub async fn prepare_fast_launch(
    profile: LauncherProfile,
    has_official_token: bool,
) -> Result<LaunchPreparationReport, String> {
    let start = Instant::now();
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
    let elapsed_ms = start.elapsed().as_millis();

    let message = if has_official_token {
        format!(
            "Engine otimizada pronta em {} ms ({} mods sincronizados, {} via cache).",
            elapsed_ms, mods_ready, mods_from_cache
        )
    } else {
        format!(
            "Mods otimizados prontos em {} ms ({} em cache). Conecte sua conta oficial Microsoft para iniciar o jogo.",
            elapsed_ms, mods_from_cache
        )
    };

    Ok(LaunchPreparationReport {
        profile_id: profile.id,
        mc_version: profile.mc_version,
        loader: format!("{} {}", profile.loader, profile.loader_version),
        mods_ready,
        mods_from_cache,
        jvm_args,
        elapsed_ms,
        requires_microsoft_auth: !has_official_token,
        message,
    })
}
