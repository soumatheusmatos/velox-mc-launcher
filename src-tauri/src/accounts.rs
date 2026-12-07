use keyring::Entry;
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::cache::app_data_dir;

const KEYRING_SERVICE: &str = "com.velox.mclauncher.oauth";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AccountKind {
    Microsoft,
    Offline,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredAccount {
    pub id: String,
    pub kind: AccountKind,
    pub username: String,
    pub uuid: String,
    pub skin_url: Option<String>,
    pub skin_variant: Option<String>,
    pub license_verified: bool,
    pub token_expires_at: Option<u64>,
    pub created_at: u64,
    pub last_used_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AccountsStore {
    pub active_account_id: Option<String>,
    pub accounts: Vec<StoredAccount>,
}

/// Sensitive OAuth & Minecraft tokens kept strictly in OS Credential Manager (never sent to UI).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecretTokenBundle {
    pub ms_refresh_token: String,
    pub mc_access_token: String,
    pub expires_at: u64,
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn accounts_file_path() -> PathBuf {
    let dir = app_data_dir().join("auth");
    let _ = fs::create_dir_all(&dir);
    dir.join("accounts.json")
}

pub fn load_accounts_store() -> AccountsStore {
    let path = accounts_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(store) = serde_json::from_str::<AccountsStore>(&raw) {
            return store;
        }
    }
    AccountsStore::default()
}

pub fn save_accounts_store(store: &AccountsStore) -> Result<(), String> {
    let path = accounts_file_path();
    let payload = serde_json::to_string_pretty(store).map_err(|e| e.to_string())?;
    fs::write(path, payload).map_err(|e| e.to_string())
}

/// Standard Minecraft RFC-4122 UUIDv3 derivation for local offline profiles (`OfflinePlayer:<name>`).
pub fn offline_player_uuid(username: &str) -> String {
    let mut hasher = Md5::new();
    hasher.update(format!("OfflinePlayer:{}", username).as_bytes());
    let mut bytes: [u8; 16] = hasher.finalize().into();
    bytes[6] = (bytes[6] & 0x0f) | 0x30; // version 3
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
    format_uuid_bytes(&bytes)
}

pub fn format_uuid_hex(raw: &str) -> String {
    let clean: String = raw.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if clean.len() != 32 {
        return raw.to_string();
    }
    format!(
        "{}-{}-{}-{}-{}",
        &clean[0..8],
        &clean[8..12],
        &clean[12..16],
        &clean[16..20],
        &clean[20..32]
    )
}

fn format_uuid_bytes(b: &[u8; 16]) -> String {
    let h = hex::encode(b);
    format_uuid_hex(&h)
}

pub fn validate_offline_username(username: &str) -> Result<String, String> {
    let trimmed = username.trim();
    if trimmed.len() < 3 || trimmed.len() > 16 {
        return Err("O nome de usuário deve ter entre 3 e 16 caracteres.".into());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        return Err("Use apenas letras, números e underline (_) no nome de usuário.".into());
    }
    Ok(trimmed.to_string())
}

/// Creates and persists an independent local offline profile (no Microsoft/Azure login required).
pub fn create_offline_profile(username: &str) -> Result<AccountsStore, String> {
    let clean_name = validate_offline_username(username)?;
    let uuid = offline_player_uuid(&clean_name);
    let id = format!("offline:{}", clean_name.to_lowercase());
    let now = now_unix_secs();

    let mut store = load_accounts_store();
    if let Some(existing) = store.accounts.iter_mut().find(|a| a.id == id) {
        existing.username = clean_name;
        existing.uuid = uuid;
        existing.last_used_at = now;
    } else {
        store.accounts.push(StoredAccount {
            id: id.clone(),
            kind: AccountKind::Offline,
            username: clean_name,
            uuid,
            skin_url: None,
            skin_variant: None,
            license_verified: false,
            token_expires_at: None,
            created_at: now,
            last_used_at: now,
        });
    }

    store.active_account_id = Some(id);
    save_accounts_store(&store)?;
    Ok(store)
}

pub fn upsert_microsoft_account(
    username: String,
    uuid_raw: String,
    skin_url: Option<String>,
    skin_variant: Option<String>,
    license_verified: bool,
    tokens: SecretTokenBundle,
) -> Result<(AccountsStore, StoredAccount), String> {
    let uuid = format_uuid_hex(&uuid_raw);
    let id = format!("ms:{}", uuid);
    let now = now_unix_secs();

    // Persist sensitive tokens strictly in OS Credential Manager
    save_secret_tokens(&id, &tokens)?;

    let mut store = load_accounts_store();
    let updated = if let Some(existing) = store.accounts.iter_mut().find(|a| a.id == id) {
        existing.username = username;
        existing.skin_url = skin_url;
        existing.skin_variant = skin_variant;
        existing.license_verified = license_verified;
        existing.token_expires_at = Some(tokens.expires_at);
        existing.last_used_at = now;
        existing.clone()
    } else {
        let acc = StoredAccount {
            id: id.clone(),
            kind: AccountKind::Microsoft,
            username,
            uuid,
            skin_url,
            skin_variant,
            license_verified,
            token_expires_at: Some(tokens.expires_at),
            created_at: now,
            last_used_at: now,
        };
        store.accounts.push(acc.clone());
        acc
    };

    store.active_account_id = Some(id);
    save_accounts_store(&store)?;
    Ok((store, updated))
}

pub fn set_active_account(account_id: &str) -> Result<AccountsStore, String> {
    let mut store = load_accounts_store();
    let now = now_unix_secs();
    let found = store
        .accounts
        .iter_mut()
        .find(|a| a.id == account_id)
        .ok_or_else(|| "Conta não encontrada.".to_string())?;
    found.last_used_at = now;
    store.active_account_id = Some(account_id.to_string());
    save_accounts_store(&store)?;
    Ok(store)
}

pub fn update_account_skin(
    account_id: &str,
    skin_url: Option<String>,
    skin_variant: Option<String>,
) -> Result<AccountsStore, String> {
    let mut store = load_accounts_store();
    let found = store
        .accounts
        .iter_mut()
        .find(|a| a.id == account_id)
        .ok_or_else(|| "Conta não encontrada.".to_string())?;
    found.skin_url = skin_url;
    found.skin_variant = skin_variant;
    found.last_used_at = now_unix_secs();
    save_accounts_store(&store)?;
    Ok(store)
}

pub fn remove_account(account_id: &str) -> Result<AccountsStore, String> {
    let mut store = load_accounts_store();
    let removed = store
        .accounts
        .iter()
        .find(|a| a.id == account_id)
        .cloned();

    store.accounts.retain(|a| a.id != account_id);

    if let Some(acc) = removed {
        if acc.kind == AccountKind::Microsoft {
            let _ = delete_secret_tokens(&acc.id);
        }
    }

    if store.active_account_id.as_deref() == Some(account_id) {
        store.active_account_id = store.accounts.first().map(|a| a.id.clone());
    }

    save_accounts_store(&store)?;
    Ok(store)
}

pub fn save_secret_tokens(account_id: &str, bundle: &SecretTokenBundle) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, account_id).map_err(|e| e.to_string())?;
    let serialized = serde_json::to_string(bundle).map_err(|e| e.to_string())?;
    entry
        .set_password(&serialized)
        .map_err(|e| format!("Falha ao salvar credenciais no cofre do sistema: {}", e))
}

pub fn load_secret_tokens(account_id: &str) -> Result<SecretTokenBundle, String> {
    let entry = Entry::new(KEYRING_SERVICE, account_id).map_err(|e| e.to_string())?;
    let raw = entry
        .get_password()
        .map_err(|e| format!("Sessão Microsoft não encontrada no cofre do sistema: {}", e))?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

pub fn delete_secret_tokens(account_id: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, account_id).map_err(|e| e.to_string())?;
    entry.delete_credential().map_err(|e| e.to_string())
}

/// Checks if a local licensed Minecraft installation exists (verified Microsoft account OR existing official .minecraft directory).
pub fn has_licensed_environment(store: &AccountsStore) -> bool {
    if store
        .accounts
        .iter()
        .any(|a| a.kind == AccountKind::Microsoft && a.license_verified)
    {
        return true;
    }

    if let Some(roaming) = dirs::data_dir() {
        let official_mc = roaming.join(".minecraft");
        if official_mc.join("versions").exists() && official_mc.join("launcher_profiles.json").exists()
        {
            return true;
        }
    }

    false
}
