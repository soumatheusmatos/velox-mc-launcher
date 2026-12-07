use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

pub const VELOX_DISCORD_APP_ID: &str = "1579370771375988787";
const VELOX_LOGO_URL: &str =
    "https://raw.githubusercontent.com/soumatheusmatos/velox-mc-launcher/main/src-tauri/icons/128x128.png";

struct RpcState {
    client: Option<DiscordIpcClient>,
    enabled: bool,
    session_start: i64,
}

static RPC: OnceLock<Mutex<RpcState>> = OnceLock::new();

fn unix_now_i64() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn state_lock() -> &'static Mutex<RpcState> {
    RPC.get_or_init(|| {
        Mutex::new(RpcState {
            client: None,
            enabled: true,
            session_start: unix_now_i64(),
        })
    })
}

fn ensure_connected(guard: &mut RpcState) -> bool {
    if !guard.enabled {
        return false;
    }
    if guard.client.is_some() {
        return true;
    }
    let mut cli = DiscordIpcClient::new(VELOX_DISCORD_APP_ID);
    if cli.connect().is_ok() {
        guard.client = Some(cli);
        return true;
    }
    false
}

/// Initializes Discord Rich Presence asynchronously in the background (never blocks startup).
pub fn init_menu_presence_async(enabled: bool) {
    std::thread::spawn(move || {
        set_rpc_enabled(enabled);
        if enabled {
            set_menu_presence("Pronto para jogar");
        }
    });
}

pub fn set_rpc_enabled(enabled: bool) {
    if let Ok(mut guard) = state_lock().lock() {
        guard.enabled = enabled;
        if !enabled {
            if let Some(mut cli) = guard.client.take() {
                let _ = cli.clear_activity();
                let _ = cli.close();
            }
        }
    }
}

pub fn set_menu_presence(detail: &str) {
    if let Ok(mut guard) = state_lock().lock() {
        if !ensure_connected(&mut guard) {
            return;
        }
        let start = guard.session_start;
        let failed = if let Some(cli) = guard.client.as_mut() {
            let payload = activity::Activity::new()
                .details(detail)
                .state("No menu · Velox MC Launcher")
                .timestamps(activity::Timestamps::new().start(start))
                .assets(
                    activity::Assets::new()
                        .large_image(VELOX_LOGO_URL)
                        .large_text("Velox MC Launcher"),
                );
            cli.set_activity(payload).is_err()
        } else {
            false
        };
        if failed {
            // Reconnect cleanly on next update if Discord restarted
            guard.client = None;
        }
    }
}

pub fn set_playing_presence(mc_version: &str, profile_name: &str) {
    let ver = mc_version.to_string();
    let prof = profile_name.to_string();
    std::thread::spawn(move || {
        if let Ok(mut guard) = state_lock().lock() {
            if !ensure_connected(&mut guard) {
                return;
            }
            let started = unix_now_i64();
            let details = format!("Jogando Minecraft {}", ver);
            let state = if ver.eq_ignore_ascii_case("Bedrock") {
                format!("{} · Velox MC", prof)
            } else {
                format!("{} · Fabric + Sodium", prof)
            };
            let failed = if let Some(cli) = guard.client.as_mut() {
                let payload = activity::Activity::new()
                    .details(&details)
                    .state(&state)
                    .timestamps(activity::Timestamps::new().start(started))
                    .assets(
                        activity::Assets::new()
                            .large_image(VELOX_LOGO_URL)
                            .large_text("Velox MC Launcher"),
                    );
                cli.set_activity(payload).is_err()
            } else {
                false
            };
            if failed {
                guard.client = None;
            }
        }
    });
}
