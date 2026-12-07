use serde::{Deserialize, Serialize};
use std::process::Command;

const MS_DEVICE_CODE_URL: &str =
    "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const MS_TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const XBL_AUTH_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_AUTH_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCodeStart {
    pub user_code: String,
    pub device_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfficialAccount {
    pub username: String,
    pub uuid: String,
    pub access_token: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PollLoginResult {
    pub status: String, // "pending" | "authorized" | "error"
    pub account: Option<OfficialAccount>,
    pub message: String,
}

#[derive(Debug, Deserialize)]
struct MsDeviceCodeResponse {
    user_code: String,
    device_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: u64,
    message: String,
}

#[derive(Debug, Deserialize)]
struct MsTokenResponse {
    access_token: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("VeloxMC/0.2.0")
        .build()
        .map_err(|e| e.to_string())
}

pub fn open_external_url(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Somente URLs HTTPS são permitidas.".into());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Starts the official Microsoft OAuth 2.0 Device Code Flow for personal Microsoft accounts.
pub async fn start_device_code_flow(client_id: &str) -> Result<DeviceCodeStart, String> {
    let trimmed = client_id.trim();
    if trimmed.is_empty() {
        return Err("Informe um Azure Application (client) ID válido.".into());
    }

    let http = client()?;
    let resp = http
        .post(MS_DEVICE_CODE_URL)
        .form(&[
            ("client_id", trimmed),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Microsoft recusou o Client ID: {}", body));
    }

    let data: MsDeviceCodeResponse = resp.json().await.map_err(|e| e.to_string())?;
    Ok(DeviceCodeStart {
        user_code: data.user_code,
        device_code: data.device_code,
        verification_uri: data.verification_uri,
        expires_in: data.expires_in,
        interval: data.interval,
        message: data.message,
    })
}

/// Checks if the user finished authorizing the device code, then exchanges MS -> XBL -> XSTS -> Minecraft profile.
pub async fn poll_device_code_login(
    client_id: &str,
    device_code: &str,
) -> Result<PollLoginResult, String> {
    let http = client()?;
    let token_resp = http
        .post(MS_TOKEN_URL)
        .form(&[
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
            ("client_id", client_id.trim()),
            ("device_code", device_code),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let ms: MsTokenResponse = token_resp.json().await.map_err(|e| e.to_string())?;
    if let Some(err) = ms.error {
        if err == "authorization_pending" || err == "slow_down" {
            return Ok(PollLoginResult {
                status: "pending".into(),
                account: None,
                message: "Aguardando confirmação no navegador...".into(),
            });
        }
        return Ok(PollLoginResult {
            status: "error".into(),
            account: None,
            message: ms.error_description.unwrap_or(err),
        });
    }

    let ms_access = ms
        .access_token
        .ok_or_else(|| "Token Microsoft ausente na resposta.".to_string())?;

    // 1. Exchange Microsoft token for Xbox Live token
    let xbl_body = serde_json::json!({
        "Properties": {
            "AuthMethod": "RPS",
            "SiteName": "user.auth.xboxlive.com",
            "RpsTicket": format!("d={}", ms_access)
        },
        "RelyingParty": "http://auth.xboxlive.com",
        "TokenType": "JWT"
    });
    let xbl_json: serde_json::Value = http
        .post(XBL_AUTH_URL)
        .json(&xbl_body)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let xbl_token = xbl_json["Token"]
        .as_str()
        .ok_or_else(|| "Falha ao obter token Xbox Live.".to_string())?;
    let user_hash = xbl_json["DisplayClaims"]["xui"][0]["uhs"]
        .as_str()
        .ok_or_else(|| "Falha ao obter user hash Xbox.".to_string())?;

    // 2. Exchange XBL token for XSTS token
    let xsts_body = serde_json::json!({
        "Properties": {
            "SandboxId": "RETAIL",
            "UserTokens": [xbl_token]
        },
        "RelyingParty": "rp://api.minecraftservices.com/",
        "TokenType": "JWT"
    });
    let xsts_json: serde_json::Value = http
        .post(XSTS_AUTH_URL)
        .json(&xsts_body)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let xsts_token = xsts_json["Token"]
        .as_str()
        .ok_or_else(|| "Falha ao obter token XSTS (verifique conta Xbox).".to_string())?;

    // 3. Authenticate with Minecraft Services
    let mc_body = serde_json::json!({
        "identityToken": format!("XBL3.0 x={};{}", user_hash, xsts_token)
    });
    let mc_resp = http
        .post(MC_AUTH_URL)
        .json(&mc_body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !mc_resp.status().is_success() {
        return Err(
            "Mojang recusou o acesso. Verifique se o Azure App ID já foi aprovado no formulário da Mojang."
                .into(),
        );
    }

    let mc_json: serde_json::Value = mc_resp.json().await.map_err(|e| e.to_string())?;
    let mc_token = mc_json["access_token"]
        .as_str()
        .ok_or_else(|| "Token do Minecraft não retornado.".to_string())?
        .to_string();

    // 4. Fetch official Minecraft profile
    let profile_resp = http
        .get(MC_PROFILE_URL)
        .bearer_auth(&mc_token)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !profile_resp.status().is_success() {
        return Err("Esta conta Microsoft não possui licença oficial do Minecraft Java Edition.".into());
    }

    let profile_json: serde_json::Value = profile_resp.json().await.map_err(|e| e.to_string())?;
    let username = profile_json["name"]
        .as_str()
        .unwrap_or("Player")
        .to_string();
    let uuid = profile_json["id"].as_str().unwrap_or("").to_string();

    Ok(PollLoginResult {
        status: "authorized".into(),
        account: Some(OfficialAccount {
            username: username.clone(),
            uuid,
            access_token: mc_token,
        }),
        message: format!("Conectado como {}!", username),
    })
}
