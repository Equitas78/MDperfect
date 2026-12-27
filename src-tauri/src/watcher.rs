use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

use crate::scanner::{strip_windows_verbatim_prefix, WatchedFolder};

pub const FOLDERS_CHANGED_EVENT: &str = "md-perfect://folders-changed";

const TRAILING_DEBOUNCE_MS: u64 = 200;
const MAX_DEBOUNCE_WAIT_MS: u64 = 1000;

struct DebounceState {
    pending_paths: HashSet<String>,
    first_event: Option<Instant>,
    last_event: Option<Instant>,
}

pub struct FolderWatcherManager {
    watcher: Option<RecommendedWatcher>,
    recursive_paths: HashSet<PathBuf>,
    non_recursive_paths: HashSet<PathBuf>,
}

impl FolderWatcherManager {
    pub fn new(app: AppHandle) -> Self {
        let shared = Arc::new((
            Mutex::new(DebounceState {
                pending_paths: HashSet::new(),
                first_event: None,
                last_event: None,
            }),
            Condvar::new(),
        ));

        // Background trailing-debounce worker so rapid atomic writes / renames
        // from external IDE agents always emit after the file finishes flushing.
        let worker_shared = Arc::clone(&shared);
        let worker_app = app.clone();
        thread::spawn(move || {
            let (lock, cvar) = &*worker_shared;
            loop {
                let paths_to_emit: Vec<String> = {
                    let mut state = match lock.lock() {
                        Ok(g) => g,
                        Err(_) => return,
                    };

                    while state.pending_paths.is_empty() {
                        state = match cvar.wait(state) {
                            Ok(g) => g,
                            Err(_) => return,
                        };
                    }

                    loop {
                        let now = Instant::now();
                        let last = state.last_event.unwrap_or(now);
                        let first = state.first_event.unwrap_or(now);
                        let since_last = now.saturating_duration_since(last);
                        let since_first = now.saturating_duration_since(first);

                        let debounce = Duration::from_millis(TRAILING_DEBOUNCE_MS);
                        let max_wait = Duration::from_millis(MAX_DEBOUNCE_WAIT_MS);

                        if since_last >= debounce || since_first >= max_wait {
                            break;
                        }

                        let remaining = debounce.saturating_sub(since_last);
                        let (next_state, _) = match cvar.wait_timeout(state, remaining) {
                            Ok(res) => res,
                            Err(_) => return,
                        };
                        state = next_state;
                    }

                    let drained = state.pending_paths.drain().collect::<Vec<_>>();
                    state.first_event = None;
                    state.last_event = None;
                    drained
                };

                if !paths_to_emit.is_empty() {
                    let _ = worker_app.emit(FOLDERS_CHANGED_EVENT, paths_to_emit);
                }
            }
        });

        let cb_shared = Arc::clone(&shared);
        let watcher = RecommendedWatcher::new(
            move |res: notify::Result<Event>| {
                if let Ok(event) = res {
                    let mut matched_paths: Vec<String> = Vec::new();
                    for p in &event.paths {
                        let is_relevant = p
                            .extension()
                            .and_then(|e| e.to_str())
                            .map(|e| {
                                matches!(
                                    e.to_ascii_lowercase().as_str(),
                                    "md" | "markdown" | "mdc" | "yaml" | "yml" | "json" | "txt"
                                )
                            })
                            .unwrap_or(false);

                        if is_relevant {
                            matched_paths.push(strip_windows_verbatim_prefix(p));
                        }
                    }

                    if matched_paths.is_empty() {
                        return;
                    }

                    let (lock, cvar) = &*cb_shared;
                    if let Ok(mut state) = lock.lock() {
                        let now = Instant::now();
                        if state.first_event.is_none() {
                            state.first_event = Some(now);
                        }
                        state.last_event = Some(now);
                        for p in matched_paths {
                            state.pending_paths.insert(p);
                        }
                        cvar.notify_one();
                    }
                }
            },
            Config::default(),
        )
        .ok();

        Self {
            watcher,
            recursive_paths: HashSet::new(),
            non_recursive_paths: HashSet::new(),
        }
    }

    /// Synchronizes recursive watches for scanned folders and non-recursive watches
    /// for parent directories of individually opened local Markdown files.
    pub fn sync_targets(&mut self, folders: &[WatchedFolder], opened_files: &[PathBuf]) {
        let Some(watcher) = self.watcher.as_mut() else {
            return;
        };

        let desired_recursive: HashSet<PathBuf> = folders
            .iter()
            .map(|f| PathBuf::from(&f.path))
            .filter(|p| p.is_dir())
            .collect();

        let desired_non_recursive: HashSet<PathBuf> = opened_files
            .iter()
            .filter_map(|f| f.parent().map(|p| p.to_path_buf()))
            .filter(|parent| {
                parent.is_dir() && !desired_recursive.iter().any(|root| parent.starts_with(root))
            })
            .collect();

        // Unwatch removed recursive roots
        for existing in self
            .recursive_paths
            .difference(&desired_recursive)
            .cloned()
            .collect::<Vec<_>>()
        {
            let _ = watcher.unwatch(&existing);
            self.recursive_paths.remove(&existing);
        }

        // Unwatch removed non-recursive parent dirs (or ones promoted into recursive roots)
        for existing in self
            .non_recursive_paths
            .difference(&desired_non_recursive)
            .cloned()
            .collect::<Vec<_>>()
        {
            let _ = watcher.unwatch(&existing);
            self.non_recursive_paths.remove(&existing);
        }

        // Watch newly added recursive roots
        for target in desired_recursive
            .difference(&self.recursive_paths)
            .cloned()
            .collect::<Vec<_>>()
        {
            if watcher.watch(&target, RecursiveMode::Recursive).is_ok() {
                self.recursive_paths.insert(target);
            }
        }

        // Watch newly added standalone file parent dirs
        for target in desired_non_recursive
            .difference(&self.non_recursive_paths)
            .cloned()
            .collect::<Vec<_>>()
        {
            if watcher.watch(&target, RecursiveMode::NonRecursive).is_ok() {
                self.non_recursive_paths.insert(target);
            }
        }
    }
}
