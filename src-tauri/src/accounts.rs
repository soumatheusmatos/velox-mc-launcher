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

#[cfg(not(target_os = "windows"))]
pub fn save_secret_tokens(account_id: &str, bundle: &SecretTokenBundle) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, account_id).map_err(|e| e.to_string())?;
    let serialized = serde_json::to_string(bundle).map_err(|e| e.to_string())?;
    entry
        .set_password(&serialized)
        .map_err(|e| format!("Falha ao salvar credenciais no cofre do sistema: {}", e))
}

#[cfg(not(target_os = "windows"))]
pub fn load_secret_tokens(account_id: &str) -> Result<SecretTokenBundle, String> {
    let entry = Entry::new(KEYRING_SERVICE, account_id).map_err(|e| e.to_string())?;
    let raw = entry
        .get_password()
        .map_err(|e| format!("Sessão Microsoft não encontrada no cofre do sistema: {}", e))?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn delete_secret_tokens(account_id: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, account_id).map_err(|e| e.to_string())?;
    entry.delete_credential().map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
mod windows_vault {
    use super::{Entry, SecretTokenBundle, KEYRING_SERVICE};
    use std::sync::Mutex;

    // CredWriteW caps each credential blob at 2,560 bytes. Use binary entries
    // rather than UTF-16 strings; switch slots only after all new parts exist.
    const PART_BYTES: usize = 2048;
    const MAX_PARTS: usize = 32;
    const PREFIX: &str = "velox-vault-v2:";
    const PART_SERVICE: &str = "com.velox.mclauncher.oauth.parts";
    static LOCK: Mutex<()> = Mutex::new(());

    fn manifest(raw: &str) -> Result<Option<(usize, usize)>, String> {
        let Some(value) = raw.strip_prefix(PREFIX) else {
            return Ok(None);
        };
        let (slot, count) = value.split_once(':').unwrap_or(("", ""));
        match (slot.parse::<usize>(), count.parse::<usize>()) {
            (Ok(slot @ 0..=1), Ok(count @ 1..=MAX_PARTS)) => Ok(Some((slot, count))),
            _ => Err("Registro de sessão inválido no cofre do Windows.".into()),
        }
    }

    fn part(id: &str, slot: usize, index: usize) -> Result<Entry, String> {
        Entry::new(PART_SERVICE, &format!("{id}:{slot}:{index}")).map_err(|e| e.to_string())
    }

    fn remove(entry: Entry) -> Result<(), String> {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }

    fn clear(id: &str, slot: usize, count: usize) -> Result<(), String> {
        for i in 0..count {
            remove(part(id, slot, i)?)?;
        }
        Ok(())
    }

    pub fn save_secret_tokens(id: &str, bundle: &SecretTokenBundle) -> Result<(), String> {
        let _lock = LOCK.lock().map_err(|_| "Cofre do Windows indisponível.")?;
        let root = Entry::new(KEYRING_SERVICE, id).map_err(|e| e.to_string())?;
        let previous = match root.get_password() {
            Ok(raw) => manifest(&raw)?,
            Err(keyring::Error::NoEntry) => None,
            Err(e) => return Err(format!("Falha ao acessar o cofre do Windows: {e}")),
        };
        let next = previous.map_or(0, |(slot, _)| 1 - slot);
        let data = serde_json::to_vec(bundle).map_err(|e| e.to_string())?;
        let count = data.chunks(PART_BYTES).len();
        if count == 0 || count > MAX_PARTS {
            return Err("Sessão maior que o limite de armazenamento do Velox.".into());
        }
        let written = (|| -> Result<(), String> {
            for (i, bytes) in data.chunks(PART_BYTES).enumerate() {
                part(id, next, i)?.set_secret(bytes).map_err(|e| e.to_string())?;
            }
            root.set_password(&format!("{PREFIX}{next}:{count}"))
                .map_err(|e| e.to_string())
        })();
        if let Err(e) = written {
            let _ = clear(id, next, count);
            return Err(format!("Falha ao salvar credenciais no cofre do Windows: {e}"));
        }
        if let Some((slot, previous_count)) = previous {
            let _ = clear(id, slot, previous_count);
        }
        Ok(())
    }

    pub fn load_secret_tokens(id: &str) -> Result<SecretTokenBundle, String> {
        let _lock = LOCK.lock().map_err(|_| "Cofre do Windows indisponível.")?;
        let raw = Entry::new(KEYRING_SERVICE, id)
            .and_then(|entry| entry.get_password())
            .map_err(|e| format!("Sessão Microsoft não encontrada no cofre do Windows: {e}"))?;
        let Some((slot, count)) = manifest(&raw)? else {
            // Existing installations can still load the legacy credential.
            return serde_json::from_str(&raw).map_err(|_| "Sessão Microsoft inválida.".into());
        };
        let mut data = Vec::with_capacity(count * PART_BYTES);
        for i in 0..count {
            let bytes = part(id, slot, i)?
                .get_secret()
                .map_err(|e| format!("Sessão Microsoft incompleta no cofre do Windows: {e}"))?;
            if bytes.is_empty() || bytes.len() > PART_BYTES || (i + 1 < count && bytes.len() != PART_BYTES) {
                return Err("Sessão Microsoft inválida no cofre do Windows.".into());
            }
            data.extend(bytes);
        }
        serde_json::from_slice(&data).map_err(|_| "Sessão Microsoft inválida.".into())
    }

    pub fn delete_secret_tokens(id: &str) -> Result<(), String> {
        let _lock = LOCK.lock().map_err(|_| "Cofre do Windows indisponível.")?;
        // Remove both slots, including any parts left by an interrupted save.
        for slot in 0..=1 {
            clear(id, slot, MAX_PARTS)?;
        }
        remove(Entry::new(KEYRING_SERVICE, id).map_err(|e| e.to_string())?)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn manifest_rejects_invalid_slot_or_unbounded_parts() {
            assert_eq!(manifest("velox-vault-v2:1:3").unwrap(), Some((1, 3)));
            assert_eq!(manifest(r#"{"expires_at":1}"#).unwrap(), None);
            assert!(manifest("velox-vault-v2:2:3").is_err());
            assert!(manifest("velox-vault-v2:0:33").is_err());
        }

        #[test]
        #[ignore = "requires a Windows user session with access to Credential Manager"]
        fn windows_vault_large_session_round_trip() {
            let id = format!("velox:test:{}", std::process::id());
            let root = Entry::new(KEYRING_SERVICE, &id).unwrap();
            let legacy = SecretTokenBundle {
                ms_refresh_token: "placeholder".into(),
                mc_access_token: "placeholder".into(),
                expires_at: 1,
            };
            root.set_password(&serde_json::to_string(&legacy).unwrap()).unwrap();
            assert_eq!(load_secret_tokens(&id).unwrap().expires_at, 1);
            let bundle = SecretTokenBundle {
                ms_refresh_token: "á".repeat(2200),
                mc_access_token: "b".repeat(4600),
                expires_at: 2,
            };
            save_secret_tokens(&id, &bundle).unwrap();
            let loaded = load_secret_tokens(&id).unwrap();
            assert_eq!(loaded.ms_refresh_token, bundle.ms_refresh_token);
            assert_eq!(loaded.mc_access_token, bundle.mc_access_token);
            save_secret_tokens(&id, &legacy).unwrap();
            assert_eq!(load_secret_tokens(&id).unwrap().expires_at, 1);
            delete_secret_tokens(&id).unwrap();
            assert!(load_secret_tokens(&id).is_err());
        }
    }
}

#[cfg(target_os = "windows")]
pub use windows_vault::{delete_secret_tokens, load_secret_tokens, save_secret_tokens};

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
