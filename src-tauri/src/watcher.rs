use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

use crate::scanner::WatchedFolder;

pub const FOLDERS_CHANGED_EVENT: &str = "md-perfect://folders-changed";

pub struct FolderWatcherManager {
    watcher: Option<RecommendedWatcher>,
    watched_paths: HashSet<PathBuf>,
}

impl FolderWatcherManager {
    pub fn new(app: AppHandle) -> Self {
        let last_emit = Arc::new(Mutex::new(Instant::now() - Duration::from_secs(10)));
        let last_emit_cb = Arc::clone(&last_emit);

        let watcher = RecommendedWatcher::new(
            move |res: notify::Result<Event>| {
                if let Ok(event) = res {
                    let touches_relevant = event.paths.iter().any(|p| {
                        p.extension()
                            .and_then(|e| e.to_str())
                            .map(|e| {
                                matches!(
                                    e.to_ascii_lowercase().as_str(),
                                    "md" | "markdown" | "mdc" | "yaml" | "yml" | "json"
                                )
                            })
                            .unwrap_or(false)
                    });
                    if !touches_relevant {
                        return;
                    }

                    // Debounce bursts (e.g. git checkout or bulk edits) to at most once per 400ms
                    if let Ok(mut guard) = last_emit_cb.lock() {
                        let now = Instant::now();
                        if now.duration_since(*guard) >= Duration::from_millis(400) {
                            *guard = now;
                            let _ = app.emit(FOLDERS_CHANGED_EVENT, ());
                        }
                    }
                }
            },
            Config::default(),
        )
        .ok();

        Self {
            watcher,
            watched_paths: HashSet::new(),
        }
    }

    pub fn sync_folders(&mut self, folders: &[WatchedFolder]) {
        let Some(watcher) = self.watcher.as_mut() else {
            return;
        };

        let desired: HashSet<PathBuf> = folders.iter().map(|f| PathBuf::from(&f.path)).collect();

        for existing in self.watched_paths.difference(&desired).cloned().collect::<Vec<_>>() {
            let _ = watcher.unwatch(&existing);
            self.watched_paths.remove(&existing);
        }

        for target in desired.difference(&self.watched_paths).cloned().collect::<Vec<_>>() {
            if target.is_dir() && watcher.watch(&target, RecursiveMode::Recursive).is_ok() {
                self.watched_paths.insert(target);
            }
        }
    }
}
