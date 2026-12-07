use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use crate::cache::app_data_dir;

const MODRINTH_API: &str = "https://api.modrinth.com/v2";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModrinthModInfo {
    pub slug: String,
    pub title: String,
    pub description: String,
    pub icon_url: Option<String>,
    pub downloads: u64,
    pub project_type: String,
}

#[derive(Debug, Deserialize)]
struct SearchResponse {
    hits: Vec<SearchHit>,
}

#[derive(Debug, Deserialize)]
struct SearchHit {
    slug: String,
    title: String,
    description: String,
    icon_url: Option<String>,
    downloads: u64,
    project_type: String,
}

#[derive(Debug, Deserialize)]
struct VersionEntry {
    files: Vec<VersionFile>,
}

#[derive(Debug, Deserialize)]
struct VersionFile {
    url: String,
    filename: String,
    primary: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncModResult {
    pub slug: String,
    pub filename: String,
    pub cached: bool,
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("VeloxLauncher/0.1.0 (https://github.com/velox-mc-launcher)")
        .build()
        .map_err(|e| e.to_string())
}

pub async fn search_modrinth(
    query: &str,
    mc_version: &str,
    project_type: &str,
) -> Result<Vec<ModrinthModInfo>, String> {
    let client = http_client()?;
    let facets = if project_type == "shader" {
        format!(
            "[[\"project_type:shader\"],[\"versions:{}\"],[\"categories:iris\"]]",
            mc_version
        )
    } else {
        format!(
            "[[\"project_type:{}\"],[\"versions:{}\"],[\"categories:fabric\"]]",
            project_type, mc_version
        )
    };
    let url = format!("{}/search", MODRINTH_API);
    let resp = client
        .get(url)
        .query(&[
            ("query", query),
            ("facets", facets.as_str()),
            ("limit", "12"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let data: SearchResponse = resp.json().await.map_err(|e| e.to_string())?;
    Ok(data
        .hits
        .into_iter()
        .map(|h| ModrinthModInfo {
            slug: h.slug,
            title: h.title,
            description: h.description,
            icon_url: h.icon_url,
            downloads: h.downloads,
            project_type: h.project_type,
        })
        .collect())
}

/// Downloads a Modrinth Iris-compatible shaderpack into `shaderpacks/` and writes `config/iris.properties`.
pub async fn ensure_shader_installed(
    profile_id: &str,
    slug: &str,
    mc_version: &str,
) -> Result<SyncModResult, String> {
    let instance_dir = app_data_dir().join("instances").join(profile_id);
    let shader_dir = instance_dir.join("shaderpacks");
    let config_dir = instance_dir.join("config");
    fs::create_dir_all(&shader_dir).map_err(|e| e.to_string())?;
    fs::create_dir_all(&config_dir).map_err(|e| e.to_string())?;

    let client = http_client()?;
    let url = format!("{}/project/{}/version", MODRINTH_API, slug);
    let loaders = "[\"iris\"]";
    let versions = format!("[\"{}\"]", mc_version);

    let resp = client
        .get(&url)
        .query(&[("loaders", loaders), ("game_versions", versions.as_str())])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let mut entries: Vec<VersionEntry> = resp.json().await.unwrap_or_default();
    if entries.is_empty() {
        // Fallback: latest iris-compatible release for any MC version (shaders are mostly cross-version)
        let fallback_resp = client
            .get(&url)
            .query(&[("loaders", loaders)])
            .send()
            .await
            .map_err(|e| e.to_string())?;
        entries = fallback_resp.json().await.map_err(|e| e.to_string())?;
    }

    let primary_file = entries
        .first()
        .and_then(|v| v.files.iter().find(|f| f.primary).or(v.files.first()))
        .ok_or_else(|| format!("Shader {} não encontrado para Iris no Modrinth.", slug))?;

    let target = shader_dir.join(&primary_file.filename);
    let cached = if target.exists() {
        true
    } else {
        let bytes = client
            .get(&primary_file.url)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .bytes()
            .await
            .map_err(|e| e.to_string())?;
        fs::write(&target, &bytes).map_err(|e| e.to_string())?;
        false
    };

    // Pre-select shader in Iris config automatically
    let iris_props = format!(
        "shaderPack={}\nenableShaders=true\n",
        primary_file.filename
    );
    let _ = fs::write(config_dir.join("iris.properties"), iris_props);

    Ok(SyncModResult {
        slug: slug.into(),
        filename: primary_file.filename.clone(),
        cached,
    })
}

/// Resolves and downloads a Fabric mod (e.g., sodium, iris, lithium) from Modrinth into the instance mods/ cache.
pub async fn ensure_mod_installed(
    profile_id: &str,
    slug: &str,
    mc_version: &str,
) -> Result<SyncModResult, String> {
    let mods_dir: PathBuf = app_data_dir()
        .join("instances")
        .join(profile_id)
        .join("mods");
    fs::create_dir_all(&mods_dir).map_err(|e| e.to_string())?;

    let client = http_client()?;
    let url = format!("{}/project/{}/version", MODRINTH_API, slug);
    let loaders = "[\"fabric\"]";
    let versions = format!("[\"{}\"]", mc_version);

    let resp = client
        .get(url)
        .query(&[("loaders", loaders), ("game_versions", versions.as_str())])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let entries: Vec<VersionEntry> = resp.json().await.map_err(|e| e.to_string())?;
    let primary_file = entries
        .first()
        .and_then(|v| v.files.iter().find(|f| f.primary).or(v.files.first()))
        .ok_or_else(|| format!("Nenhuma versão Fabric {} encontrada para {}", mc_version, slug))?;

    let target = mods_dir.join(&primary_file.filename);
    if target.exists() {
        return Ok(SyncModResult {
            slug: slug.into(),
            filename: primary_file.filename.clone(),
            cached: true,
        });
    }

    let bytes = client
        .get(&primary_file.url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .bytes()
        .await
        .map_err(|e| e.to_string())?;

    fs::write(&target, &bytes).map_err(|e| e.to_string())?;
    Ok(SyncModResult {
        slug: slug.into(),
        filename: primary_file.filename.clone(),
        cached: false,
    })
}
