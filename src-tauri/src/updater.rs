use serde::{Deserialize, Serialize};
use std::fs;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

use crate::cache::app_data_dir;

const GITHUB_LATEST_RELEASE_API: &str =
    "https://api.github.com/repos/soumatheusmatos/velox-mc-launcher/releases/latest";

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_notes: String,
    pub download_url: Option<String>,
    pub asset_name: Option<String>,
    pub asset_size: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
}

fn parse_semver(raw: &str) -> (u32, u32, u32) {
    let clean = raw.trim().trim_start_matches('v').trim_start_matches('V');
    let mut parts = clean.split('.');
    let major = parts
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    let minor = parts
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    let patch = parts
        .next()
        .and_then(|s| s.split('-').next())
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    (major, minor, patch)
}

pub async fn check_github_updates() -> Result<UpdateCheckResult, String> {
    let client = reqwest::Client::builder()
        .user_agent("VeloxMC-Updater/0.4.0")
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(GITHUB_LATEST_RELEASE_API)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Falha ao verificar atualizações no GitHub: {}", e))?;

    if resp.status().as_u16() == 404 {
        return Ok(UpdateCheckResult {
            current_version: CURRENT_VERSION.into(),
            latest_version: CURRENT_VERSION.into(),
            update_available: false,
            release_notes: "Você já está na versão mais recente.".into(),
            download_url: None,
            asset_name: None,
            asset_size: None,
        });
    }

    if !resp.status().is_success() {
        return Err(format!("GitHub API retornou status {}", resp.status()));
    }

    let release: GithubRelease = resp.json().await.map_err(|e| e.to_string())?;
    let latest_clean = release
        .tag_name
        .trim()
        .trim_start_matches('v')
        .trim_start_matches('V')
        .to_string();

    let update_available = parse_semver(&latest_clean) > parse_semver(CURRENT_VERSION);

    // Prefer NSIS Windows installer (*-setup.exe), fallback to standalone .exe
    let preferred_asset = release
        .assets
        .iter()
        .find(|a| a.name.to_lowercase().ends_with("-setup.exe"))
        .or_else(|| {
            release
                .assets
                .iter()
                .find(|a| a.name.to_lowercase().ends_with(".exe"))
        });

    Ok(UpdateCheckResult {
        current_version: CURRENT_VERSION.into(),
        latest_version: latest_clean,
        update_available,
        release_notes: release
            .body
            .unwrap_or_else(|| "Nova atualização disponível no GitHub Releases.".into()),
        download_url: preferred_asset.map(|a| a.browser_download_url.clone()),
        asset_name: preferred_asset.map(|a| a.name.clone()),
        asset_size: preferred_asset.map(|a| a.size),
    })
}

/// Downloads the GitHub Release installer/executable and starts the update seamlessly.
pub async fn download_and_install_update(
    download_url: &str,
    asset_name: &str,
) -> Result<String, String> {
    if !download_url.starts_with("https://github.com/soumatheusmatos/velox-mc-launcher/")
        && !download_url.starts_with("https://objects.githubusercontent.com/")
    {
        return Err("URL de atualização não autorizada.".into());
    }

    let updates_dir = app_data_dir().join("updates");
    fs::create_dir_all(&updates_dir).map_err(|e| e.to_string())?;

    let safe_name: String = asset_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    let target_file = updates_dir.join(if safe_name.is_empty() {
        "VeloxMC-update.exe".to_string()
    } else {
        safe_name
    });

    let client = reqwest::Client::builder()
        .user_agent("VeloxMC-Updater/0.4.0")
        .build()
        .map_err(|e| e.to_string())?;

    let bytes = client
        .get(download_url)
        .send()
        .await
        .map_err(|e| format!("Falha ao baixar atualização: {}", e))?
        .error_for_status()
        .map_err(|e| format!("Erro HTTP ao baixar atualização: {}", e))?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;

    fs::write(&target_file, &bytes).map_err(|e| e.to_string())?;

    #[cfg(target_os = "windows")]
    {
        Command::new(&target_file)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Falha ao executar instalador de atualização: {}", e))?;
    }

    Ok(format!(
        "Atualização baixada em {} e instalador iniciado.",
        target_file.to_string_lossy()
    ))
}
