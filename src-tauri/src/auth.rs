use base64::Engine as _;
use serde::{Deserialize, Serialize};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

use crate::accounts::{
    load_accounts_store, load_secret_tokens, now_unix_secs, update_account_skin,
    upsert_microsoft_account, AccountKind, AccountsStore, SecretTokenBundle, StoredAccount,
};

const MS_DEVICE_CODE_URL: &str =
    "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const MS_TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const XBL_AUTH_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_AUTH_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_ENTITLEMENTS_URL: &str = "https://api.minecraftservices.com/entitlements/mcstore";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";
const MC_SKINS_URL: &str = "https://api.minecraftservices.com/minecraft/profile/skins";

/// Refresh tokens automatically when less than 5 minutes remain before expiry.
const REFRESH_MARGIN_SECS: u64 = 300;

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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PollLoginResult {
    pub status: String, // "pending" | "authorized" | "error"
    pub account: Option<StoredAccount>,
    pub store: Option<AccountsStore>,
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
    refresh_token: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Debug, Deserialize)]
struct EntitlementsResponse {
    #[serde(default)]
    items: Vec<EntitlementItem>,
}

#[derive(Debug, Deserialize)]
struct EntitlementItem {
    name: String,
}

#[derive(Debug, Deserialize)]
struct MinecraftProfileResponse {
    id: String,
    name: String,
    #[serde(default)]
    skins: Vec<MinecraftSkinItem>,
}

#[derive(Debug, Deserialize)]
struct MinecraftSkinItem {
    state: Option<String>,
    url: Option<String>,
    variant: Option<String>,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("VeloxMC/0.6.0")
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
            .creation_flags(CREATE_NO_WINDOW)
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

/// Polls Microsoft OAuth token endpoint, then runs full XBL -> XSTS -> Minecraft -> Entitlements -> Profile/Skin chain.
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
                store: None,
                message: "Aguardando confirmação no navegador...".into(),
            });
        }
        return Ok(PollLoginResult {
            status: "error".into(),
            account: None,
            store: None,
            message: ms.error_description.unwrap_or(err),
        });
    }

    let ms_access = ms
        .access_token
        .ok_or_else(|| "Token Microsoft ausente na resposta.".to_string())?;
    let ms_refresh = ms
        .refresh_token
        .ok_or_else(|| "Refresh token Microsoft ausente (verifique escopo offline_access).".to_string())?;

    let (store, account) = complete_minecraft_exchange(&http, &ms_access, &ms_refresh).await?;
    Ok(PollLoginResult {
        status: "authorized".into(),
        message: format!(
            "Conta oficial {} conectada com licença verificada!",
            account.username
        ),
        account: Some(account),
        store: Some(store),
    })
}

