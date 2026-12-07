use serde::{Deserialize, Serialize};
use std::collections::HashSet;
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
    #[serde(default)]
    dependencies: Vec<VersionDependency>,
}

#[derive(Debug, Deserialize)]
struct VersionDependency {
    #[serde(default)]
    project_id: Option<String>,
    #[serde(default)]
    dependency_type: String,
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
    pub all_filenames: Vec<String>,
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
    let trimmed_query = query.trim();
    let index = if trimmed_query.is_empty() {
        "downloads"
    } else {
        "relevance"
    };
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
        .get(&url)
        .query(&[
            ("query", trimmed_query),
            ("facets", facets.as_str()),
            ("index", index),
            ("limit", "16"),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| format!("Modrinth retornou erro: {}", e))?;

    let mut data: SearchResponse = resp.json().await.map_err(|e| e.to_string())?;

    // Shaders are largely cross-version: if strict MC version returned 0 hits, retry Iris shaders across all versions
    if project_type == "shader" && data.hits.is_empty() {
        let fallback_facets = "[[\"project_type:shader\"],[\"categories:iris\"]]";
        let fallback_resp = client
            .get(&url)
            .query(&[
                ("query", trimmed_query),
                ("facets", fallback_facets),
                ("index", index),
                ("limit", "16"),
            ])
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| format!("Modrinth retornou erro: {}", e))?;
        data = fallback_resp.json().await.map_err(|e| e.to_string())?;
    }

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

fn validate_safe_segment<'a>(raw: &'a str, label: &str) -> Result<&'a str, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
    {
        return Err(format!("{} inválido.", label));
    }
    Ok(trimmed)
}

/// Downloads a Modrinth Iris-compatible shaderpack into `shaderpacks/` and writes `config/iris.properties`.
pub async fn ensure_shader_installed(
    profile_id: &str,
    slug: &str,
    mc_version: &str,
) -> Result<SyncModResult, String> {
    let safe_profile = validate_safe_segment(profile_id, "ID de perfil")?;
    let instance_dir = app_data_dir().join("instances").join(safe_profile);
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
    set_active_shader_file_impl(safe_profile, Some(&primary_file.filename))?;

    Ok(SyncModResult {
        slug: slug.into(),
        filename: primary_file.filename.clone(),
        cached,
        all_filenames: vec![primary_file.filename.clone()],
    })
}

/// Lists all `.zip` shaderpacks currently installed in `instances/<profile_id>/shaderpacks/`.
pub fn list_installed_shaders_impl(profile_id: &str) -> Vec<String> {
    let Ok(safe_profile) = validate_safe_segment(profile_id, "ID de perfil") else {
        return Vec::new();
    };
    let shader_dir = app_data_dir()
        .join("instances")
        .join(safe_profile)
        .join("shaderpacks");
    let Ok(entries) = fs::read_dir(&shader_dir) else {
        return Vec::new();
    };
    let mut files: Vec<String> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !path.is_file() {
                return None;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.to_lowercase().ends_with(".zip") {
                Some(name)
            } else {
                None
            }
        })
        .collect();
    files.sort();
    files
}

/// Safely deletes a `.zip` shaderpack from `instances/<profile_id>/shaderpacks/` and disables it in Iris if active.
pub fn remove_shader_impl(profile_id: &str, filename: &str) -> Result<(), String> {
    let safe_profile = validate_safe_segment(profile_id, "ID de perfil")?;
    let safe_file = validate_safe_segment(filename, "Nome do shader")?;
    if !safe_file.to_lowercase().ends_with(".zip") {
        return Err("Apenas arquivos .zip de shaderpacks podem ser removidos.".into());
    }

    let instance_dir = app_data_dir().join("instances").join(safe_profile);
    let target = instance_dir.join("shaderpacks").join(safe_file);
    if !target.exists() {
        return Err(format!("Shader {} não encontrado na instância.", safe_file));
    }
    fs::remove_file(&target).map_err(|e| format!("Falha ao remover shader: {}", e))?;

    // If this shader was active in config/iris.properties, disable shaders cleanly
    let iris_path = instance_dir.join("config").join("iris.properties");
    if let Ok(existing) = fs::read_to_string(&iris_path) {
        let was_active = existing
            .lines()
            .any(|l| l.trim() == format!("shaderPack={}", safe_file));
        if was_active {
            disable_iris_shader(safe_profile);
        }
    }

    Ok(())
}

/// Sets or disables the active shaderpack in `instances/<profile_id>/config/iris.properties` immediately.
pub fn set_active_shader_file_impl(profile_id: &str, filename: Option<&str>) -> Result<(), String> {
    let safe_profile = validate_safe_segment(profile_id, "ID de perfil")?;
    let Some(raw_name) = filename.map(str::trim).filter(|s| !s.is_empty()) else {
        disable_iris_shader(safe_profile);
        return Ok(());
    };
    let safe_file = validate_safe_segment(raw_name, "Nome do shader")?;

    let config_dir = app_data_dir()
        .join("instances")
        .join(safe_profile)
        .join("config");
    fs::create_dir_all(&config_dir).map_err(|e| e.to_string())?;
    let iris_path = config_dir.join("iris.properties");

    let content = if let Ok(existing) = fs::read_to_string(&iris_path) {
        let mut found_pack = false;
        let mut found_enable = false;
        let mut lines: Vec<String> = existing
            .lines()
            .map(|line| {
                let trimmed = line.trim_start();
                if trimmed.starts_with("shaderPack=") {
                    found_pack = true;
                    format!("shaderPack={}", safe_file)
                } else if trimmed.starts_with("enableShaders=") {
                    found_enable = true;
                    "enableShaders=true".to_string()
                } else {
                    line.to_string()
                }
            })
            .collect();
        if !found_pack {
            lines.push(format!("shaderPack={}", safe_file));
        }
        if !found_enable {
            lines.push("enableShaders=true".to_string());
        }
        format!("{}\n", lines.join("\n"))
    } else {
        format!("shaderPack={}\nenableShaders=true\n", safe_file)
    };

    fs::write(iris_path, content).map_err(|e| e.to_string())
}

