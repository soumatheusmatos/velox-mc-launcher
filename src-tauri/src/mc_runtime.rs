use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use tokio::sync::Semaphore;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

use crate::cache::app_data_dir;

const MOJANG_MANIFEST_URL: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const FABRIC_META_BASE: &str = "https://meta.fabricmc.net/v2/versions/loader";
const FABRIC_GAME_VERSIONS_URL: &str = "https://meta.fabricmc.net/v2/versions/game";
const MOJANG_RESOURCES_BASE: &str = "https://resources.download.minecraft.net";
const FABRIC_MAVEN_DEFAULT: &str = "https://maven.fabricmc.net/";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MinecraftVersionInfo {
    pub id: String,
    pub release_type: String,
    pub release_time: String,
    pub fabric_supported: bool,
}

#[derive(Debug, Deserialize)]
struct VersionManifest {
    versions: Vec<ManifestVersionEntry>,
}

#[derive(Debug, Deserialize)]
struct ManifestVersionEntry {
    id: String,
    #[serde(rename = "type")]
    release_type: String,
    url: String,
    #[serde(rename = "releaseTime", default)]
    release_time: String,
}

#[derive(Debug, Deserialize)]
struct FabricGameVersionEntry {
    version: String,
}

#[derive(Debug, Deserialize)]
struct FabricLoaderListItem {
    loader: FabricLoaderMeta,
}

#[derive(Debug, Deserialize)]
struct FabricLoaderMeta {
    version: String,
    #[serde(default)]
    stable: bool,
}

#[derive(Debug, Deserialize)]
struct VersionMeta {
    #[serde(rename = "mainClass")]
    main_class: String,
    #[serde(rename = "assetIndex")]
    asset_index: AssetIndexRef,
    downloads: VersionDownloads,
    libraries: Vec<MojangLibrary>,
}

#[derive(Debug, Deserialize)]
struct AssetIndexRef {
    id: String,
    url: String,
}

#[derive(Debug, Deserialize)]
struct VersionDownloads {
    client: DownloadArtifact,
}

#[derive(Debug, Deserialize)]
struct DownloadArtifact {
    url: String,
    #[serde(default)]
    path: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MojangLibrary {
    name: String,
    #[serde(default)]
    downloads: Option<LibraryDownloads>,
    #[serde(default)]
    rules: Option<Vec<LibraryRule>>,
}

#[derive(Debug, Deserialize)]
struct LibraryDownloads {
    #[serde(default)]
    artifact: Option<DownloadArtifact>,
}

#[derive(Debug, Deserialize)]
struct LibraryRule {
    action: String,
    #[serde(default)]
    os: Option<RuleOs>,
}

#[derive(Debug, Deserialize)]
struct RuleOs {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    arch: Option<String>,
}

#[derive(Debug, Deserialize)]
struct AssetIndexFile {
    objects: HashMap<String, AssetObject>,
}

#[derive(Debug, Deserialize)]
struct AssetObject {
    hash: String,
}

#[derive(Debug, Deserialize)]
struct FabricProfileJson {
    #[serde(rename = "mainClass")]
    main_class: String,
    libraries: Vec<FabricLibrary>,
}

#[derive(Debug, Deserialize)]
struct FabricLibrary {
    name: String,
    #[serde(default)]
    url: Option<String>,
}

pub struct SpawnGameRequest {
    pub profile_id: String,
    pub mc_version: String,
    pub loader: String, // "fabric" | "vanilla"
    pub fabric_loader_version: String,
    pub java_path: String,
    pub jvm_args: Vec<String>,
    pub username: String,
    pub uuid: String,
    pub user_type: String,
    pub access_token: String,
}

/// Fetches all official Minecraft release versions from Mojang's manifest and tags Fabric compatibility.
pub async fn list_minecraft_versions(
    include_snapshots: bool,
) -> Result<Vec<MinecraftVersionInfo>, String> {
    let client = http_client()?;

    let manifest_cache = app_data_dir().join("cache").join("version_manifest_v2.json");
    let manifest: VersionManifest = match client.get(MOJANG_MANIFEST_URL).send().await {
        Ok(resp) if resp.status().is_success() => {
            let text = resp.text().await.map_err(|e| e.to_string())?;
            let _ = fs::write(&manifest_cache, &text);
            serde_json::from_str(&text).map_err(|e| e.to_string())?
        }
        _ => {
            let cached = fs::read_to_string(&manifest_cache)
                .map_err(|_| "Não foi possível carregar o manifesto de versões da Mojang.".to_string())?;
            serde_json::from_str(&cached).map_err(|e| e.to_string())?
        }
    };

    let fabric_versions: HashSet<String> = match client.get(FABRIC_GAME_VERSIONS_URL).send().await {
        Ok(resp) if resp.status().is_success() => resp
            .json::<Vec<FabricGameVersionEntry>>()
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|e| e.version)
            .collect(),
        _ => HashSet::new(),
    };

