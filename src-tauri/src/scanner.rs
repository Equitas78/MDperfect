use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use walkdir::{DirEntry, WalkDir};

const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024; // 2 MB cap per text document
const MAX_FILES_PER_ROOT: usize = 5000;

const IGNORED_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "dist",
    "target",
    "build",
    ".next",
    "__pycache__",
    ".venv",
    "venv",
    "out",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchedFolder {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedMarkdownEntry {
    pub path: String,
    pub relative_path: String,
    pub root_path: String,
    pub root_name: String,
    pub filename: String,
    pub extension: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub folders: Vec<WatchedFolder>,
    pub entries: Vec<ScannedMarkdownEntry>,
}

fn is_ignored_dir(entry: &DirEntry) -> bool {
    if !entry.file_type().is_dir() {
        return false;
    }
    entry
        .file_name()
        .to_str()
        .map(|name| IGNORED_DIRS.contains(&name))
        .unwrap_or(false)
}

fn is_markdown_or_rule_ext(ext: &str) -> bool {
    matches!(ext, "md" | "markdown" | "mdc")
}

fn is_harness_text_ext(ext: &str) -> bool {
    matches!(ext, "md" | "markdown" | "mdc" | "yaml" | "yml" | "json" | "txt")
}

fn to_posix_relative(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

pub fn normalize_folder_entry(raw_path: &Path) -> Result<WatchedFolder, String> {
    if !raw_path.exists() {
        return Err(format!("Folder does not exist: {}", raw_path.display()));
    }
    if !raw_path.is_dir() {
        return Err(format!("Path is not a directory: {}", raw_path.display()));
    }
    let canonical = fs::canonicalize(raw_path)
        .map_err(|e| format!("Failed to resolve folder path: {}", e))?;
    // Strip Windows extended-length UNC prefix (\\?\) for clean UI display when safe
    let display_path = strip_windows_verbatim_prefix(&canonical);
    let name = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| display_path.clone());

    Ok(WatchedFolder {
        path: display_path,
        name,
    })
}

pub fn strip_windows_verbatim_prefix(path: &Path) -> String {
    let raw = path.to_string_lossy().to_string();
    if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        if !stripped.starts_with("UNC\\") {
            return stripped.to_string();
        }
    }
    raw
}

pub fn normalize_file_path(raw_path: &Path) -> Result<PathBuf, String> {
    if !raw_path.exists() {
        return Err(format!("File does not exist: {}", raw_path.display()));
    }
    if !raw_path.is_file() {
        return Err(format!("Path is not a regular file: {}", raw_path.display()));
    }
    fs::canonicalize(raw_path).map_err(|e| format!("Failed to resolve file path: {}", e))
}

pub fn load_persisted_folders(config_path: &Path) -> Vec<WatchedFolder> {
    let Ok(raw) = fs::read_to_string(config_path) else {
        return Vec::new();
    };
    let parsed: Vec<WatchedFolder> = serde_json::from_str(&raw).unwrap_or_default();
    parsed
        .into_iter()
        .filter(|f| Path::new(&f.path).is_dir())
        .collect()
}

pub fn save_persisted_folders(config_path: &Path, folders: &[WatchedFolder]) -> Result<(), String> {
    if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create app data directory: {}", e))?;
    }
    let json = serde_json::to_string_pretty(folders)
        .map_err(|e| format!("Failed to serialize watched folders: {}", e))?;
    fs::write(config_path, json).map_err(|e| format!("Failed to write watched folders: {}", e))
}

pub fn load_persisted_files(config_path: &Path) -> Vec<PathBuf> {
    let Ok(raw) = fs::read_to_string(config_path) else {
        return Vec::new();
    };
    let parsed: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
    parsed
        .into_iter()
        .filter_map(|p| normalize_file_path(Path::new(&p)).ok())
        .collect()
}

pub fn save_persisted_files(config_path: &Path, files: &[PathBuf]) -> Result<(), String> {
    if let Some(parent) = config_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create app data directory: {}", e))?;
    }
    let serialized: Vec<String> = files
        .iter()
        .map(|p| strip_windows_verbatim_prefix(p))
        .collect();
    let json = serde_json::to_string_pretty(&serialized)
        .map_err(|e| format!("Failed to serialize opened files: {}", e))?;
    fs::write(config_path, json).map_err(|e| format!("Failed to write opened files: {}", e))
}

/// Scans all registered folders recursively for `.md`, `.markdown`, and `.mdc` files.
pub fn scan_markdown_folders(folders: &[WatchedFolder]) -> ScanResult {
    let mut entries: Vec<ScannedMarkdownEntry> = Vec::new();

    for folder in folders {
        let root_path = PathBuf::from(&folder.path);
        if !root_path.is_dir() {
            continue;
        }
        let mut count_for_root = 0usize;

        let walker = WalkDir::new(&root_path)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| e.depth() == 0 || !is_ignored_dir(e));

        for item in walker.flatten() {
            if !item.file_type().is_file() {
                continue;
            }
            let path = item.path();
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();

            if !is_markdown_or_rule_ext(&ext) {
                continue;
            }

            let Ok(meta) = item.metadata() else {
                continue;
            };
            if meta.len() > MAX_FILE_BYTES {
                continue;
            }

            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            let rel = path
                .strip_prefix(&root_path)
                .map(to_posix_relative)
                .unwrap_or_else(|_| {
                    path.file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default()
                });

            let filename = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            entries.push(ScannedMarkdownEntry {
                path: strip_windows_verbatim_prefix(path),
                relative_path: rel,
                root_path: folder.path.clone(),
                root_name: folder.name.clone(),
                filename,
                extension: ext,
                size_bytes: meta.len(),
                modified_ms,
            });

            count_for_root += 1;
            if count_for_root >= MAX_FILES_PER_ROOT {
                break;
            }
        }
    }

    entries.sort_by(|a, b| {
        a.root_name
            .to_lowercase()
            .cmp(&b.root_name.to_lowercase())
            .then_with(|| a.relative_path.to_lowercase().cmp(&b.relative_path.to_lowercase()))
    });

    ScanResult {
        folders: folders.to_vec(),
        entries,
    }
}

