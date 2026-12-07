use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::process::Command;
use tauri::{AppHandle, Emitter};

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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressEvent {
    downloaded: u64,
    total: u64,
    percent: u8,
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
        .user_agent("VeloxMC-Updater/0.7.0")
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

    // Prefer standalone velox-mc-launcher.exe for 100% silent in-place updates (zero NSIS uninstall prompt!),
    // falling back to NSIS *-setup.exe only if standalone .exe is absent.
    let preferred_asset = release
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("velox-mc-launcher.exe"))
        .or_else(|| {
            release.assets.iter().find(|a| {
                let lower = a.name.to_lowercase();
                lower.ends_with(".exe") && !lower.ends_with("-setup.exe")
            })
        })
        .or_else(|| {
            release
                .assets
                .iter()
                .find(|a| a.name.to_lowercase().ends_with("-setup.exe"))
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

/// Streams the GitHub Release binary with live `"update-progress"` events, validates PE header & size,
/// and applies a 100% automatic silent in-place replacement (or silent NSIS `/S` fallback).
pub async fn download_and_install_update(
    app: &AppHandle,
    download_url: &str,
    asset_name: &str,
) -> Result<String, String> {
    if !download_url.starts_with("https://github.com/soumatheusmatos/velox-mc-launcher/")
        && !download_url.starts_with("https://objects.githubusercontent.com/")
        && !download_url.starts_with("https://release-assets.githubusercontent.com/")
    {
        return Err("URL de atualização não autorizada.".into());
    }

    let updates_dir = app_data_dir().join("updates");
    fs::create_dir_all(&updates_dir).map_err(|e| e.to_string())?;

    let is_nsis_setup = asset_name.to_lowercase().ends_with("-setup.exe");
    let safe_name: String = asset_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    let target_file = if is_nsis_setup {
        updates_dir.join(if safe_name.is_empty() {
            "VeloxMC-setup.exe".to_string()
        } else {
            safe_name
        })
    } else {
        updates_dir.join("velox-mc-launcher.new.exe")
    };

    let client = reqwest::Client::builder()
        .user_agent("VeloxMC-Updater/0.7.0")
        .build()
        .map_err(|e| e.to_string())?;

    let mut resp = client
        .get(download_url)
        .send()
        .await
        .map_err(|e| format!("Falha ao baixar atualização: {}", e))?
        .error_for_status()
        .map_err(|e| format!("Erro HTTP ao baixar atualização: {}", e))?;

    let total = resp.content_length().unwrap_or(0);
    let _ = app.emit(
        "update-progress",
        UpdateProgressEvent {
            downloaded: 0,
            total,
            percent: 0,
        },
    );

    let mut file = fs::File::create(&target_file).map_err(|e| e.to_string())?;
    let mut downloaded: u64 = 0;
    let mut header_bytes: Vec<u8> = Vec::with_capacity(2);
    let mut last_emitted_percent: u8 = 0;
    let mut last_emitted_bytes: u64 = 0;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Erro durante download da atualização: {}", e))?
    {
        if header_bytes.len() < 2 {
            let need = 2 - header_bytes.len();
            header_bytes.extend_from_slice(&chunk[..need.min(chunk.len())]);
        }
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;

        let percent = if total > 0 {
            ((downloaded.saturating_mul(100)) / total).min(100) as u8
        } else {
            0
        };

        if (total > 0 && percent > last_emitted_percent)
            || (total == 0 && downloaded.saturating_sub(last_emitted_bytes) >= 262_144)
        {
            last_emitted_percent = percent;
            last_emitted_bytes = downloaded;
            let _ = app.emit(
                "update-progress",
                UpdateProgressEvent {
                    downloaded,
                    total,
                    percent,
                },
            );
        }
    }

    file.flush().map_err(|e| e.to_string())?;
    drop(file);

    // Integrity check: must be > 500 KB and start with valid Windows PE "MZ" header
    if downloaded <= 500_000 || header_bytes.len() < 2 || &header_bytes[0..2] != b"MZ" {
        let _ = fs::remove_file(&target_file);
        return Err(
            "Arquivo de atualização corrompido ou inválido (verificação de integridade PE/MZ falhou)."
                .into(),
        );
    }

    let _ = app.emit(
        "update-progress",
        UpdateProgressEvent {
            downloaded,
            total: if total > 0 { total } else { downloaded },
            percent: 100,
        },
    );

    #[cfg(target_os = "windows")]
    {
        if is_nsis_setup {
            Command::new(&target_file)
                .arg("/S")
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Falha ao executar instalador silencioso: {}", e))?;
        } else {
            let current_exe = std::env::current_exe()
                .map_err(|e| format!("Falha ao localizar executável atual: {}", e))?;
            let script_path = updates_dir.join("apply_update.cmd");
            let script_body = format!(
                "@echo off\r\nsetlocal\r\nset \"SRC={}\"\r\nset \"DST={}\"\r\nfor /L %%i in (1,1,15) do (\r\n  timeout /t 1 /nobreak >nul\r\n  move /Y \"%SRC%\" \"%DST%\" >nul 2>&1\r\n  if not exist \"%SRC%\" goto launched\r\n)\r\n:launched\r\nstart \"\" \"%DST%\"\r\ndel \"%~f0\" >nul 2>&1\r\n",
                target_file.to_string_lossy(),
                current_exe.to_string_lossy()
            );
            fs::write(&script_path, script_body)
                .map_err(|e| format!("Falha ao criar script de atualização: {}", e))?;

            Command::new("cmd")
                .arg("/C")
                .arg(&script_path)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Falha ao iniciar atualização automática: {}", e))?;
        }
    }

    Ok("Atualização baixada com sucesso! Reiniciando o Velox MC...".into())
}