    let mut list = Vec::new();
    for v in manifest.versions {
        let is_release = v.release_type == "release";
        let is_snapshot = v.release_type == "snapshot";
        if is_release || (include_snapshots && is_snapshot) {
            let fabric_supported = if fabric_versions.is_empty() {
                v.id.starts_with("1.14")
                    || v.id.starts_with("1.15")
                    || v.id.starts_with("1.16")
                    || v.id.starts_with("1.17")
                    || v.id.starts_with("1.18")
                    || v.id.starts_with("1.19")
                    || v.id.starts_with("1.20")
                    || v.id.starts_with("1.21")
            } else {
                fabric_versions.contains(&v.id)
            };
            list.push(MinecraftVersionInfo {
                id: v.id,
                release_type: v.release_type,
                release_time: v.release_time,
                fabric_supported,
            });
        }
    }

    Ok(list)
}

async fn resolve_latest_fabric_loader(
    client: &reqwest::Client,
    mc_version: &str,
    fallback: &str,
) -> String {
    let url = format!("{}/{}", FABRIC_META_BASE, mc_version);
    if let Ok(resp) = client.get(&url).send().await {
        if let Ok(items) = resp.json::<Vec<FabricLoaderListItem>>().await {
            if let Some(best) = items.iter().find(|i| i.loader.stable).or(items.first()) {
                return best.loader.version.clone();
            }
        }
    }
    fallback.to_string()
}

pub struct SpawnedGameInfo {
    pub pid: u32,
    pub game_dir: String,
    pub reused_appdata_mc: bool,
    pub classpath_entries: usize,
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("VeloxMC/0.4.0")
        .build()
        .map_err(|e| e.to_string())
}

/// Official %APPDATA%\.minecraft directory (read-only cache reuse when present).
pub fn official_appdata_minecraft_dir() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(".minecraft"))
}

pub fn velox_mc_data_dir() -> PathBuf {
    let dir = app_data_dir().join("mc_data");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn velox_instance_dir(profile_id: &str) -> PathBuf {
    let dir = app_data_dir().join("instances").join(profile_id);
    let _ = fs::create_dir_all(&dir);
    dir
}

fn rule_allows_current_os(rules: &Option<Vec<LibraryRule>>) -> bool {
    let Some(rules) = rules else {
        return true;
    };
    if rules.is_empty() {
        return true;
    }

    let current_os = if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    };

    let mut allowed = false;
    for rule in rules {
        let os_matches = match &rule.os {
            None => true,
            Some(os) => {
                let name_ok = os
                    .name
                    .as_deref()
                    .map(|n| n == current_os)
                    .unwrap_or(true);
                let arch_ok = os
                    .arch
                    .as_deref()
                    .map(|a| a != "x86" && a != "arm64")
                    .unwrap_or(true);
                name_ok && arch_ok
            }
        };
        if os_matches {
            allowed = rule.action == "allow";
        }
    }
    allowed
}

/// Converts Maven coordinates `group:artifact:version[:classifier]` to relative path.
fn maven_to_relative_path(coord: &str) -> Option<String> {
    let parts: Vec<&str> = coord.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let group_path = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    let jar_name = if parts.len() >= 4 {
        format!("{}-{}-{}.jar", artifact, version, parts[3])
    } else {
        format!("{}-{}.jar", artifact, version)
    };
    Some(format!("{}/{}/{}/{}", group_path, artifact, version, jar_name))
}

fn maven_key(coord: &str) -> String {
    let parts: Vec<&str> = coord.split(':').collect();
    if parts.len() >= 4 {
        format!("{}:{}:{}", parts[0], parts[1], parts[3])
    } else if parts.len() >= 2 {
        format!("{}:{}", parts[0], parts[1])
    } else {
        coord.to_string()
    }
}

