import { useCallback, useEffect, useRef, useState } from 'react';
import type { MarkdownDocument } from '../engine/types';
import {
  desktopPickAndAddFolder,
  desktopReadLocalFile,
  desktopRemoveWatchedFolder,
  desktopScanFolderContents,
  desktopScanWatchedFolders,
  desktopSearchWatchedFolders,
  isDesktopApp,
  subscribeDesktopFolderChanges,
  type ScannedMarkdownEntry,
  type WatchedFolder,
} from '../utils/desktopBridge';
import { normalizePathKey } from '../utils/documentSync';
import { searchTextCorpus, type ContentSearchMatch } from '../utils/folderSearch';
import { scanBrowserFilesIntoFolder } from '../utils/folderTree';

interface UseFolderScannerOptions {
  onDesktopFilesChanged?: (changedPaths: string[]) => void;
  onBrowserFolderRescanned?: (fileContents: Record<string, string>) => void;
}

/**
 * Manages multi-folder recursive `.md`/`.mdc` scanning across both:
 * - Native `MD-Perfect.exe` (persisted Windows folders + real-time Rust file watcher)
 * - Browser preview fallback (`<input webkitdirectory>`)
 */
export function useFolderScanner(options: UseFolderScannerOptions = {}) {
  const [folders, setFolders] = useState<WatchedFolder[]>([]);
  const [entries, setEntries] = useState<ScannedMarkdownEntry[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const browserContentsRef = useRef<Record<string, string>>({});
  const browserHarnessMapsRef = useRef<Record<string, Record<string, string>>>({});
  const callbacksRef = useRef(options);
  callbacksRef.current = options;
  const desktopMode = isDesktopApp();

  const rescanDesktop = useCallback(async () => {
    if (!desktopMode) return;
    setIsScanning(true);
    setScanError(null);
    try {
      const result = await desktopScanWatchedFolders();
      setFolders(result.folders);
      setEntries(result.entries);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to scan watched folders.');
    } finally {
      setIsScanning(false);
    }
  }, [desktopMode]);

  useEffect(() => {
    if (!desktopMode) return;
    void rescanDesktop();

    let unlisten: (() => void) | null = null;
    void subscribeDesktopFolderChanges((changedPaths) => {
      void rescanDesktop();
      callbacksRef.current.onDesktopFilesChanged?.(changedPaths);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, [desktopMode, rescanDesktop]);

  const addDesktopFolder = useCallback(async (): Promise<'added' | 'cancelled' | 'browser'> => {
    if (!desktopMode) return 'browser';
    setScanError(null);
    try {
      const picked = await desktopPickAndAddFolder();
      if (!picked) return 'cancelled';
      await rescanDesktop();
      return 'added';
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to open folder.');
      return 'cancelled';
    }
  }, [desktopMode, rescanDesktop]);

  const addBrowserFolderFiles = useCallback(async (fileArray: File[]) => {
    if (fileArray.length === 0) return;
    setScanError(null);
    setIsScanning(true);
    try {
      const scanned = await scanBrowserFilesIntoFolder(fileArray);
      if (!scanned) {
        setScanError('No .md, .markdown, or .mdc files found in the selected folder.');
        return;
      }

      browserContentsRef.current = {
        ...browserContentsRef.current,
        ...scanned.fileContents,
      };
      browserHarnessMapsRef.current[scanned.folder.path] = scanned.harnessFileMap;

      setFolders((prev) => {
        const filtered = prev.filter((f) => f.path !== scanned.folder.path);
        return [scanned.folder, ...filtered];
      });
      setEntries((prev) => {
        const withoutOld = prev.filter((e) => e.rootPath !== scanned.folder.path);
        return [...scanned.entries, ...withoutOld];
      });
      callbacksRef.current.onBrowserFolderRescanned?.(scanned.fileContents);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to scan selected folder.');
    } finally {
      setIsScanning(false);
    }
  }, []);

  const removeFolder = useCallback(
    async (rootPath: string) => {
      setScanError(null);
      if (desktopMode) {
        try {
          await desktopRemoveWatchedFolder(rootPath);
          await rescanDesktop();
        } catch (err) {
          setScanError(err instanceof Error ? err.message : 'Failed to remove folder.');
        }
        return;
      }

      delete browserHarnessMapsRef.current[rootPath];
      for (const key of Object.keys(browserContentsRef.current)) {
        if (key.startsWith(`${rootPath}/`)) {
          delete browserContentsRef.current[key];
        }
      }
      setFolders((prev) => prev.filter((f) => f.path !== rootPath));
      setEntries((prev) => prev.filter((e) => e.rootPath !== rootPath));
    },
    [desktopMode, rescanDesktop],
  );

  const readEntryContent = useCallback(
    async (entry: ScannedMarkdownEntry): Promise<string | null> => {
      try {
        if (desktopMode && !entry.path.startsWith('browser://')) {
          return await desktopReadLocalFile(entry.path);
        }
        return browserContentsRef.current[entry.path] ?? null;
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Unable to read file.');
        return null;
      }
    },
    [desktopMode],
  );

  const loadFolderFileMapForHarness = useCallback(
    async (folder: WatchedFolder): Promise<Record<string, string> | null> => {
      try {
        if (desktopMode && !folder.path.startsWith('browser://')) {
          return await desktopScanFolderContents(folder.path);
        }
        return browserHarnessMapsRef.current[folder.path] ?? null;
      } catch (err) {
        setScanError(err instanceof Error ? err.message : 'Unable to read folder for Harness.');
        return null;
      }
    },
    [desktopMode],
  );

  const searchContent = useCallback(
    async (query: string, workspaceDocs: MarkdownDocument[]): Promise<ContentSearchMatch[]> => {
      const folderMatches: ContentSearchMatch[] = [];

      if (desktopMode) {
        try {
          const nativeHits = await desktopSearchWatchedFolders(query, 150);
          folderMatches.push(
            ...nativeHits.map((hit) => ({ ...hit, source: 'folder' as const })),
          );
        } catch {
          // Fall back gracefully to open workspace docs
        }
      } else {
        const browserSources = entries
          .filter((entry) => typeof browserContentsRef.current[entry.path] === 'string')
          .map((entry) => ({
            path: entry.path,
            relativePath: entry.relativePath,
            rootName: entry.rootName,
            filename: entry.filename,
            content: browserContentsRef.current[entry.path],
            source: 'folder' as const,
          }));
        folderMatches.push(...searchTextCorpus(browserSources, query, 150));
      }

      // Also search open workspace docs that are not already represented in scanned folders
      const coveredPaths = new Set(entries.map((entry) => normalizePathKey(entry.path)));
      const workspaceSources = workspaceDocs
        .filter((doc) => !doc.sourcePath || !coveredPaths.has(normalizePathKey(doc.sourcePath)))
        .map((doc) => ({
          path: doc.sourcePath ?? `workspace://${doc.id}`,
          relativePath: doc.filename,
          rootName: 'Open docs',
          filename: doc.filename,
          content: doc.content,
          source: 'workspace' as const,
          docId: doc.id,
        }));

      const workspaceMatches = searchTextCorpus(workspaceSources, query, 60);
      return [...folderMatches, ...workspaceMatches].slice(0, 180);
    },
    [desktopMode, entries],
  );

  return {
    desktopMode,
    folders,
    entries,
    isScanning,
    scanError,
    clearScanError: () => setScanError(null),
    rescanDesktop,
    addDesktopFolder,
    addBrowserFolderFiles,
    removeFolder,
    readEntryContent,
    loadFolderFileMapForHarness,
    searchContent,
  };
}
