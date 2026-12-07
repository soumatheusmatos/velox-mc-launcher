use serde::Serialize;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::path::PathBuf;
#[cfg(target_os = "windows")]
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BedrockInfo {
    pub installed: bool,
    pub version: Option<String>,
    pub data_dir: Option<String>,
}

#[cfg(target_os = "windows")]
fn bedrock_com_mojang_dir() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| {
        d.join("Packages")
            .join("Microsoft.MinecraftUWP_8wekyb3d8bbwe")
            .join("LocalState")
            .join("games")
            .join("com.mojang")
    })
}

fn detect_bedrock_sync() -> BedrockInfo {
    #[cfg(target_os = "windows")]
    {
        let data_dir = bedrock_com_mojang_dir()
            .filter(|p| p.exists())
            .map(|p| p.to_string_lossy().to_string());

        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-AppxPackage -Name Microsoft.MinecraftUWP).Version",
        ]);
        cmd.creation_flags(CREATE_NO_WINDOW);

        let version = cmd.output().ok().and_then(|out| {
            if !out.status.success() {
                return None;
            }
            let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if text.is_empty() {
                None
            } else {
                Some(text.lines().next().unwrap_or(&text).trim().to_string())
            }
        });

        let installed = version.is_some();
        BedrockInfo {
            installed,
            version,
            data_dir,
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        BedrockInfo {
            installed: false,
            version: None,
            data_dir: None,
        }
    }
}

/// Detects official Minecraft: Bedrock Edition (for Windows) asynchronously without blocking UI or popping CMD windows.
pub async fn detect_bedrock_edition_async() -> BedrockInfo {
    tokio::task::spawn_blocking(detect_bedrock_sync)
        .await
        .unwrap_or(BedrockInfo {
            installed: false,
            version: None,
            data_dir: None,
        })
}

/// Launches official installed Minecraft: Bedrock Edition (Microsoft.MinecraftUWP) via URI protocol.
pub async fn launch_bedrock_edition_async() -> Result<String, String> {
    let info = detect_bedrock_edition_async().await;
    if !info.installed {
        return Err(
            "Minecraft: Bedrock Edition (for Windows) não está instalado. Instale pela Microsoft Store para jogar."
                .into(),
        );
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg("minecraft://")
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Falha ao iniciar Minecraft Bedrock: {}", e))?;

        crate::discord_rpc::set_playing_presence("Bedrock", "Minecraft for Windows");

        Ok(format!(
            "Minecraft: Bedrock Edition ({}) iniciado!",
            info.version.unwrap_or_else(|| "Windows".to_string())
        ))
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = info;
        Err("Minecraft: Bedrock Edition está disponível apenas no Windows.".into())
    }
}

/// Opens the official Bedrock `com.mojang` folder (worlds, resource_packs, behavior_packs) in Windows Explorer.
pub fn open_bedrock_directory() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let dir = bedrock_com_mojang_dir().ok_or_else(|| {
            "Não foi possível localizar o diretório LocalAppData.".to_string()
        })?;
        if !dir.exists() {
            return Err(
                "Pasta com.mojang não encontrada. Abra o Minecraft Bedrock pelo menos uma vez para criá-la."
                    .into(),
            );
        }
        Command::new("explorer.exe")
            .arg(&dir)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Falha ao abrir pasta com.mojang: {}", e))?;
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("Pasta com.mojang do Bedrock está disponível apenas no Windows.".into())
    }
}
