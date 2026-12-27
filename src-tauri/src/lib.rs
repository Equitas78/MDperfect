mod scanner;
mod watcher;

use scanner::{
    load_persisted_files, load_persisted_folders, normalize_file_path, normalize_folder_entry,
    read_file_within_roots, read_folder_harness_files, save_persisted_files,
    save_persisted_folders, scan_markdown_folders, strip_windows_verbatim_prefix,
    write_file_within_roots, ScanResult, WatchedFolder,
};
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use watcher::FolderWatcherManager;

struct DesktopState {
    config_path: PathBuf,
    opened_files_config_path: PathBuf,
    folders: Mutex<Vec<WatchedFolder>>,
    opened_files: Mutex<Vec<PathBuf>>,
    watcher: Mutex<FolderWatcherManager>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeInfo {
    is_desktop: bool,
    app_name: String,
    platform: String,
    version: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PickedMarkdownFile {
    path: String,
    filename: String,
    content: String,
}

#[tauri::command]
fn get_runtime_info() -> RuntimeInfo {
    RuntimeInfo {
        is_desktop: true,
        app_name: "MD-Perfect.exe".to_string(),
        platform: std::env::consts::OS.to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[tauri::command]
fn get_watched_folders(state: State<'_, DesktopState>) -> Result<Vec<WatchedFolder>, String> {
    let guard = state.folders.lock().map_err(|_| "State lock poisoned".to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
async fn pick_local_markdown_file(
    app: AppHandle,
    state: State<'_, DesktopState>,
) -> Result<Option<PickedMarkdownFile>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Open Markdown file")
        .add_filter("Markdown files", &["md", "markdown", "mdc", "txt"])
        .blocking_pick_file();

    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path_buf = file_path
        .into_path()
        .map_err(|e| format!("Invalid selected file path: {}", e))?;

    let canonical = normalize_file_path(&path_buf)?;
    let display_path = strip_windows_verbatim_prefix(&canonical);
    let filename = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| "untitled.md".to_string());

    let folders = state
        .folders
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();

    let mut opened_files = state
        .opened_files
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;

    let already_tracked = opened_files.iter().any(|existing| {
        strip_windows_verbatim_prefix(existing).eq_ignore_ascii_case(&display_path)
    });
    if !already_tracked {
        opened_files.push(canonical.clone());
        let _ = save_persisted_files(&state.opened_files_config_path, &opened_files);
        if let Ok(mut watcher) = state.watcher.lock() {
            watcher.sync_targets(&folders, &opened_files);
        }
    }

    let content = read_file_within_roots(&display_path, &folders, &opened_files)?;
    Ok(Some(PickedMarkdownFile {
        path: display_path,
        filename,
        content,
    }))
}

#[tauri::command]
async fn pick_and_add_folder(
    app: AppHandle,
    state: State<'_, DesktopState>,
) -> Result<Option<WatchedFolder>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Select folder to scan for Markdown files")
        .blocking_pick_folder();

    let Some(file_path) = picked else {
        return Ok(None);
    };
    let path_buf = file_path
        .into_path()
        .map_err(|e| format!("Invalid selected folder path: {}", e))?;

    let entry = normalize_folder_entry(&path_buf)?;
    let mut folders = state.folders.lock().map_err(|_| "State lock poisoned".to_string())?;
    let opened_files = state
        .opened_files
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    if !folders.iter().any(|f| f.path.eq_ignore_ascii_case(&entry.path)) {
        folders.push(entry.clone());
        save_persisted_folders(&state.config_path, &folders)?;
        if let Ok(mut watcher) = state.watcher.lock() {
            watcher.sync_targets(&folders, &opened_files);
        }
    }
    Ok(Some(entry))
}

#[tauri::command]
fn add_watched_folder(
    path: String,
    state: State<'_, DesktopState>,
) -> Result<WatchedFolder, String> {
    let entry = normalize_folder_entry(&PathBuf::from(path))?;
    let mut folders = state.folders.lock().map_err(|_| "State lock poisoned".to_string())?;
    let opened_files = state
        .opened_files
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    if !folders.iter().any(|f| f.path.eq_ignore_ascii_case(&entry.path)) {
        folders.push(entry.clone());
        save_persisted_folders(&state.config_path, &folders)?;
        if let Ok(mut watcher) = state.watcher.lock() {
            watcher.sync_targets(&folders, &opened_files);
        }
    }
    Ok(entry)
}

#[tauri::command]
fn remove_watched_folder(
    path: String,
    state: State<'_, DesktopState>,
) -> Result<Vec<WatchedFolder>, String> {
    let mut folders = state.folders.lock().map_err(|_| "State lock poisoned".to_string())?;
    let opened_files = state
        .opened_files
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    folders.retain(|f| !f.path.eq_ignore_ascii_case(&path));
    save_persisted_folders(&state.config_path, &folders)?;
    if let Ok(mut watcher) = state.watcher.lock() {
        watcher.sync_targets(&folders, &opened_files);
    }
    Ok(folders.clone())
}

#[tauri::command]
fn scan_watched_folders(state: State<'_, DesktopState>) -> Result<ScanResult, String> {
    let folders = state
        .folders
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    Ok(scan_markdown_folders(&folders))
}

#[tauri::command]
fn scan_folder_contents(
    root_path: String,
    state: State<'_, DesktopState>,
) -> Result<HashMap<String, String>, String> {
    let folders = state
        .folders
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    read_folder_harness_files(&root_path, &folders)
}

#[tauri::command]
fn read_local_file(path: String, state: State<'_, DesktopState>) -> Result<String, String> {
    let folders = state
        .folders
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    let opened_files = state
        .opened_files
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    read_file_within_roots(&path, &folders, &opened_files)
}

#[tauri::command]
fn write_local_file(
    path: String,
    content: String,
    state: State<'_, DesktopState>,
) -> Result<(), String> {
    let folders = state
        .folders
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    let opened_files = state
        .opened_files
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    write_file_within_roots(&path, &content, &folders, &opened_files)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("MD-Perfect"));
            let config_path = app_data.join("watched-folders.json");
            let opened_files_config_path = app_data.join("opened-files.json");
            let initial_folders = load_persisted_folders(&config_path);
            let initial_opened_files = load_persisted_files(&opened_files_config_path);

            let mut watcher = FolderWatcherManager::new(app.handle().clone());
            watcher.sync_targets(&initial_folders, &initial_opened_files);

            app.manage(DesktopState {
                config_path,
                opened_files_config_path,
                folders: Mutex::new(initial_folders),
                opened_files: Mutex::new(initial_opened_files),
                watcher: Mutex::new(watcher),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            get_watched_folders,
            pick_local_markdown_file,
            pick_and_add_folder,
            add_watched_folder,
            remove_watched_folder,
            scan_watched_folders,
            scan_folder_contents,
            read_local_file,
            write_local_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MD-Perfect");
}
