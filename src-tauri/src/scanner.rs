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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSearchMatch {
    pub path: String,
    pub relative_path: String,
    pub root_name: String,
    pub filename: String,
    pub line_number: usize,
    pub line_text: String,
    pub match_start: usize,
    pub match_end: usize,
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

pub fn is_supported_launch_file(path: &Path) -> bool {
    path.extension()
        .and_then(|s| s.to_str())
        .map(|s| matches!(s.to_ascii_lowercase().as_str(), "md" | "markdown" | "mdc" | "txt"))
        .unwrap_or(false)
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

/// UTF-8 safe case-insensitive match returning character offsets within a trimmed snippet.
fn find_char_snippet(line: &str, needle_lower: &str, needle_chars: usize) -> Option<(String, usize, usize)> {
    let lower_chars: Vec<char> = line.chars().flat_map(|c| c.to_lowercase()).collect();
    let needle_vec: Vec<char> = needle_lower.chars().collect();
    if needle_vec.is_empty() || lower_chars.len() < needle_vec.len() {
        return None;
    }

    // Fast path: match on original char-indexed lowercase comparison when 1:1 char length
    let orig_chars: Vec<char> = line.chars().collect();
    let mut found_char_idx: Option<usize> = None;
    if orig_chars.len() == lower_chars.len() {
        'outer: for i in 0..=(orig_chars.len() - needle_vec.len()) {
            for j in 0..needle_vec.len() {
                if lower_chars[i + j] != needle_vec[j] {
                    continue 'outer;
                }
            }
            found_char_idx = Some(i);
            break;
        }
    } else if line.to_lowercase().contains(needle_lower) {
        found_char_idx = Some(0);
    }

    let match_char_start = found_char_idx?;
    let max_snippet_chars = 180usize;
    let total_chars = orig_chars.len();

    if total_chars <= max_snippet_chars {
        let end = (match_char_start + needle_chars).min(total_chars);
        return Some((line.to_string(), match_char_start, end));
    }

    let half = max_snippet_chars.saturating_sub(needle_chars) / 2;
    let mut slice_start = match_char_start.saturating_sub(half);
    let slice_end = (slice_start + max_snippet_chars).min(total_chars);
    if slice_end - slice_start < max_snippet_chars {
        slice_start = slice_end.saturating_sub(max_snippet_chars);
    }

    let prefix = if slice_start > 0 { "…" } else { "" };
    let suffix = if slice_end < total_chars { "…" } else { "" };
    let body: String = orig_chars[slice_start..slice_end].iter().collect();
    let snippet = format!("{}{}{}", prefix, body, suffix);
    let prefix_len = if slice_start > 0 { 1 } else { 0 };
    let adj_start = match_char_start.saturating_sub(slice_start) + prefix_len;
    let adj_end = (adj_start + needle_chars).min(snippet.chars().count());

    Some((snippet, adj_start, adj_end))
}

/// Performs fast case-insensitive full-text search across all `.md`, `.markdown`, and `.mdc`
/// files inside the user's configured watched folders.
pub fn search_markdown_folders(
    folders: &[WatchedFolder],
    raw_query: &str,
    max_results: usize,
) -> Vec<ContentSearchMatch> {
    let query = raw_query.trim();
    if query.chars().count() < 2 || max_results == 0 {
        return Vec::new();
    }

    let needle_lower = query.to_lowercase();
    let needle_chars = needle_lower.chars().count();
    let max_matches_per_file = 12usize;
    let mut results: Vec<ContentSearchMatch> = Vec::new();

    'roots: for folder in folders {
        let root_path = PathBuf::from(&folder.path);
        if !root_path.is_dir() {
            continue;
        }

        let walker = WalkDir::new(&root_path)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| e.depth() == 0 || !is_ignored_dir(e));

        for item in walker.flatten() {
            if results.len() >= max_results {
                break 'roots;
            }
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
            let Ok(content) = fs::read_to_string(path) else {
                continue;
            };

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
            let display_path = strip_windows_verbatim_prefix(path);

            let mut file_hits = 0usize;
            for (idx, line) in content.lines().enumerate() {
                if results.len() >= max_results || file_hits >= max_matches_per_file {
                    break;
                }
                if let Some((snippet, match_start, match_end)) =
                    find_char_snippet(line, &needle_lower, needle_chars)
                {
                    results.push(ContentSearchMatch {
                        path: display_path.clone(),
                        relative_path: rel.clone(),
                        root_name: folder.name.clone(),
                        filename: filename.clone(),
                        line_number: idx + 1,
                        line_text: snippet,
                        match_start,
                        match_end,
                    });
                    file_hits += 1;
                }
            }
        }
    }

    results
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
