use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherProfile {
    pub id: String,
    pub name: String,
    pub mc_version: String,
    pub loader: String,
    pub loader_version: String,
    pub memory_mb: u32,
    pub jvm_preset: String,
    pub enabled_mods: Vec<String>,
    pub active_shader: Option<String>,
    pub last_played: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HudModuleConfig {
    pub id: String,
    pub label: String,
    pub enabled: bool,
    pub x: u32,
    pub y: u32,
    pub scale: f32,
    pub accent_color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientHudConfig {
    pub custom_main_menu: bool,
    pub keystrokes_show_cps: bool,
    pub keystrokes_show_space: bool,
    pub zoom_key: String,
    pub toggle_sprint: bool,
    pub fullbright: bool,
    pub minimal_notifications: bool,
    pub modules: Vec<HudModuleConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkinEntry {
    pub id: String,
    pub name: String,
    pub variant: String, // "classic" | "slim"
    pub texture_data_url: Option<String>,
    pub head_color: String,
    pub accent_color: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupCache {
    pub active_profile_id: String,
    pub java_path: Option<String>,
    #[serde(default)]
    pub azure_client_id: String,
    #[serde(default)]
    pub account_name: Option<String>,
    #[serde(default)]
    pub account_uuid: Option<String>,
    pub close_on_launch: bool,
    pub prewarm_manifest_cache: bool,
    #[serde(default)]
    pub reduce_animations: bool,
    pub profiles: Vec<LauncherProfile>,
    pub hud: ClientHudConfig,
    pub skins: Vec<SkinEntry>,
}

pub fn app_data_dir() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("VeloxLauncher");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn cache_file_path() -> PathBuf {
    let dir = app_data_dir().join("cache");
    let _ = fs::create_dir_all(&dir);
    dir.join("startup_state.json")
}

pub fn client_config_path(profile_id: &str) -> PathBuf {
    let dir = app_data_dir()
        .join("instances")
        .join(profile_id)
        .join("config");
    let _ = fs::create_dir_all(&dir);
    dir.join("velox-client.json")
}

pub const DEFAULT_AZURE_CLIENT_ID: &str = "5340ef7d-e056-4a03-9387-e0b4cdffcbcc";

pub fn default_startup_cache(detected_java: Option<String>) -> StartupCache {
    StartupCache {
        active_profile_id: "velox-1.21.4".into(),
        java_path: detected_java,
        azure_client_id: DEFAULT_AZURE_CLIENT_ID.into(),
        account_name: None,
        account_uuid: None,
        close_on_launch: false,
        prewarm_manifest_cache: true,
        reduce_animations: false,
        profiles: vec![
            LauncherProfile {
                id: "velox-1.21.4".into(),
                name: "Velox Engine 1.21.4".into(),
                mc_version: "1.21.4".into(),
                loader: "fabric".into(),
                loader_version: "0.16.10".into(),
                memory_mb: 4096,
                jvm_preset: "zgc-gen".into(),
                enabled_mods: vec![
                    "sodium".into(),
                    "iris".into(),
                    "lithium".into(),
                    "ferrite-core".into(),
                    "immediatelyfast".into(),
                    "entityculling".into(),
                ],
                active_shader: Some("ComplementaryReimagined_r5.4.zip".into()),
                last_played: None,
            },
            LauncherProfile {
                id: "velox-1.21.1".into(),
                name: "Velox PvP 1.21.1".into(),
                mc_version: "1.21.1".into(),
                loader: "fabric".into(),
                loader_version: "0.16.10".into(),
                memory_mb: 4096,
                jvm_preset: "zgc-gen".into(),
                enabled_mods: vec![
                    "sodium".into(),
                    "lithium".into(),
                    "ferrite-core".into(),
                    "immediatelyfast".into(),
                    "entityculling".into(),
                ],
                active_shader: None,
                last_played: None,
            },
        ],
        hud: ClientHudConfig {
            custom_main_menu: true,
            keystrokes_show_cps: true,
            keystrokes_show_space: true,
            zoom_key: "C".into(),
            toggle_sprint: true,
            fullbright: true,
            minimal_notifications: true,
            modules: vec![
                HudModuleConfig {
                    id: "keystrokes".into(),
                    label: "Teclas (Keystrokes)".into(),
                    enabled: true,
                    x: 82,
                    y: 74,
                    scale: 1.0,
                    accent_color: "#38bdf8".into(),
                },
                HudModuleConfig {
                    id: "fps".into(),
                    label: "Contador de FPS".into(),
                    enabled: true,
                    x: 4,
                    y: 6,
                    scale: 1.0,
                    accent_color: "#34d399".into(),
                },
                HudModuleConfig {
                    id: "cps".into(),
                    label: "Cliques por Segundo (CPS)".into(),
                    enabled: true,
                    x: 4,
                    y: 18,
                    scale: 1.0,
                    accent_color: "#38bdf8".into(),
                },
                HudModuleConfig {
                    id: "coords".into(),
                    label: "Coordenadas & Bioma".into(),
                    enabled: true,
                    x: 4,
                    y: 30,
                    scale: 0.95,
                    accent_color: "#a78bfa".into(),
                },
                HudModuleConfig {
                    id: "ping".into(),
                    label: "Ping / Latência".into(),
                    enabled: true,
                    x: 84,
                    y: 6,
                    scale: 1.0,
                    accent_color: "#fbbf24".into(),
                },
                HudModuleConfig {
                    id: "armor".into(),
                    label: "Armor & Status HUD".into(),
                    enabled: true,
                    x: 4,
                    y: 76,
                    scale: 1.0,
                    accent_color: "#f472b6".into(),
                },
                HudModuleConfig {
                    id: "crosshair".into(),
                    label: "Mira Customizada".into(),
                    enabled: true,
                    x: 50,
                    y: 50,
                    scale: 1.0,
                    accent_color: "#ffffff".into(),
                },
            ],
        },
        skins: vec![
            SkinEntry {
                id: "velox-cyber".into(),
                name: "Velox Cyber".into(),
                variant: "slim".into(),
                texture_data_url: None,
                head_color: "#1e293b".into(),
                accent_color: "#38bdf8".into(),
                active: true,
            },
            SkinEntry {
                id: "emerald-knight".into(),
                name: "Emerald Knight".into(),
                variant: "classic".into(),
                texture_data_url: None,
                head_color: "#064e3b".into(),
                accent_color: "#34d399".into(),
                active: false,
            },
            SkinEntry {
                id: "obsidian-pvper".into(),
                name: "Obsidian PvP".into(),
                variant: "slim".into(),
                texture_data_url: None,
                head_color: "#18181b".into(),
                accent_color: "#a78bfa".into(),
                active: false,
            },
        ],
    }
}

/// Fast synchronous cold-start read: zero network I/O on startup.
pub fn load_startup_cache(detected_java: Option<String>) -> StartupCache {
    let path = cache_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<StartupCache>(&raw) {
            if parsed.azure_client_id.trim().is_empty() {
                parsed.azure_client_id = DEFAULT_AZURE_CLIENT_ID.into();
            }
            return parsed;
        }
    }
    let fresh = default_startup_cache(detected_java);
    let _ = save_startup_cache(&fresh);
    fresh
}

pub fn save_startup_cache(state: &StartupCache) -> Result<(), String> {
    let path = cache_file_path();
    let payload = serde_json::to_string_pretty(state).map_err(|e| e.to_string())?;
    fs::write(path, payload).map_err(|e| e.to_string())?;

    // Mirror client HUD config into the active instance folder so an in-game Fabric mod picks it up instantly
    let hud_path = client_config_path(&state.active_profile_id);
    let hud_json = serde_json::to_string_pretty(&state.hud).map_err(|e| e.to_string())?;
    fs::write(hud_path, hud_json).map_err(|e| e.to_string())?;
    Ok(())
}
