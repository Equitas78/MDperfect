mod scanner;
mod watcher;

use scanner::{
    is_supported_launch_file, load_persisted_files, load_persisted_folders, normalize_file_path,
    normalize_folder_entry, read_file_within_roots, read_folder_harness_files,
    save_persisted_files, save_persisted_folders, scan_markdown_folders, search_markdown_folders,
    strip_windows_verbatim_prefix, write_file_within_roots, ContentSearchMatch, ScanResult,
    WatchedFolder,
};
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use watcher::FolderWatcherManager;

struct DesktopState {
    config_path: PathBuf,
    opened_files_config_path: PathBuf,
    folders: Mutex<Vec<WatchedFolder>>,
    opened_files: Mutex<Vec<PathBuf>>,
    pending_launch_files: Mutex<Vec<PickedMarkdownFile>>,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PickedMarkdownFile {
    path: String,
    filename: String,
    content: String,
}

fn register_and_read_file(
    raw_path: PathBuf,
    state: &DesktopState,
) -> Result<PickedMarkdownFile, String> {
    if !is_supported_launch_file(&raw_path) {
        return Err("Only Markdown (.md, .markdown, .mdc) and .txt files can be opened.".to_string());
    }

    let canonical = normalize_file_path(&raw_path)?;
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
    Ok(PickedMarkdownFile {
        path: display_path,
        filename,
        content,
    })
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
fn take_pending_launch_files(
    state: State<'_, DesktopState>,
) -> Result<Vec<PickedMarkdownFile>, String> {
    let mut guard = state
        .pending_launch_files
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?;
    Ok(guard.drain(..).collect())
}

#[tauri::command]
fn open_local_file_by_path(
    path: String,
    state: State<'_, DesktopState>,
) -> Result<PickedMarkdownFile, String> {
    register_and_read_file(PathBuf::from(path), &state)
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

    let result = register_and_read_file(path_buf, &state)?;
    Ok(Some(result))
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
fn search_watched_folders(
    query: String,
    max_results: Option<usize>,
    state: State<'_, DesktopState>,
) -> Result<Vec<ContentSearchMatch>, String> {
    let folders = state
        .folders
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    let cap = max_results.unwrap_or(150).min(500);
    Ok(search_markdown_folders(&folders, &query, cap))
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
    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.set_focus();
        }

        let state = app.state::<DesktopState>();
        let mut opened: Vec<PickedMarkdownFile> = Vec::new();
        for arg in argv.into_iter().skip(1) {
            if arg.starts_with('-') {
                continue;
            }
            let candidate = PathBuf::from(&arg);
            if !is_supported_launch_file(&candidate) {
                continue;
            }
            if let Ok(file) = register_and_read_file(candidate, &state) {
                opened.push(file);
            }
        }

        if !opened.is_empty() {
            let _ = app.emit("md-perfect://open-files", opened);
        }
    }));

    builder
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("MD-Perfect"));
            let config_path = app_data.join("watched-folders.json");
            let opened_files_config_path = app_data.join("opened-files.json");
            let initial_folders = load_persisted_folders(&config_path);
            let mut initial_opened_files = load_persisted_files(&opened_files_config_path);

            // Capture any Markdown files passed via Windows Explorer "Open With" or CLI args
            let mut launch_files: Vec<PickedMarkdownFile> = Vec::new();
            let mut opened_files_changed = false;
            for arg in std::env::args().skip(1) {
                if arg.starts_with('-') {
                    continue;
                }
                let candidate = PathBuf::from(&arg);
                if !is_supported_launch_file(&candidate) {
                    continue;
                }
                if let Ok(canonical) = normalize_file_path(&candidate) {
                    let display_path = strip_windows_verbatim_prefix(&canonical);
                    let already = initial_opened_files.iter().any(|existing| {
                        strip_windows_verbatim_prefix(existing).eq_ignore_ascii_case(&display_path)
                    });
                    if !already {
                        initial_opened_files.push(canonical.clone());
                        opened_files_changed = true;
                    }
                    if let Ok(content) =
                        read_file_within_roots(&display_path, &initial_folders, &initial_opened_files)
                    {
                        let filename = canonical
                            .file_name()
                            .and_then(|n| n.to_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| "untitled.md".to_string());
                        launch_files.push(PickedMarkdownFile {
                            path: display_path,
                            filename,
                            content,
                        });
                    }
                }
            }
            if opened_files_changed {
                let _ = save_persisted_files(&opened_files_config_path, &initial_opened_files);
            }

            let mut watcher = FolderWatcherManager::new(app.handle().clone());
            watcher.sync_targets(&initial_folders, &initial_opened_files);

            app.manage(DesktopState {
                config_path,
                opened_files_config_path,
                folders: Mutex::new(initial_folders),
                opened_files: Mutex::new(initial_opened_files),
                pending_launch_files: Mutex::new(launch_files),
                watcher: Mutex::new(watcher),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            get_watched_folders,
            take_pending_launch_files,
            open_local_file_by_path,
            pick_local_markdown_file,
            pick_and_add_folder,
            add_watched_folder,
            remove_watched_folder,
            scan_watched_folders,
            search_watched_folders,
            scan_folder_contents,
            read_local_file,
            write_local_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MD-Perfect");
}
