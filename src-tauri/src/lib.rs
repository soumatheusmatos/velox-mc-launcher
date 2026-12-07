mod cache;
mod java;
mod launcher;
mod modrinth;

use cache::{load_startup_cache, save_startup_cache, StartupCache};
use java::{detect_java_installations, JavaInstallation};
use launcher::{prepare_fast_launch, warm_mojang_manifest_cache, LaunchPreparationReport};
use modrinth::{search_modrinth, ModrinthModInfo};
use std::time::Instant;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BootstrapPayload {
    state: StartupCache,
    java_installations: Vec<JavaInstallation>,
    cold_start_ms: u128,
}

#[tauri::command]
fn bootstrap_launcher() -> BootstrapPayload {
    let start = Instant::now();
    let java_installations = detect_java_installations();
    let preferred_java = java_installations.first().map(|j| j.path.clone());
    let state = load_startup_cache(preferred_java);
    BootstrapPayload {
        state,
        java_installations,
        cold_start_ms: start.elapsed().as_millis(),
    }
}

#[tauri::command]
fn persist_launcher_state(state: StartupCache) -> Result<(), String> {
    save_startup_cache(&state)
}

#[tauri::command]
async fn warm_cache_background() -> Result<String, String> {
    warm_mojang_manifest_cache().await
}

#[tauri::command]
async fn search_mods(
    query: String,
    mc_version: String,
    project_type: String,
) -> Result<Vec<ModrinthModInfo>, String> {
    search_modrinth(&query, &mc_version, &project_type).await
}

#[tauri::command]
async fn prepare_launch(
    profile: cache::LauncherProfile,
    has_official_token: bool,
) -> Result<LaunchPreparationReport, String> {
    prepare_fast_launch(profile, has_official_token).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            bootstrap_launcher,
            persist_launcher_state,
            warm_cache_background,
            search_mods,
            prepare_launch
        ])
        .run(tauri::generate_context!())
        .expect("error while running Velox Launcher");
}
