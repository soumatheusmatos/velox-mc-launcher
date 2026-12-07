mod accounts;
mod auth;
mod cache;
mod discord_rpc;
mod java;
mod launcher;
mod mc_runtime;
mod modrinth;
mod updater;

use accounts::{
    create_offline_profile, load_accounts_store, remove_account, set_active_account, AccountsStore,
    StoredAccount,
};
use auth::{
    open_external_url, poll_device_code_login, refresh_microsoft_account, start_device_code_flow,
    upload_microsoft_skin_png, DeviceCodeStart, PollLoginResult,
};
use cache::{load_startup_cache, save_startup_cache, StartupCache};
use discord_rpc::{init_menu_presence_async, set_menu_presence, set_rpc_enabled};
use java::{detect_java_installations, JavaInstallation};
use launcher::{prepare_and_launch_game, warm_mojang_manifest_cache, LaunchPreparationReport};
use mc_runtime::{list_minecraft_versions, open_instance_directory, MinecraftVersionInfo};
use modrinth::{search_modrinth, ModrinthModInfo};
use std::time::Instant;
use tauri::AppHandle;
use updater::{check_github_updates, download_and_install_update, UpdateCheckResult, CURRENT_VERSION};

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BootstrapPayload {
    state: StartupCache,
    accounts: AccountsStore,
    java_installations: Vec<JavaInstallation>,
    cold_start_ms: u128,
    app_version: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct RefreshResult {
    store: AccountsStore,
    account: StoredAccount,
}

#[tauri::command]
fn bootstrap_launcher() -> BootstrapPayload {
    let start = Instant::now();
    let state = load_startup_cache(None);
    let accounts = load_accounts_store();
    init_menu_presence_async(state.discord_rpc_enabled);
    BootstrapPayload {
        state,
        accounts,
        java_installations: Vec::new(),
        cold_start_ms: start.elapsed().as_millis(),
        app_version: CURRENT_VERSION.to_string(),
    }
}

#[tauri::command]
async fn detect_java_async() -> Vec<JavaInstallation> {
    tokio::task::spawn_blocking(detect_java_installations)
        .await
        .unwrap_or_default()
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
    app: AppHandle,
    profile: cache::LauncherProfile,
    account_id: Option<String>,
    azure_client_id: String,
    java_path: Option<String>,
) -> Result<LaunchPreparationReport, String> {
    prepare_and_launch_game(&app, profile, account_id, azure_client_id, java_path).await
}

#[tauri::command]
fn list_accounts() -> AccountsStore {
    load_accounts_store()
}

#[tauri::command]
fn create_offline_account(username: String) -> Result<AccountsStore, String> {
    create_offline_profile(&username)
}

#[tauri::command]
fn select_account(account_id: String) -> Result<AccountsStore, String> {
    set_active_account(&account_id)
}

#[tauri::command]
fn delete_account(account_id: String) -> Result<AccountsStore, String> {
    remove_account(&account_id)
}

#[tauri::command]
async fn start_microsoft_login(client_id: String) -> Result<DeviceCodeStart, String> {
    start_device_code_flow(&client_id).await
}

#[tauri::command]
async fn poll_microsoft_login(
    client_id: String,
    device_code: String,
) -> Result<PollLoginResult, String> {
    poll_device_code_login(&client_id, &device_code).await
}

#[tauri::command]
async fn refresh_microsoft_session(
    client_id: String,
    account_id: String,
) -> Result<RefreshResult, String> {
    let (store, account) = refresh_microsoft_account(&client_id, &account_id).await?;
    Ok(RefreshResult { store, account })
}

#[tauri::command]
async fn get_minecraft_versions(
    include_snapshots: bool,
) -> Result<Vec<MinecraftVersionInfo>, String> {
    list_minecraft_versions(include_snapshots).await
}

#[tauri::command]
async fn check_updates() -> Result<UpdateCheckResult, String> {
    check_github_updates().await
}

#[tauri::command]
async fn apply_update(
    app: AppHandle,
    download_url: String,
    asset_name: String,
) -> Result<String, String> {
    let msg = download_and_install_update(&download_url, &asset_name).await?;
    // Exit current launcher cleanly after launching the NSIS installer so files can be replaced
    let handle = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(600)).await;
        handle.exit(0);
    });
    Ok(msg)
}

#[tauri::command]
fn set_discord_rpc(enabled: bool) {
    set_rpc_enabled(enabled);
    if enabled {
        set_menu_presence("Pronto para jogar");
    }
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    open_external_url(&url)
}

#[tauri::command]
fn open_instance_folder(profile_id: String) -> Result<(), String> {
    open_instance_directory(&profile_id)
}

#[tauri::command]
async fn upload_microsoft_skin(
    client_id: String,
    account_id: String,
    variant: String,
    png_base64: String,
) -> Result<AccountsStore, String> {
    upload_microsoft_skin_png(&client_id, &account_id, &variant, &png_base64).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            bootstrap_launcher,
            detect_java_async,
            persist_launcher_state,
            warm_cache_background,
            search_mods,
            prepare_launch,
            list_accounts,
            create_offline_account,
            select_account,
            delete_account,
            start_microsoft_login,
            poll_microsoft_login,
            refresh_microsoft_session,
            upload_microsoft_skin,
            get_minecraft_versions,
            check_updates,
            apply_update,
            set_discord_rpc,
            open_url,
            open_instance_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running Velox MC");
}