/// Reads all Harness / Cursor text files (`.md`, `.mdc`, `.yaml`, `.yml`, `.json`, `.txt`)
/// inside a single registered root directory so the Harness Cockpit can load them directly.
pub fn read_folder_harness_files(
    root_path_str: &str,
    allowed_roots: &[WatchedFolder],
) -> Result<HashMap<String, String>, String> {
    let target_root = ensure_root_allowed(Path::new(root_path_str), allowed_roots)?;
    let mut files = HashMap::new();
    let mut count = 0usize;

    let walker = WalkDir::new(&target_root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !is_ignored_dir(e));

    for item in walker.flatten() {
        if !item.file_type().is_file() {
            continue;
        }
        let path = item.path();
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();

        if !is_harness_text_ext(&ext) {
            continue;
        }
        let Ok(meta) = item.metadata() else {
            continue;
        };
        if meta.len() > MAX_FILE_BYTES {
            continue;
        }

        if let Ok(rel) = path.strip_prefix(&target_root) {
            if let Ok(text) = fs::read_to_string(path) {
                files.insert(to_posix_relative(rel), text);
                count += 1;
                if count >= MAX_FILES_PER_ROOT {
                    break;
                }
            }
        }
    }

    Ok(files)
}

fn ensure_root_allowed(target: &Path, allowed_roots: &[WatchedFolder]) -> Result<PathBuf, String> {
    let canonical_target = fs::canonicalize(target)
        .map_err(|e| format!("Cannot resolve path {}: {}", target.display(), e))?;
    for root in allowed_roots {
        if let Ok(canonical_root) = fs::canonicalize(&root.path) {
            if canonical_target.starts_with(&canonical_root) {
                return Ok(canonical_target);
            }
        }
    }
    Err("Access denied: file is outside configured watched folders.".to_string())
}

fn ensure_file_allowed(
    target: &Path,
    allowed_roots: &[WatchedFolder],
    allowed_files: &[PathBuf],
) -> Result<PathBuf, String> {
    let canonical_target = fs::canonicalize(target)
        .map_err(|e| format!("Cannot resolve path {}: {}", target.display(), e))?;
    for root in allowed_roots {
        if let Ok(canonical_root) = fs::canonicalize(&root.path) {
            if canonical_target.starts_with(&canonical_root) {
                return Ok(canonical_target);
            }
        }
    }
    for allowed_file in allowed_files {
        if let Ok(canonical_allowed) = fs::canonicalize(allowed_file) {
            if canonical_target == canonical_allowed {
                return Ok(canonical_target);
            }
        }
    }
    Err("Access denied: file is outside configured watched folders or opened files.".to_string())
}

pub fn read_file_within_roots(
    file_path: &str,
    allowed_roots: &[WatchedFolder],
    allowed_files: &[PathBuf],
) -> Result<String, String> {
    let canonical = ensure_file_allowed(Path::new(file_path), allowed_roots, allowed_files)?;
    let meta = fs::metadata(&canonical).map_err(|e| format!("Cannot inspect file: {}", e))?;
    if !meta.is_file() {
        return Err("Target path is not a regular file.".to_string());
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err("File exceeds maximum supported text size (2 MB).".to_string());
    }
    fs::read_to_string(&canonical).map_err(|e| format!("Failed to read file: {}", e))
}

pub fn write_file_within_roots(
    file_path: &str,
    content: &str,
    allowed_roots: &[WatchedFolder],
    allowed_files: &[PathBuf],
) -> Result<(), String> {
    let canonical = ensure_file_allowed(Path::new(file_path), allowed_roots, allowed_files)?;
    let ext = canonical
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !is_harness_text_ext(&ext) {
        return Err("Refused to write to non-Markdown/text file extension.".to_string());
    }
    fs::write(&canonical, content).map_err(|e| format!("Failed to save file: {}", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_path_outside_allowed_roots_and_permits_opened_file() {
        let temp = std::env::temp_dir().join("md_perfect_scanner_test");
        let allowed_dir = temp.join("allowed");
        let outside_file = temp.join("secret.md");
        let _ = fs::create_dir_all(&allowed_dir);
        let _ = fs::write(&outside_file, "# Secret");

        let root = normalize_folder_entry(&allowed_dir).expect("valid root");
        let rejected = read_file_within_roots(&outside_file.to_string_lossy(), &[root.clone()], &[]);
        assert!(rejected.is_err());

        let allowed_file = normalize_file_path(&outside_file).expect("valid file");
        let permitted = read_file_within_roots(
            &outside_file.to_string_lossy(),
            &[root],
            &[allowed_file],
        );
        assert_eq!(permitted.expect("should read opened file"), "# Secret");

        let _ = fs::remove_dir_all(&temp);
    }
}
