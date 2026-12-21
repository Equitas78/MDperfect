export interface LocalFileWritable {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

export interface LocalFileHandle {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<LocalFileWritable>;
}

export type DiskSyncStatus = 'unlinked' | 'saved' | 'saving' | 'error';

interface FilePickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<LocalFileHandle[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<LocalFileHandle>;
}

const MARKDOWN_PICKER_TYPES = [
  {
    description: 'Markdown files',
    accept: { 'text/markdown': ['.md', '.markdown', '.txt'] },
  },
];

export function supportsNativeFileSystem(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as FilePickerWindow;
  return typeof w.showOpenFilePicker === 'function' && typeof w.showSaveFilePicker === 'function';
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/**
 * Opens a real local Markdown file via the File System Access API when supported
 * and allowed. Returns `'unsupported'` in sandboxed iframes or browsers without
 * File System Access so callers can seamlessly fall back to `<input type="file">`.
 */
export async function pickLocalMarkdownFile(): Promise<
  { filename: string; content: string; handle: LocalFileHandle } | 'cancelled' | 'unsupported'
> {
  if (!supportsNativeFileSystem()) return 'unsupported';
  const w = window as FilePickerWindow;

  try {
    const [handle] = await w.showOpenFilePicker!({
      multiple: false,
      types: MARKDOWN_PICKER_TYPES,
    });
    if (!handle) return 'cancelled';
    const file = await handle.getFile();
    const content = await file.text();
    return { filename: file.name, content, handle };
  } catch (err) {
    if (isAbortError(err)) return 'cancelled';
    return 'unsupported';
  }
}

/**
 * Prompts the user to save/link a document to a real local `.md` file on disk
 * so subsequent edits auto-save automatically.
 */
export async function saveAsLocalMarkdownFile(
  suggestedName: string,
  content: string,
): Promise<{ filename: string; handle: LocalFileHandle } | 'cancelled' | 'unsupported'> {
  if (!supportsNativeFileSystem()) return 'unsupported';
  const w = window as FilePickerWindow;

  try {
    const handle = await w.showSaveFilePicker!({
      suggestedName,
      types: MARKDOWN_PICKER_TYPES,
    });
    const ok = await writeToLocalFileHandle(handle, content);
    if (!ok) return 'unsupported';
    return { filename: handle.name || suggestedName, handle };
  } catch (err) {
    if (isAbortError(err)) return 'cancelled';
    return 'unsupported';
  }
}

/** Writes updated Markdown text directly to a linked local FileSystemFileHandle. */
export async function writeToLocalFileHandle(
  handle: LocalFileHandle,
  content: string,
): Promise<boolean> {
  try {
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}