async fn download_if_missing(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    appdata_mirror: Option<&Path>,
) -> Result<PathBuf, String> {
    if let Some(mirror) = appdata_mirror {
        if mirror.exists() {
            return Ok(mirror.to_path_buf());
        }
    }
    if dest.exists() {
        return Ok(dest.to_path_buf());
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let bytes = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Falha ao baixar {}: {}", url, e))?
        .error_for_status()
        .map_err(|e| format!("Erro HTTP ao baixar {}: {}", url, e))?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;
    fs::write(dest, &bytes).map_err(|e| e.to_string())?;
    Ok(dest.to_path_buf())
}

/// Resolves Mojang + Fabric libraries, reuses existing AppData .minecraft files when available,
/// downloads missing assets/libraries in parallel, and launches the Minecraft Java process.
pub async fn launch_minecraft_instance<F>(
    req: SpawnGameRequest,
    mut on_progress: F,
) -> Result<SpawnedGameInfo, String>
where
    F: FnMut(&str),
{
    if !Path::new(&req.java_path).exists() {
        return Err(format!(
            "Executável Java não encontrado em {}. Selecione um Java 21 válido nas Configurações.",
            req.java_path
        ));
    }

    let client = http_client()?;
    let appdata_mc = official_appdata_minecraft_dir().filter(|p| p.exists());
    let reused_appdata_mc = appdata_mc.is_some();
    let velox_data = velox_mc_data_dir();
    let instance_dir = velox_instance_dir(&req.profile_id);

    on_progress("Verificando manifesto oficial da Mojang...");

    // 1. Load or fetch Mojang version metadata JSON
    let version_json_velox = velox_data
        .join("versions")
        .join(&req.mc_version)
        .join(format!("{}.json", req.mc_version));
    let version_json_appdata = appdata_mc.as_ref().map(|m| {
        m.join("versions")
            .join(&req.mc_version)
            .join(format!("{}.json", req.mc_version))
    });

    let version_meta_text = if let Some(p) = version_json_appdata.as_ref().filter(|p| p.exists()) {
        fs::read_to_string(p).map_err(|e| e.to_string())?
    } else if version_json_velox.exists() {
        fs::read_to_string(&version_json_velox).map_err(|e| e.to_string())?
    } else {
        let manifest: VersionManifest = client
            .get(MOJANG_MANIFEST_URL)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;
        let entry = manifest
            .versions
            .into_iter()
            .find(|v| v.id == req.mc_version)
            .ok_or_else(|| format!("Versão Minecraft {} não encontrada no manifesto.", req.mc_version))?;
        let text = client
            .get(&entry.url)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .text()
            .await
            .map_err(|e| e.to_string())?;
        if let Some(parent) = version_json_velox.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(&version_json_velox, &text);
        text
    };

    let version_meta: VersionMeta =
        serde_json::from_str(&version_meta_text).map_err(|e| e.to_string())?;

    // 2. Ensure Minecraft client JAR exists (reuse AppData .minecraft first!)
    on_progress(&format!(
        "Verificando cliente Minecraft {}...",
        req.mc_version
    ));
    let client_jar_velox = velox_data
        .join("versions")
        .join(&req.mc_version)
        .join(format!("{}.jar", req.mc_version));
    let client_jar_appdata = appdata_mc.as_ref().map(|m| {
        m.join("versions")
            .join(&req.mc_version)
            .join(format!("{}.jar", req.mc_version))
    });
    let client_jar_path = download_if_missing(
        &client,
        &version_meta.downloads.client.url,
        &client_jar_velox,
        client_jar_appdata.as_deref(),
    )
    .await?;

    // 3. Resolve Fabric Loader (if Fabric profile) or use Vanilla mainClass
    let use_fabric = req.loader.eq_ignore_ascii_case("fabric");
    let (main_class, fabric_libs) = if use_fabric {
        let resolved_loader =
            resolve_latest_fabric_loader(&client, &req.mc_version, &req.fabric_loader_version)
                .await;
        on_progress(&format!(
            "Sincronizando Fabric Loader {}...",
            resolved_loader
        ));
        let fabric_json_cache = velox_data.join("fabric").join(format!(
            "fabric-{}-{}.json",
            req.mc_version, resolved_loader
        ));
        let fabric_text = if fabric_json_cache.exists() {
            fs::read_to_string(&fabric_json_cache).map_err(|e| e.to_string())?
        } else {
            let url = format!(
                "{}/{}/{}/profile/json",
                FABRIC_META_BASE, req.mc_version, resolved_loader
            );
            let text = client
                .get(&url)
                .send()
                .await
                .map_err(|e| format!("Falha ao consultar Fabric Meta: {}", e))?
                .error_for_status()
                .map_err(|e| {
                    format!(
                        "Fabric Loader não disponível para {}: {}",
                        req.mc_version, e
                    )
                })?
                .text()
                .await
                .map_err(|e| e.to_string())?;
            if let Some(parent) = fabric_json_cache.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let _ = fs::write(&fabric_json_cache, &text);
            text
        };
        let fabric_profile: FabricProfileJson =
            serde_json::from_str(&fabric_text).map_err(|e| e.to_string())?;
        (fabric_profile.main_class, fabric_profile.libraries)
    } else {
        (version_meta.main_class.clone(), Vec::new())
    };

    // 4. Collect & download libraries in parallel (Fabric takes precedence on duplicate Maven coords)
    on_progress("Baixando bibliotecas do Minecraft...");
    let mut download_jobs: Vec<(String, String, PathBuf, Option<PathBuf>)> = Vec::new();
    let mut seen_keys: HashSet<String> = HashSet::new();

    for lib in &fabric_libs {
        let key = maven_key(&lib.name);
        if !seen_keys.insert(key) {
            continue;
        }
        if let Some(rel) = maven_to_relative_path(&lib.name) {
            let base = lib.url.as_deref().unwrap_or(FABRIC_MAVEN_DEFAULT);
            let url = format!("{}{}", base.trim_end_matches('/'), format!("/{}", rel));
            let dest = velox_data.join("libraries").join(&rel);
            let mirror = appdata_mc
                .as_ref()
                .map(|m| m.join("libraries").join(&rel));
            download_jobs.push((lib.name.clone(), url, dest, mirror));
        }
    }

    for lib in &version_meta.libraries {
        if !rule_allows_current_os(&lib.rules) {
            continue;
        }
        let key = maven_key(&lib.name);
        if !seen_keys.insert(key) {
            continue;
        }
        if let Some(artifact) = lib.downloads.as_ref().and_then(|d| d.artifact.as_ref()) {
            let rel = artifact
                .path
                .clone()
                .or_else(|| maven_to_relative_path(&lib.name));
            if let Some(rel) = rel {
                let dest = velox_data.join("libraries").join(&rel);
                let mirror = appdata_mc
                    .as_ref()
                    .map(|m| m.join("libraries").join(&rel));
                download_jobs.push((lib.name.clone(), artifact.url.clone(), dest, mirror));
            }
        }
    }

    let sem = Arc::new(Semaphore::new(12));
    let mut lib_handles = Vec::new();
    for (_name, url, dest, mirror) in download_jobs {
        let sem = sem.clone();
        let client = client.clone();
        lib_handles.push(tokio::spawn(async move {
            let _permit = sem.acquire().await.map_err(|e| e.to_string())?;
            download_if_missing(&client, &url, &dest, mirror.as_deref()).await
        }));
    }

    let mut classpath: Vec<PathBuf> = Vec::new();
    for h in lib_handles {
        let path = h.await.map_err(|e| e.to_string())??;
        classpath.push(path);
    }
    classpath.push(client_jar_path);

    // 5. Ensure Assets Index & Objects (reuse AppData .minecraft/assets directly if index exists there!)
    on_progress("Verificando assets de áudio e texturas...");
    let appdata_assets = appdata_mc.as_ref().map(|m| m.join("assets"));
    let appdata_index_exists = appdata_assets
        .as_ref()
        .map(|a| {
            a.join("indexes")
                .join(format!("{}.json", version_meta.asset_index.id))
                .exists()
        })
        .unwrap_or(false);

    let assets_dir = if appdata_index_exists {
        appdata_assets.unwrap()
    } else {
        let velox_assets = velox_data.join("assets");
        let idx_path = velox_assets
            .join("indexes")
            .join(format!("{}.json", version_meta.asset_index.id));
        let idx_file = download_if_missing(
            &client,
            &version_meta.asset_index.url,
            &idx_path,
            None,
        )
        .await?;

        let idx_raw = fs::read_to_string(&idx_file).map_err(|e| e.to_string())?;
        let parsed: AssetIndexFile =
            serde_json::from_str(&idx_raw).map_err(|e| e.to_string())?;

        let mut missing_assets: Vec<(String, PathBuf, Option<PathBuf>)> = Vec::new();
        for obj in parsed.objects.values() {
            if obj.hash.len() < 2 {
                continue;
            }
            let prefix = &obj.hash[0..2];
            let dest = velox_assets.join("objects").join(prefix).join(&obj.hash);
            if dest.exists() {
                continue;
            }
            let mirror = appdata_mc
                .as_ref()
                .map(|m| m.join("assets").join("objects").join(prefix).join(&obj.hash));
            if let Some(m) = &mirror {
                if m.exists() {
                    if let Some(parent) = dest.parent() {
                        let _ = fs::create_dir_all(parent);
                    }
                    let _ = fs::copy(m, &dest);
                    continue;
                }
            }
            let url = format!("{}/{}/{}", MOJANG_RESOURCES_BASE, prefix, obj.hash);
            missing_assets.push((url, dest, None));
        }

        if !missing_assets.is_empty() {
            on_progress(&format!(
                "Baixando {} assets faltantes em paralelo...",
                missing_assets.len()
            ));
            let asset_sem = Arc::new(Semaphore::new(20));
            let mut handles = Vec::new();
            for (url, dest, _) in missing_assets {
                let asset_sem = asset_sem.clone();
                let client = client.clone();
                handles.push(tokio::spawn(async move {
                    let _permit = asset_sem.acquire().await.map_err(|e| e.to_string())?;
                    download_if_missing(&client, &url, &dest, None).await
                }));
            }
            for h in handles {
                let _ = h.await;
            }
        }
        velox_assets
    };

    // 6. Spawn the real Minecraft Java + Fabric JVM process!
    on_progress(&format!(
        "Iniciando Minecraft {} ({})...",
        req.mc_version,
        if use_fabric { "Fabric + Sodium" } else { "Vanilla" }
    ));
    let natives_dir = velox_data.join("natives").join(&req.mc_version);
    let _ = fs::create_dir_all(&natives_dir);

    let cp_sep = if cfg!(target_os = "windows") { ";" } else { ":" };
    let cp_string = classpath
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join(cp_sep);

    let java_bin = if cfg!(target_os = "windows") {
        let p = Path::new(&req.java_path);
        let javaw = p.with_file_name("javaw.exe");
        if javaw.exists() {
            javaw.to_string_lossy().to_string()
        } else {
            req.java_path.clone()
        }
    } else {
        req.java_path.clone()
    };

    let mut cmd = Command::new(&java_bin);
    cmd.current_dir(&instance_dir);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    for arg in &req.jvm_args {
        cmd.arg(arg);
    }

    cmd.arg(format!("-Djava.library.path={}", natives_dir.to_string_lossy()))
        .arg("-Dminecraft.launcher.brand=VeloxMC")
        .arg(format!("-Dminecraft.launcher.version={}", env!("CARGO_PKG_VERSION")))
        .arg("-cp")
        .arg(&cp_string)
        .arg(&main_class)
        .arg("--username")
        .arg(&req.username)
        .arg("--version")
        .arg(&req.profile_id)
        .arg("--gameDir")
        .arg(instance_dir.to_string_lossy().to_string())
        .arg("--assetsDir")
        .arg(assets_dir.to_string_lossy().to_string())
        .arg("--assetIndex")
        .arg(&version_meta.asset_index.id)
        .arg("--uuid")
        .arg(&req.uuid)
        .arg("--accessToken")
        .arg(&req.access_token)
        .arg("--userType")
        .arg(&req.user_type)
        .arg("--versionType")
        .arg("release")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    let child = cmd
        .spawn()
        .map_err(|e| format!("Erro ao iniciar processo Java do Minecraft: {}", e))?;

    Ok(SpawnedGameInfo {
        pid: child.id(),
        game_dir: instance_dir.to_string_lossy().to_string(),
        reused_appdata_mc,
        classpath_entries: classpath.len(),
    })
}
