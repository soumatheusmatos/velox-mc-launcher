use serde::Serialize;
use std::env;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaInstallation {
    pub path: String,
    pub version: String,
    pub major: u32,
}

/// Detects Java installations rapidly by probing JAVA_HOME, PATH, and standard Windows JDK roots.
pub fn detect_java_installations() -> Vec<JavaInstallation> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(java_home) = env::var("JAVA_HOME") {
        candidates.push(PathBuf::from(java_home).join("bin").join("java.exe"));
    }

    if let Ok(path_var) = env::var("PATH") {
        for entry in env::split_paths(&path_var) {
            let exe = entry.join("java.exe");
            if exe.exists() {
                candidates.push(exe);
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let roots = [
            r"C:\Program Files\Eclipse Adoptium",
            r"C:\Program Files\Java",
            r"C:\Program Files\Microsoft",
            r"C:\Program Files\Zulu",
            r"C:\Program Files\Amazon Corretto",
            r"C:\Program Files\BellSoft",
        ];
        for root in roots {
            if let Ok(entries) = std::fs::read_dir(root) {
                for entry in entries.flatten() {
                    let exe = entry.path().join("bin").join("java.exe");
                    if exe.exists() {
                        candidates.push(exe);
                    }
                }
            }
        }
    }

    candidates.sort();
    candidates.dedup();

    let mut found = Vec::new();
    for exe in candidates {
        if !exe.exists() {
            continue;
        }
        let mut ver_cmd = Command::new(&exe);
        ver_cmd.arg("-version");
        #[cfg(target_os = "windows")]
        ver_cmd.creation_flags(CREATE_NO_WINDOW);
        if let Ok(output) = ver_cmd.output() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let first_line = stderr.lines().next().unwrap_or("Unknown").trim().to_string();
            let major = parse_major_version(&first_line);
            found.push(JavaInstallation {
                path: exe.to_string_lossy().to_string(),
                version: first_line,
                major,
            });
        }
    }

    // Prioritize Java 21+ for Minecraft 1.21+
    found.sort_by(|a, b| b.major.cmp(&a.major));
    found
}

/// Probes the major Java version (e.g., 8, 17, 21) of a specific java/javaw binary without opening a console window.
pub fn probe_java_major(path: &Path) -> Option<u32> {
    if !path.exists() {
        return None;
    }
    let probe_exe = if cfg!(target_os = "windows")
        && path
            .file_name()
            .and_then(|n| n.to_str())
            .map(|n| n.eq_ignore_ascii_case("javaw.exe"))
            .unwrap_or(false)
    {
        let java_sibling = path.with_file_name("java.exe");
        if java_sibling.exists() {
            java_sibling
        } else {
            path.to_path_buf()
        }
    } else {
        path.to_path_buf()
    };

    let mut ver_cmd = Command::new(&probe_exe);
    ver_cmd.arg("-version");
    #[cfg(target_os = "windows")]
    ver_cmd.creation_flags(CREATE_NO_WINDOW);
    let output = ver_cmd.output().ok()?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    let first_line = stderr.lines().next().unwrap_or("").trim();
    let major = parse_major_version(first_line);
    if major > 0 {
        Some(major)
    } else {
        None
    }
}

fn parse_major_version(version_line: &str) -> u32 {
    if let Some(start) = version_line.find('"') {
        let rest = &version_line[start + 1..];
        if let Some(end) = rest.find('"') {
            let ver = &rest[..end];
            let first = ver.split('.').next().unwrap_or("0");
            if first == "1" {
                return ver
                    .split('.')
                    .nth(1)
                    .and_then(|s| s.parse::<u32>().ok())
                    .unwrap_or(8);
            }
            return first.parse::<u32>().unwrap_or(0);
        }
    }
    0
}

pub fn recommended_jvm_args(preset: &str, memory_mb: u32) -> Vec<String> {
    let min_mb = (memory_mb / 2).max(1024);
    match preset {
        "zgc-gen" => vec![
            format!("-Xms{}M", min_mb),
            format!("-Xmx{}M", memory_mb),
            "-XX:+UseZGC".into(),
            "-XX:+ZGenerational".into(),
            "-XX:+AlwaysPreTouch".into(),
            "-XX:+UnlockExperimentalVMOptions".into(),
            "-Djava.net.preferIPv4Stack=true".into(),
        ],
        "aikar" => vec![
            format!("-Xms{}M", min_mb),
            format!("-Xmx{}M", memory_mb),
            "-XX:+UseG1GC".into(),
            "-XX:+ParallelRefProcEnabled".into(),
            "-XX:MaxGCPauseMillis=200".into(),
            "-XX:+UnlockExperimentalVMOptions".into(),
            "-XX:+DisableExplicitGC".into(),
            "-XX:G1NewSizePercent=30".into(),
            "-XX:G1MaxNewSizePercent=40".into(),
        ],
        _ => vec![
            format!("-Xms{}M", min_mb),
            format!("-Xmx{}M", memory_mb),
        ],
    }
}
