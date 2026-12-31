/**
 * Typed bridge between MD Perfect's React frontend and the native Tauri v2
 * Rust backend inside MD-Perfect.exe (via `withGlobalTauri: true`).
 * Safely returns null / false when running in a standard web browser.
 */

import type { ContentSearchMatch } from './folderSearch';

export interface DesktopRuntimeInfo {
  isDesktop: boolean;
  appName: string;
  platform: string;
  version: string;
}

export interface WatchedFolder {
  path: string;
  name: string;
}

export interface ScannedMarkdownEntry {
  path: string;
  relativePath: string;
  rootPath: string;
  rootName: string;
  filename: string;
  extension: string;
  sizeBytes: number;
  modifiedMs: number;
}

export interface DesktopScanResult {
  folders: WatchedFolder[];
  entries: ScannedMarkdownEntry[];
}

export interface PickedDesktopMarkdownFile {
  path: string;
  filename: string;
  content: string;
}

interface TauriGlobal {
  core?: {
    invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  };
  event?: {
    listen<T = unknown>(
      event: string,
      handler: (event: { payload: T }) => void,
    ): Promise<() => void>;
  };
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
    __TAURI_INTERNALS__?: {
      invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  }
}

export function isDesktopApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__TAURI__?.core?.invoke || window.__TAURI_INTERNALS__?.invoke);
}

async function invokeDesktop<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const invokeFn = window.__TAURI__?.core?.invoke ?? window.__TAURI_INTERNALS__?.invoke;
  if (!invokeFn) {
    throw new Error('MD-Perfect.exe desktop runtime is not available in browser mode.');
  }
  return invokeFn<T>(cmd, args);
}

export async function getDesktopRuntimeInfo(): Promise<DesktopRuntimeInfo | null> {
  if (!isDesktopApp()) return null;
  try {
    return await invokeDesktop<DesktopRuntimeInfo>('get_runtime_info');
  } catch {
    return null;
  }
}

export async function desktopTakePendingLaunchFiles(): Promise<PickedDesktopMarkdownFile[]> {
  if (!isDesktopApp()) return [];
  try {
    return await invokeDesktop<PickedDesktopMarkdownFile[]>('take_pending_launch_files');
  } catch {
    return [];
  }
}

export async function desktopOpenLocalFileByPath(
  path: string,
): Promise<PickedDesktopMarkdownFile> {
  return invokeDesktop<PickedDesktopMarkdownFile>('open_local_file_by_path', { path });
}

export async function desktopPickLocalMarkdownFile(): Promise<PickedDesktopMarkdownFile | null> {
  if (!isDesktopApp()) return null;
  return invokeDesktop<PickedDesktopMarkdownFile | null>('pick_local_markdown_file');
}

export async function desktopPickAndAddFolder(): Promise<WatchedFolder | null> {
  if (!isDesktopApp()) return null;
  return invokeDesktop<WatchedFolder | null>('pick_and_add_folder');
}

export async function desktopAddWatchedFolder(path: string): Promise<WatchedFolder> {
  return invokeDesktop<WatchedFolder>('add_watched_folder', { path });
}

export async function desktopRemoveWatchedFolder(path: string): Promise<WatchedFolder[]> {
  return invokeDesktop<WatchedFolder[]>('remove_watched_folder', { path });
}

export async function desktopScanWatchedFolders(): Promise<DesktopScanResult> {
  return invokeDesktop<DesktopScanResult>('scan_watched_folders');
}

export async function desktopSearchWatchedFolders(
  query: string,
  maxResults = 150,
): Promise<ContentSearchMatch[]> {
  if (!isDesktopApp()) return [];
  return invokeDesktop<ContentSearchMatch[]>('search_watched_folders', { query, maxResults });
}

export async function desktopScanFolderContents(
  rootPath: string,
): Promise<Record<string, string>> {
  return invokeDesktop<Record<string, string>>('scan_folder_contents', { rootPath });
}

export async function desktopReadLocalFile(path: string): Promise<string> {
  return invokeDesktop<string>('read_local_file', { path });
}

export async function desktopWriteLocalFile(path: string, content: string): Promise<void> {
  await invokeDesktop<void>('write_local_file', { path, content });
}

export async function subscribeDesktopFolderChanges(
  onChange: (changedPaths: string[]) => void,
): Promise<(() => void) | null> {
  if (!isDesktopApp() || !window.__TAURI__?.event?.listen) return null;
  try {
    return await window.__TAURI__.event.listen<unknown>(
      'md-perfect://folders-changed',
      (event) => {
        const paths = Array.isArray(event.payload)
          ? event.payload.filter((item): item is string => typeof item === 'string')
          : [];
        onChange(paths);
      },
    );
  } catch {
    return null;
  }
}

export async function subscribeDesktopFileDrop(
  onDropPaths: (paths: string[]) => void,
): Promise<(() => void) | null> {
  if (!isDesktopApp() || !window.__TAURI__?.event?.listen) return null;
  try {
    return await window.__TAURI__.event.listen<unknown>('tauri://drag-drop', (event) => {
      const payload = event.payload as { paths?: unknown } | unknown[] | null;
      const rawPaths = Array.isArray(payload)
        ? payload
        : payload && typeof payload === 'object' && Array.isArray(payload.paths)
          ? payload.paths
          : [];
      const paths = rawPaths.filter((item): item is string => typeof item === 'string');
      if (paths.length > 0) {
        onDropPaths(paths);
      }
    });
  } catch {
    return null;
  }
}

export async function subscribeDesktopOpenFiles(
  onOpenFiles: (files: PickedDesktopMarkdownFile[]) => void,
): Promise<(() => void) | null> {
  if (!isDesktopApp() || !window.__TAURI__?.event?.listen) return null;
  try {
    return await window.__TAURI__.event.listen<unknown>('md-perfect://open-files', (event) => {
      const payload = event.payload;
      if (!Array.isArray(payload)) return;
      const files = payload.filter(
        (item): item is PickedDesktopMarkdownFile =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as PickedDesktopMarkdownFile).path === 'string' &&
          typeof (item as PickedDesktopMarkdownFile).filename === 'string' &&
          typeof (item as PickedDesktopMarkdownFile).content === 'string',
      );
      if (files.length > 0) {
        onOpenFiles(files);
      }
    });
  } catch {
    return null;
  }
}