/// Disables Iris shaders cleanly in `config/iris.properties` when no shader is selected.
pub fn disable_iris_shader(profile_id: &str) {
    let config_dir = app_data_dir()
        .join("instances")
        .join(profile_id)
        .join("config");
    let _ = fs::create_dir_all(&config_dir);
    let iris_path = config_dir.join("iris.properties");
    let content = if let Ok(existing) = fs::read_to_string(&iris_path) {
        let mut found = false;
        let mut lines: Vec<String> = existing
            .lines()
            .map(|line| {
                if line.trim_start().starts_with("enableShaders=") {
                    found = true;
                    "enableShaders=false".to_string()
                } else {
                    line.to_string()
                }
            })
            .collect();
        if !found {
            lines.push("enableShaders=false".to_string());
        }
        format!("{}\n", lines.join("\n"))
    } else {
        "enableShaders=false\n".to_string()
    };
    let _ = fs::write(iris_path, content);
}

/// Reconciles Velox-managed mod jars in `instances/<profile_id>/mods/` against `velox_managed_mods.json`.
/// Only removes jars previously installed by Velox that are no longer enabled (never touches manual user jars).
pub fn reconcile_managed_mods(
    profile_id: &str,
    active_filenames: &HashSet<String>,
    allow_prune: bool,
) {
    let instance_dir = app_data_dir().join("instances").join(profile_id);
    let mods_dir = instance_dir.join("mods");
    let manifest_path = instance_dir.join("velox_managed_mods.json");
    let _ = fs::create_dir_all(&instance_dir);

    let previous: Vec<String> = fs::read_to_string(&manifest_path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
        .unwrap_or_default();

    let next_set: HashSet<String> = if allow_prune {
        for old_name in &previous {
            if !active_filenames.contains(old_name)
                && !old_name.is_empty()
                && !old_name.contains("..")
                && !old_name.contains('/')
                && !old_name.contains('\\')
            {
                let old_path = mods_dir.join(old_name);
                if old_path.exists() {
                    let _ = fs::remove_file(old_path);
                }
            }
        }
        active_filenames.clone()
    } else {
        let mut merged: HashSet<String> = previous.into_iter().collect();
        merged.extend(active_filenames.iter().cloned());
        merged
    };

    let mut sorted: Vec<String> = next_set.into_iter().collect();
    sorted.sort();
    if let Ok(payload) = serde_json::to_string_pretty(&sorted) {
        let _ = fs::write(manifest_path, payload);
    }
}

/// Resolves and downloads a Fabric mod (plus its required Modrinth dependencies, like fabric-api)
/// into the instance `mods/` cache.
pub async fn ensure_mod_installed(
    profile_id: &str,
    slug: &str,
    mc_version: &str,
) -> Result<SyncModResult, String> {
    let (mut res, req_deps) = download_single_mod(profile_id, slug, mc_version).await?;

    // Auto-install required Modrinth dependencies (e.g., fabric-api, cloth-config, etc.)
    for dep_id in req_deps {
        if let Ok((dep_res, _)) = download_single_mod(profile_id, &dep_id, mc_version).await {
            if !res.all_filenames.contains(&dep_res.filename) {
                res.all_filenames.push(dep_res.filename);
            }
        }
    }

    Ok(res)
}

async fn download_single_mod(
    profile_id: &str,
    slug_or_id: &str,
    mc_version: &str,
) -> Result<(SyncModResult, Vec<String>), String> {
    let mods_dir: PathBuf = app_data_dir()
        .join("instances")
        .join(profile_id)
        .join("mods");
    fs::create_dir_all(&mods_dir).map_err(|e| e.to_string())?;

    let client = http_client()?;
    let url = format!("{}/project/{}/version", MODRINTH_API, slug_or_id);
    let loaders = "[\"fabric\"]";
    let versions = format!("[\"{}\"]", mc_version);

    let resp = client
        .get(url)
        .query(&[("loaders", loaders), ("game_versions", versions.as_str())])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let entries: Vec<VersionEntry> = resp.json().await.map_err(|e| e.to_string())?;
    let chosen = entries
        .first()
        .ok_or_else(|| {
            format!(
                "Nenhuma versão Fabric {} encontrada para {}",
                mc_version, slug_or_id
            )
        })?;

    let primary_file = chosen
        .files
        .iter()
        .find(|f| f.primary)
        .or(chosen.files.first())
        .ok_or_else(|| format!("Arquivo ausente para {}", slug_or_id))?;

    let req_deps: Vec<String> = chosen
        .dependencies
        .iter()
        .filter(|d| d.dependency_type == "required")
        .filter_map(|d| d.project_id.clone())
        .collect();

    let target = mods_dir.join(&primary_file.filename);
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
        let tmp_name = format!(
            "{}.{}.tmp",
            primary_file.filename,
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        );
        let tmp_path = mods_dir.join(tmp_name);
        fs::write(&tmp_path, &bytes).map_err(|e| e.to_string())?;
        if let Err(e) = fs::rename(&tmp_path, &target) {
            let _ = fs::remove_file(&tmp_path);
            if !target.exists() {
                return Err(e.to_string());
            }
        }
        false
    };

    Ok((
        SyncModResult {
            slug: slug_or_id.into(),
            filename: primary_file.filename.clone(),
            cached,
            all_filenames: vec![primary_file.filename.clone()],
        },
        req_deps,
    ))
}
