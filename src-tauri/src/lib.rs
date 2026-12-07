mod accounts;
mod auth;
mod cache;
mod java;
mod launcher;
mod modrinth;

use accounts::{
    create_offline_profile, load_accounts_store, remove_account, set_active_account, AccountsStore,
    StoredAccount,
};
use auth::{
    open_external_url, poll_device_code_login, refresh_microsoft_account, start_device_code_flow,
    DeviceCodeStart, PollLoginResult,
};
use cache::{load_startup_cache, save_startup_cache, StartupCache};
use java::{detect_java_installations, JavaInstallation};
use launcher::{prepare_fast_launch, warm_mojang_manifest_cache, LaunchPreparationReport};
use modrinth::{search_modrinth, ModrinthModInfo};
use std::time::Instant;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BootstrapPayload {
    state: StartupCache,
    accounts: AccountsStore,
    java_installations: Vec<JavaInstallation>,
    cold_start_ms: u128,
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
    let java_installations = detect_java_installations();
    let preferred_java = java_installations.first().map(|j| j.path.clone());
    let state = load_startup_cache(preferred_java);
    let accounts = load_accounts_store();
    BootstrapPayload {
        state,
        accounts,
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
    account_id: Option<String>,
    azure_client_id: String,
) -> Result<LaunchPreparationReport, String> {
    prepare_fast_launch(profile, account_id, azure_client_id).await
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
fn open_url(url: String) -> Result<(), String> {
    open_external_url(&url)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            bootstrap_launcher,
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
            open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running Velox MC");
}