/// Renews an existing Microsoft account's session using its securely stored refresh token.
pub async fn refresh_microsoft_account(
    client_id: &str,
    account_id: &str,
) -> Result<(AccountsStore, StoredAccount), String> {
    let trimmed_client = client_id.trim();
    if trimmed_client.is_empty() {
        return Err("Azure Client ID não configurado para renovar a sessão.".into());
    }

    let tokens = load_secret_tokens(account_id)?;
    let http = client()?;
    let resp = http
        .post(MS_TOKEN_URL)
        .form(&[
            ("grant_type", "refresh_token"),
            ("client_id", trimmed_client),
            ("refresh_token", tokens.ms_refresh_token.as_str()),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let ms: MsTokenResponse = resp.json().await.map_err(|e| e.to_string())?;
    if let Some(err) = ms.error {
        return Err(format!(
            "Falha ao renovar token Microsoft ({}): faça login novamente.",
            ms.error_description.unwrap_or(err)
        ));
    }

    let new_access = ms
        .access_token
        .ok_or_else(|| "Novo token Microsoft não retornado.".to_string())?;
    let new_refresh = ms.refresh_token.unwrap_or(tokens.ms_refresh_token);

    complete_minecraft_exchange(&http, &new_access, &new_refresh).await
}

/// Ensures the active Microsoft account has a fresh, non-expired Minecraft access token.
pub async fn ensure_valid_microsoft_session(
    client_id: &str,
    account_id: &str,
) -> Result<StoredAccount, String> {
    let store = load_accounts_store();
    let acc = store
        .accounts
        .into_iter()
        .find(|a| a.id == account_id && a.kind == AccountKind::Microsoft)
        .ok_or_else(|| "Conta Microsoft não encontrada.".to_string())?;

    let now = now_unix_secs();
    let needs_refresh = match acc.token_expires_at {
        Some(exp) => now + REFRESH_MARGIN_SECS >= exp,
        None => true,
    };

    if needs_refresh {
        let (_, refreshed) = refresh_microsoft_account(client_id, account_id).await?;
        Ok(refreshed)
    } else {
        // Verify credential exists in OS keyring
        let _ = load_secret_tokens(account_id)?;
        Ok(acc)
    }
}

async fn complete_minecraft_exchange(
    http: &reqwest::Client,
    ms_access: &str,
    ms_refresh: &str,
) -> Result<(AccountsStore, StoredAccount), String> {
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
    let xbl_resp = http
        .post(XBL_AUTH_URL)
        .json(&xbl_body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !xbl_resp.status().is_success() {
        return Err("Falha ao autenticar no Xbox Live com essa conta Microsoft.".into());
    }
    let xbl_json: serde_json::Value = xbl_resp.json().await.map_err(|e| e.to_string())?;
    let xbl_token = xbl_json["Token"]
        .as_str()
        .ok_or_else(|| "Token Xbox Live ausente.".to_string())?;
    let user_hash = xbl_json["DisplayClaims"]["xui"][0]["uhs"]
        .as_str()
        .ok_or_else(|| "User hash Xbox ausente.".to_string())?;

    // 2. Exchange XBL token for XSTS token
    let xsts_body = serde_json::json!({
        "Properties": {
            "SandboxId": "RETAIL",
            "UserTokens": [xbl_token]
        },
        "RelyingParty": "rp://api.minecraftservices.com/",
        "TokenType": "JWT"
    });
    let xsts_resp = http
        .post(XSTS_AUTH_URL)
        .json(&xsts_body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let xsts_status = xsts_resp.status();
    let xsts_json: serde_json::Value = xsts_resp.json().await.map_err(|e| e.to_string())?;
    if !xsts_status.is_success() {
        if let Some(xerr) = xsts_json["XErr"].as_u64() {
            return Err(match xerr {
                2148916233 => "Esta conta Microsoft ainda não possui perfil Xbox criado.".into(),
                2148916238 => "Conta de menor precisa ser liberada em um grupo Família da Microsoft.".into(),
                _ => format!("Erro XSTS do Xbox Live (código {}).", xerr),
            });
        }
        return Err("Falha ao obter token XSTS do Xbox Live.".into());
    }

    let xsts_token = xsts_json["Token"]
        .as_str()
        .ok_or_else(|| "Token XSTS ausente.".to_string())?;

    // 3. Exchange XSTS token for Minecraft Services token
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
            "Mojang recusou o acesso. Verifique se o Azure App ID já foi aprovado no formulário oficial da Mojang."
                .into(),
        );
    }
    let mc_json: serde_json::Value = mc_resp.json().await.map_err(|e| e.to_string())?;
    let mc_access_token = mc_json["access_token"]
        .as_str()
        .ok_or_else(|| "Token do Minecraft não retornado.".to_string())?
        .to_string();
    let expires_in = mc_json["expires_in"].as_u64().unwrap_or(86_400);

    // 4. Verify real Minecraft Java Edition license via official entitlements endpoint
    let ent_resp = http
        .get(MC_ENTITLEMENTS_URL)
        .bearer_auth(&mc_access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !ent_resp.status().is_success() {
        return Err("Não foi possível verificar a licença do Minecraft na Mojang.".into());
    }
    let entitlements: EntitlementsResponse = ent_resp.json().await.map_err(|e| e.to_string())?;
    let owns_minecraft = entitlements.items.iter().any(|item| {
        item.name == "product_minecraft" || item.name == "game_minecraft"
    });
    if !owns_minecraft {
        return Err(
            "Esta conta Microsoft não possui licença oficial do Minecraft Java Edition.".into(),
        );
    }

    // 5. Fetch real player profile (username, UUID, active skin URL & variant)
    let profile_resp = http
        .get(MC_PROFILE_URL)
        .bearer_auth(&mc_access_token)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !profile_resp.status().is_success() {
        return Err("Perfil Minecraft Java não encontrado para esta conta.".into());
    }
    let profile: MinecraftProfileResponse =
        profile_resp.json().await.map_err(|e| e.to_string())?;

    let active_skin = profile
        .skins
        .iter()
        .find(|s| s.state.as_deref() == Some("ACTIVE"))
        .or_else(|| profile.skins.first());

    let skin_url = active_skin.and_then(|s| s.url.clone());
    let skin_variant = active_skin
        .and_then(|s| s.variant.as_deref())
        .map(|v| {
            if v.eq_ignore_ascii_case("SLIM") {
                "slim".to_string()
            } else {
                "classic".to_string()
            }
        });

    let bundle = SecretTokenBundle {
        ms_refresh_token: ms_refresh.to_string(),
        mc_access_token,
        expires_at: now_unix_secs() + expires_in,
    };

    upsert_microsoft_account(
        profile.name,
        profile.id,
        skin_url,
        skin_variant,
        true,
        bundle,
    )
}

/// Uploads a PNG skin directly to Mojang's official Minecraft Services API for a Microsoft account,
/// then updates and returns the persisted AccountsStore with the new skin URL & variant.
pub async fn upload_microsoft_skin_png(
    client_id: &str,
    account_id: &str,
    variant: &str,
    png_base64: &str,
) -> Result<AccountsStore, String> {
    let valid_acc = ensure_valid_microsoft_session(client_id, account_id).await?;
    let secrets = load_secret_tokens(&valid_acc.id)?;

    let raw_b64 = png_base64
        .trim()
        .split_once("base64,")
        .map(|(_, data)| data)
        .unwrap_or_else(|| png_base64.trim());
    let png_bytes = base64::engine::general_purpose::STANDARD
        .decode(raw_b64)
        .map_err(|e| format!("Imagem PNG inválida (base64): {}", e))?;

    if png_bytes.len() < 8 || &png_bytes[0..4] != b"\x89PNG" {
        return Err("O arquivo enviado não é uma imagem PNG válida.".into());
    }

    let normalized_variant = if variant.trim().eq_ignore_ascii_case("slim") {
        "slim".to_string()
    } else {
        "classic".to_string()
    };

    let file_part = reqwest::multipart::Part::bytes(png_bytes)
        .file_name("skin.png")
        .mime_str("image/png")
        .map_err(|e| e.to_string())?;

    let form = reqwest::multipart::Form::new()
        .text("variant", normalized_variant.clone())
        .part("file", file_part);

    let http = client()?;
    let resp = http
        .post(MC_SKINS_URL)
        .bearer_auth(&secrets.mc_access_token)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Falha ao enviar skin para a Mojang: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!(
            "Mojang recusou a skin (HTTP {}): {}",
            status.as_u16(),
            if body.trim().is_empty() {
                "verifique se a imagem é um PNG 64x64 ou 64x32 válido.".to_string()
            } else {
                body
            }
        ));
    }

    let profile: MinecraftProfileResponse = match resp.json::<MinecraftProfileResponse>().await {
        Ok(p) => p,
        Err(_) => {
            let prof_resp = http
                .get(MC_PROFILE_URL)
                .bearer_auth(&secrets.mc_access_token)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !prof_resp.status().is_success() {
                return Err("Skin enviada, mas falhou ao recarregar o perfil Minecraft.".into());
            }
            prof_resp.json().await.map_err(|e| e.to_string())?
        }
    };

    let active_skin = profile
        .skins
        .iter()
        .find(|s| s.state.as_deref() == Some("ACTIVE"))
        .or_else(|| profile.skins.first());

    let skin_url = active_skin.and_then(|s| s.url.clone());
    let skin_variant = active_skin
        .and_then(|s| s.variant.as_deref())
        .map(|v| {
            if v.eq_ignore_ascii_case("SLIM") {
                "slim".to_string()
            } else {
                "classic".to_string()
            }
        })
        .or(Some(normalized_variant));

    update_account_skin(&valid_acc.id, skin_url, skin_variant)
}
