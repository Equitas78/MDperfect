import { loadWorkspaceAuto, type AutoHarnessLoadResult } from '../../harness/src/browser';

interface FileSystemEntryLike {
  kind: 'file' | 'directory';
  name: string;
}

interface FileSystemFileEntryLike extends FileSystemEntryLike {
  kind: 'file';
  getFile(): Promise<File>;
}

interface FileSystemDirectoryHandleLike extends FileSystemEntryLike {
  kind: 'directory';
  values(): AsyncIterable<FileSystemFileEntryLike | FileSystemDirectoryHandleLike>;
  getDirectoryHandle(name: string): Promise<FileSystemDirectoryHandleLike>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      mode?: 'read' | 'readwrite';
    }) => Promise<FileSystemDirectoryHandleLike>;
  }
}

export interface LoadedHarnessSource {
  sourceKind: 'repo' | 'local';
  sourceLabel: string;
  loaded: AutoHarnessLoadResult;
}

const HARNESS_TEXT_EXT = /\.(yaml|yml|md|mdc|json|txt)$/i;
const MAX_HARNESS_FILE_BYTES = 1024 * 1024;
const SKIP_DIR_NAMES = new Set(['node_modules', '.git', 'dist', 'build', '.next', '__pycache__']);

/**
 * Loads the repository's real built-in `.harness/` files at dev/build time via Vite glob import.
 * Zero duplicate mock data: edits to `.harness/` immediately reflect here.
 */
const BUILTIN_REPO_HARNESS_FILES = import.meta.glob<string>('/.harness/**/*.{yaml,yml,md}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export function loadBuiltInRepoHarness(): LoadedHarnessSource {
  const loaded = loadWorkspaceAuto(BUILTIN_REPO_HARNESS_FILES, 'md-perfect (repo)');
  return {
    sourceKind: 'repo',
    sourceLabel: 'Repo .harness/',
    loaded,
  };
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function supportsNativeDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  // Cross-origin iframes reject showDirectoryPicker with SecurityError; fall back synchronously
  // to <input webkitdirectory> so the browser preserves user-gesture activation.
  if (isRunningInIframe()) return false;
  return typeof window.showDirectoryPicker === 'function';
}

async function readDirectoryRecursive(
  dirHandle: FileSystemDirectoryHandleLike,
  prefix: string,
  out: Record<string, string>,
): Promise<void> {
  const pendingFiles: Array<{ rel: string; entry: FileSystemFileEntryLike }> = [];
  const subdirs: Array<{ rel: string; entry: FileSystemDirectoryHandleLike }> = [];

  for await (const entry of dirHandle.values()) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') {
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      subdirs.push({ rel, entry });
    } else if (HARNESS_TEXT_EXT.test(entry.name)) {
      pendingFiles.push({ rel, entry });
    }
  }

  // Read files in bounded concurrent batches so 180+ file skill directories load rapidly
  const BATCH_SIZE = 24;
  for (let i = 0; i < pendingFiles.length; i += BATCH_SIZE) {
    const batch = pendingFiles.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async ({ rel, entry }) => {
        try {
          const file = await entry.getFile();
          if (file.size <= MAX_HARNESS_FILE_BYTES) {
            out[rel] = await file.text();
          }
        } catch {
          // Skip unreadable individual files rather than aborting entire folder
        }
      }),
    );
  }

  for (const { rel, entry } of subdirs) {
    await readDirectoryRecursive(entry, rel, out);
  }
}

export type PickDirectoryResult =
  | { status: 'ok'; source: LoadedHarnessSource }
  | { status: 'cancelled' }
  | { status: 'unsupported' }
  | { status: 'error'; message: string };

/**
 * Opens a real local `.harness/` or `.cursor/` / `skills-cursor/` folder via
 * the browser File System Access API. Handles AbortError and iframe SecurityError cleanly.
 */
export async function pickLocalHarnessDirectory(): Promise<PickDirectoryResult> {
  if (!supportsNativeDirectoryPicker() || !window.showDirectoryPicker) {
    return { status: 'unsupported' };
  }

  try {
    const picked = await window.showDirectoryPicker({ mode: 'read' });
    let targetDir = picked;
    let label = picked.name;

    if (picked.name !== '.harness') {
      try {
        targetDir = await picked.getDirectoryHandle('.harness');
        label = `${picked.name}/.harness`;
      } catch {
        // User picked a `.cursor`, `skills-cursor`, or custom harness folder directly
      }
    }

    const fileMap: Record<string, string> = {};
    await readDirectoryRecursive(targetDir, '', fileMap);

    if (Object.keys(fileMap).length === 0) {
      return {
        status: 'error',
        message: 'No .md, .mdc, .yaml, or .json files found in the selected folder.',
      };
    }

    const loaded = loadWorkspaceAuto(fileMap, label);
    return {
      status: 'ok',
      source: {
        sourceKind: 'local',
        sourceLabel: label,
        loaded,
      },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'cancelled' };
    }
    if (err instanceof DOMException && err.name === 'SecurityError') {
      return { status: 'unsupported' };
    }
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to read selected folder.',
    };
  }
}

/**
 * Fallback loader for `<input type="file" webkitdirectory>` when running inside an iframe
 * or browsers without showDirectoryPicker. Handles large 180+ file `.cursor/skills` folders fast.
 */
export async function loadHarnessFromFileList(
  files: FileList | File[],
): Promise<LoadedHarnessSource | null> {
  const fileArray = Array.from(files);
  if (fileArray.length === 0) return null;

  let rootLabel = 'Local folder';
  const eligible: Array<{ normalized: string; file: File }> = [];

  for (const file of fileArray) {
    const rel = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
    const segments = rel.split('/');
    if (rootLabel === 'Local folder' && segments[0]) {
      rootLabel = segments[0];
    }

    // Skip build/VCS artifacts if user picked a parent folder
    if (segments.some((seg) => SKIP_DIR_NAMES.has(seg))) {
      continue;
    }

    const harnessMarker = '/.harness/';
    const markerIdx = rel.indexOf(harnessMarker);
    let normalized = '';
    if (markerIdx !== -1) {
      normalized = rel.slice(markerIdx + harnessMarker.length);
    } else if (rel.startsWith('.harness/')) {
      normalized = rel.slice('.harness/'.length);
    } else {
      // Strip the top selected folder wrapper while preserving nested skill directories
      normalized = segments.length > 1 ? segments.slice(1).join('/') : rel;
    }

    if (!HARNESS_TEXT_EXT.test(normalized) || file.size > MAX_HARNESS_FILE_BYTES) {
      continue;
    }
    eligible.push({ normalized, file });
  }

  if (eligible.length === 0) return null;

  const fileMap: Record<string, string> = {};
  const BATCH_SIZE = 32;
  for (let i = 0; i < eligible.length; i += BATCH_SIZE) {
    const batch = eligible.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async ({ normalized, file }) => {
        try {
          fileMap[normalized] = await file.text();
        } catch {
          // Skip individual unreadable files
        }
      }),
    );
  }

  if (Object.keys(fileMap).length === 0) return null;

  const loaded = loadWorkspaceAuto(fileMap, rootLabel);
  return {
    sourceKind: 'local',
    sourceLabel: rootLabel,
    loaded,
  };
}
