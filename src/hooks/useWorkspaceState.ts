import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  initMarkdownEngine,
  parseDocument,
  toggleDocumentTask,
} from '../engine/engineBridge';
import { exportStandaloneHtml } from '../engine/htmlExport';
import type { MarkdownDocument, OutlineItem, ViewMode } from '../engine/types';
import { SEED_DOCUMENTS } from '../data/seedDocuments';
import { downloadTextFile } from '../utils/browserDownload';
import {
  desktopPickLocalMarkdownFile,
  desktopReadLocalFile,
  desktopWriteLocalFile,
  isDesktopApp,
  type ScannedMarkdownEntry,
} from '../utils/desktopBridge';
import {
  applyExternalContentUpdate,
  doesChangedPathMatchDocument,
  normalizePathKey,
  upsertDocument,
} from '../utils/documentSync';
import {
  pickLocalMarkdownFile,
  saveAsLocalMarkdownFile,
  writeToLocalFileHandle,
  type DiskSyncStatus,
  type LocalFileHandle,
} from '../utils/localFileBridge';
import {
  NARROW_BREAKPOINT_PX,
  STORAGE_KEYS,
  loadStoredActiveDocId,
  loadStoredDocuments,
  loadStoredPreferences,
  persistStorageItem,
  type WorkspacePreferences,
} from '../utils/storageBarricade';
import {
  createDocumentId,
  deriveTitleFromFilename,
  normalizeMarkdownFilename,
} from '../utils/textUtils';

const EDITOR_LINE_HEIGHT_PX = 24;
const JUMP_SCROLL_CONTEXT_LINES = 2;
const AUTO_SAVE_DEBOUNCE_MS = 650;
const EXTERNAL_POLL_INTERVAL_MS = 2000;
const SELF_WRITE_GUARD_MS = 1500;

interface UseWorkspaceStateOptions {
  editorRef: React.RefObject<HTMLTextAreaElement | null>;
  previewRef: React.RefObject<HTMLDivElement | null>;
}

function isNativeDiskSourcePath(sourcePath: string | undefined): sourcePath is string {
  return Boolean(sourcePath && !sourcePath.startsWith('browser://'));
}

/**
 * Central workspace state controller: manages documents, active selection,
 * persisted UI preferences, local disk file handles & auto-save, live external
 * file reload when edited outside MD Perfect, AST parsing, and export actions.
 */
export function useWorkspaceState({ editorRef, previewRef }: UseWorkspaceStateOptions) {
  const [documents, setDocuments] = useState<MarkdownDocument[]>(() =>
    loadStoredDocuments(SEED_DOCUMENTS),
  );
  const [activeDocId, setActiveDocId] = useState<string>(() =>
    loadStoredActiveDocId(SEED_DOCUMENTS[0].id),
  );
  const [prefs, setPrefs] = useState<WorkspacePreferences>(loadStoredPreferences);
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < NARROW_BREAKPOINT_PX : false,
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [diskStatusByDoc, setDiskStatusByDoc] = useState<Record<string, DiskSyncStatus>>(() => {
    if (!isDesktopApp()) return {};
    const initial: Record<string, DiskSyncStatus> = {};
    for (const doc of loadStoredDocuments(SEED_DOCUMENTS)) {
      if (isNativeDiskSourcePath(doc.sourcePath)) {
        initial[doc.id] = 'saved';
      }
    }
    return initial;
  });
  const [, setEngineVersion] = useState(0);

  const fileHandlesRef = useRef<Map<string, LocalFileHandle>>(new Map());
  const handleLastModifiedRef = useRef<Map<string, number>>(new Map());
  const desktopPathsRef = useRef<Map<string, string>>(new Map());
  const scannedPathByDocRef = useRef<Map<string, string>>(new Map());
  const pendingAutoSaveDocIdsRef = useRef<Set<string>>(new Set());
  const recentSelfWriteRef = useRef<Map<string, { content: string; at: number }>>(new Map());
  const autoSaveTimerRef = useRef<number | null>(null);
  const documentsRef = useRef<MarkdownDocument[]>(documents);
  const activeDocIdRef = useRef<string>(activeDocId);

  documentsRef.current = documents;
  activeDocIdRef.current = activeDocId;

  // Hydrate path maps from persisted documents on initial load
  useEffect(() => {
    const desktop = isDesktopApp();
    for (const doc of documentsRef.current) {
      if (!doc.sourcePath) continue;
      scannedPathByDocRef.current.set(doc.id, doc.sourcePath);
      if (desktop && isNativeDiskSourcePath(doc.sourcePath)) {
        desktopPathsRef.current.set(doc.id, doc.sourcePath);
      }
    }
  }, []);

  useEffect(() => {
    void initMarkdownEngine().then((kind) => {
      if (kind === 'rust-wasm') {
        setEngineVersion((version) => version + 1);
      }
    });
  }, []);

  useEffect(() => {
    const handleResize = () => setIsNarrow(window.innerWidth < NARROW_BREAKPOINT_PX);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.theme === 'dark');
  }, [prefs.theme]);

  useEffect(() => {
    persistStorageItem(STORAGE_KEYS.docs, JSON.stringify(documents));
  }, [documents]);

  useEffect(() => {
    persistStorageItem(STORAGE_KEYS.activeId, activeDocId);
  }, [activeDocId]);

  useEffect(() => {
    persistStorageItem(STORAGE_KEYS.prefs, JSON.stringify(prefs));
  }, [prefs]);

  const activeDoc = useMemo(
    () => documents.find((doc) => doc.id === activeDocId) ?? documents[0],
    [documents, activeDocId],
  );

  const activeDiskStatus: DiskSyncStatus = activeDoc
    ? (diskStatusByDoc[activeDoc.id] ?? 'unlinked')
    : 'unlinked';

  const linkedDocIds = useMemo(() => {
    const set = new Set<string>();
    for (const [id, status] of Object.entries(diskStatusByDoc)) {
      if (status !== 'unlinked') set.add(id);
    }
    return set;
  }, [diskStatusByDoc]);

  const effectiveViewMode: ViewMode =
    isNarrow && prefs.viewMode === 'split' ? 'read' : prefs.viewMode;

  const ast = useMemo(() => parseDocument(activeDoc?.content ?? ''), [activeDoc?.content]);

  const updatePref = useCallback(
    <K extends keyof WorkspacePreferences>(key: K, value: WorkspacePreferences[K]) => {
      setPrefs((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const refreshSingleDocFromDisk = useCallback(
    async (doc: MarkdownDocument, forceHandleRead: boolean): Promise<boolean> => {
      if (pendingAutoSaveDocIdsRef.current.has(doc.id)) {
        return false;
      }

      const desktop = isDesktopApp();
      const desktopPath =
        desktopPathsRef.current.get(doc.id) ??
        (desktop && isNativeDiskSourcePath(doc.sourcePath) ? doc.sourcePath : undefined);

      let diskContent: string | null = null;

      if (desktop && desktopPath) {
        try {
          diskContent = await desktopReadLocalFile(desktopPath);
        } catch {
          return false;
        }
      } else {
        const handle = fileHandlesRef.current.get(doc.id);
        if (!handle) return false;
        try {
          const file = await handle.getFile();
          const prevModified = handleLastModifiedRef.current.get(doc.id);
          if (!forceHandleRead && prevModified !== undefined && file.lastModified === prevModified) {
            return false;
          }
          handleLastModifiedRef.current.set(doc.id, file.lastModified);
          diskContent = await file.text();
        } catch {
          return false;
        }
      }

      if (diskContent === null) return false;

      // Ignore watcher echo from our own very recent write
      const selfWrite = recentSelfWriteRef.current.get(doc.id);
      if (
        selfWrite &&
        Date.now() - selfWrite.at < SELF_WRITE_GUARD_MS &&
        selfWrite.content === diskContent
      ) {
        return false;
      }

      let didUpdate = false;
      setDocuments((prev) => {
        const result = applyExternalContentUpdate(
          prev,
          doc.id,
          diskContent!,
          pendingAutoSaveDocIdsRef.current.has(doc.id),
        );
        didUpdate = result.updated;
        return result.updated ? result.docs : prev;
      });

      if (didUpdate) {
        setDiskStatusByDoc((prev) =>
          prev[doc.id] === 'saved' ? prev : { ...prev, [doc.id]: 'saved' },
        );
      }

      return didUpdate;
    },
    [],
  );

  /**
   * Checks open disk-backed documents (native Windows paths or browser File System
   * Access handles) and updates their contents in place when modified externally
   * (e.g. by Cursor or another IDE agent).
   */
  const syncOpenDocumentsFromDisk = useCallback(
    async (changedPaths?: string[], targetDocId?: string) => {
      const snapshot = documentsRef.current;
      const desktop = isDesktopApp();
      const candidates = targetDocId
        ? snapshot.filter((doc) => doc.id === targetDocId)
        : snapshot;

      const forceHandleRead = Boolean(targetDocId || !changedPaths);

      await Promise.all(
        candidates.map(async (doc) => {
          const desktopPath =
            desktopPathsRef.current.get(doc.id) ??
            (desktop && isNativeDiskSourcePath(doc.sourcePath) ? doc.sourcePath : undefined);

          if (desktop && desktopPath) {
            if (!doesChangedPathMatchDocument(desktopPath, changedPaths)) {
              return;
            }
            await refreshSingleDocFromDisk(doc, true);
            return;
          }

          if (fileHandlesRef.current.has(doc.id)) {
            await refreshSingleDocFromDisk(doc, forceHandleRead);
          }
        }),
      );
    },
    [refreshSingleDocFromDisk],
  );

  /**
   * When a user re-scans a folder in browser mode (`<input webkitdirectory>`),
   * refreshes any already-open documents whose virtual `sourcePath` appears in the rescan.
   */
  const syncBrowserScannedContents = useCallback((fileContents: Record<string, string>) => {
    const normalizedMap = new Map<string, string>();
    for (const [path, text] of Object.entries(fileContents)) {
      normalizedMap.set(normalizePathKey(path), text);
    }
    if (normalizedMap.size === 0) return;

    setDocuments((prev) => {
      let next = prev;
      for (const doc of prev) {
        const path = doc.sourcePath ?? scannedPathByDocRef.current.get(doc.id);
        if (!path) continue;
        const fresh = normalizedMap.get(normalizePathKey(path));
        if (fresh === undefined) continue;
        const res = applyExternalContentUpdate(
          next,
          doc.id,
          fresh,
          pendingAutoSaveDocIdsRef.current.has(doc.id),
        );
        if (res.updated) next = res.docs;
      }
      return next;
    });
  }, []);

  // Sync on startup (catches edits made while MD-Perfect.exe was closed),
  // on window focus / tab visibility return, and via gentle polling while visible.
  useEffect(() => {
    if (isDesktopApp()) {
      void syncOpenDocumentsFromDisk();
    }

    const handleWindowFocus = () => {
      void syncOpenDocumentsFromDisk();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncOpenDocumentsFromDisk();
      }
    };

    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const pollId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const currentActiveId = activeDocIdRef.current;
      const active = documentsRef.current.find((d) => d.id === currentActiveId);
      if (!active) return;

      const hasNativePath =
        isDesktopApp() &&
        Boolean(desktopPathsRef.current.get(active.id) ?? (isNativeDiskSourcePath(active.sourcePath) ? active.sourcePath : undefined));
      const hasHandle = fileHandlesRef.current.has(active.id);
      if (hasNativePath || hasHandle) {
        void refreshSingleDocFromDisk(active, false);
      }
    }, EXTERNAL_POLL_INTERVAL_MS);

    return () => {
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(pollId);
    };
  }, [syncOpenDocumentsFromDisk, refreshSingleDocFromDisk]);

  const scheduleAutoSave = useCallback((docId: string, nextContent: string) => {
    const desktopPath = desktopPathsRef.current.get(docId);
    const handle = fileHandlesRef.current.get(docId);
    if (!desktopPath && !handle) return;

    pendingAutoSaveDocIdsRef.current.add(docId);
    setDiskStatusByDoc((prev) => ({ ...prev, [docId]: 'saving' }));
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      if (desktopPath) {
        recentSelfWriteRef.current.set(docId, { content: nextContent, at: Date.now() });
        void desktopWriteLocalFile(desktopPath, nextContent)
          .then(() => {
            recentSelfWriteRef.current.set(docId, { content: nextContent, at: Date.now() });
            setDiskStatusByDoc((prev) => ({ ...prev, [docId]: 'saved' }));
          })
          .catch(() => {
            setDiskStatusByDoc((prev) => ({ ...prev, [docId]: 'error' }));
          })
          .finally(() => {
            pendingAutoSaveDocIdsRef.current.delete(docId);
          });
        return;
      }
      if (handle) {
        recentSelfWriteRef.current.set(docId, { content: nextContent, at: Date.now() });
        void writeToLocalFileHandle(handle, nextContent)
          .then(async (ok) => {
            if (ok) {
              try {
                const file = await handle.getFile();
                handleLastModifiedRef.current.set(docId, file.lastModified);
              } catch {
                // Ignore metadata refresh failure
              }
            }
            setDiskStatusByDoc((prev) => ({ ...prev, [docId]: ok ? 'saved' : 'error' }));
          })
          .finally(() => {
            pendingAutoSaveDocIdsRef.current.delete(docId);
          });
      }
    }, AUTO_SAVE_DEBOUNCE_MS);
  }, []);

  const handleUpdateContent = useCallback(
    (nextContent: string) => {
      if (!activeDoc) return;
      const targetId = activeDoc.id;
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === targetId ? { ...doc, content: nextContent, updatedAt: Date.now() } : doc,
        ),
      );
      scheduleAutoSave(targetId, nextContent);
    },
    [activeDoc, scheduleAutoSave],
  );

  const handleToggleTask = useCallback(
    (line: number) => {
      if (!activeDoc) return;
      handleUpdateContent(toggleDocumentTask(activeDoc.content, line));
    },
    [activeDoc, handleUpdateContent],
  );

  const handleSelectDoc = useCallback(
    (id: string) => {
      setActiveDocId(id);
      void syncOpenDocumentsFromDisk(undefined, id);
    },
    [syncOpenDocumentsFromDisk],
  );

  const handleCreateDoc = useCallback(() => {
    const nextNumber = documents.length + 1;
    const id = createDocumentId('doc');
    const newDoc: MarkdownDocument = {
      id,
      title: `Untitled Document ${nextNumber}`,
      filename: `untitled-${nextNumber}.md`,
      content: `# Untitled Document ${nextNumber}\n\n`,
      updatedAt: Date.now(),
    };
    setDocuments((prev) => [newDoc, ...prev]);
    setActiveDocId(id);
    if (isNarrow) {
      updatePref('viewMode', 'write');
      setMobileDrawerOpen(false);
    }
  }, [documents.length, isNarrow, updatePref]);

  const handleRenameDoc = useCallback((id: string, title: string, filename: string) => {
    const safeFilename = normalizeMarkdownFilename(filename);
    setDocuments((prev) =>
      prev.map((doc) =>
        doc.id === id ? { ...doc, title, filename: safeFilename, updatedAt: Date.now() } : doc,
      ),
    );
  }, []);

  const handleDeleteDoc = useCallback(
    (id: string) => {
      if (documents.length <= 1) return;
      const remaining = documents.filter((doc) => doc.id !== id);
      if (remaining.length === 0) return;
      fileHandlesRef.current.delete(id);
      handleLastModifiedRef.current.delete(id);
      desktopPathsRef.current.delete(id);
      scannedPathByDocRef.current.delete(id);
      pendingAutoSaveDocIdsRef.current.delete(id);
      recentSelfWriteRef.current.delete(id);
      setDiskStatusByDoc((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setDocuments(remaining);
      if (activeDocId === id) {
        setActiveDocId(remaining[0].id);
      }
    },
    [documents, activeDocId],
  );

  const handleImportFile = useCallback(
    (filename: string, content: string, handle?: LocalFileHandle, sourcePath?: string) => {
      const result = upsertDocument(documentsRef.current, {
        filename,
        content,
        sourcePath,
        idPrefix: 'doc-import',
        activeDocId: activeDocIdRef.current,
      });

      const targetId = result.docId;
      if (sourcePath) {
        scannedPathByDocRef.current.set(targetId, sourcePath);
        if (isDesktopApp() && isNativeDiskSourcePath(sourcePath)) {
          desktopPathsRef.current.set(targetId, sourcePath);
          setDiskStatusByDoc((prev) => ({ ...prev, [targetId]: 'saved' }));
        }
      }
      if (handle) {
        fileHandlesRef.current.set(targetId, handle);
        void handle
          .getFile()
          .then((f) => handleLastModifiedRef.current.set(targetId, f.lastModified))
          .catch(() => {});
        setDiskStatusByDoc((prev) => ({ ...prev, [targetId]: 'saved' }));
      }

      documentsRef.current = result.docs;
      setDocuments(result.docs);
      setActiveDocId(targetId);
    },
    [],
  );

  const handleOpenLocalFile = useCallback(async (): Promise<'opened' | 'cancelled' | 'fallback'> => {
    if (isDesktopApp()) {
      try {
        const pickedDesktop = await desktopPickLocalMarkdownFile();
        if (!pickedDesktop) return 'cancelled';
        handleImportFile(
          pickedDesktop.filename,
          pickedDesktop.content,
          undefined,
          pickedDesktop.path,
        );
        return 'opened';
      } catch {
        // Fall through to browser file picker if native command is unavailable
      }
    }

    const picked = await pickLocalMarkdownFile();
    if (picked === 'cancelled') return 'cancelled';
    if (picked === 'unsupported') return 'fallback';
    handleImportFile(picked.filename, picked.content, picked.handle);
    return 'opened';
  }, [handleImportFile]);

  const handleExportMarkdown = useCallback(() => {
    if (!activeDoc) return;
    downloadTextFile(activeDoc.filename, activeDoc.content, 'text/markdown;charset=utf-8');
  }, [activeDoc]);

  const handleOpenScannedFile = useCallback(
    (entry: ScannedMarkdownEntry, content: string, isNativeDiskPath: boolean) => {
      const result = upsertDocument(documentsRef.current, {
        filename: entry.filename,
        content,
        sourcePath: entry.path,
        idPrefix: 'doc-scan',
        activeDocId: activeDocIdRef.current,
      });

      const targetId = result.docId;
      scannedPathByDocRef.current.set(targetId, entry.path);
      if (isNativeDiskPath) {
        desktopPathsRef.current.set(targetId, entry.path);
        setDiskStatusByDoc((prev) => ({ ...prev, [targetId]: 'saved' }));
      }
      documentsRef.current = result.docs;
      setDocuments(result.docs);
      setActiveDocId(targetId);
    },
    [],
  );

  const handleSaveToDisk = useCallback(async () => {
    if (!activeDoc) return;
    const desktopPath =
      desktopPathsRef.current.get(activeDoc.id) ??
      (isDesktopApp() && isNativeDiskSourcePath(activeDoc.sourcePath)
        ? activeDoc.sourcePath
        : undefined);

    if (desktopPath) {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      pendingAutoSaveDocIdsRef.current.add(activeDoc.id);
      recentSelfWriteRef.current.set(activeDoc.id, {
        content: activeDoc.content,
        at: Date.now(),
      });
      setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'saving' }));
      try {
        await desktopWriteLocalFile(desktopPath, activeDoc.content);
        recentSelfWriteRef.current.set(activeDoc.id, {
          content: activeDoc.content,
          at: Date.now(),
        });
        setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'saved' }));
      } catch {
        setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'error' }));
      } finally {
        pendingAutoSaveDocIdsRef.current.delete(activeDoc.id);
      }
      return;
    }

    const existingHandle = fileHandlesRef.current.get(activeDoc.id);

    if (existingHandle) {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      pendingAutoSaveDocIdsRef.current.add(activeDoc.id);
      recentSelfWriteRef.current.set(activeDoc.id, {
        content: activeDoc.content,
        at: Date.now(),
      });
      setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'saving' }));
      try {
        const ok = await writeToLocalFileHandle(existingHandle, activeDoc.content);
        if (ok) {
          try {
            const file = await existingHandle.getFile();
            handleLastModifiedRef.current.set(activeDoc.id, file.lastModified);
          } catch {
            // Ignore metadata failure
          }
        }
        setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: ok ? 'saved' : 'error' }));
      } finally {
        pendingAutoSaveDocIdsRef.current.delete(activeDoc.id);
      }
      return;
    }

    const saved = await saveAsLocalMarkdownFile(activeDoc.filename, activeDoc.content);
    if (saved === 'cancelled') return;
    if (saved === 'unsupported') {
      handleExportMarkdown();
      return;
    }

    fileHandlesRef.current.set(activeDoc.id, saved.handle);
    void saved.handle
      .getFile()
      .then((f) => handleLastModifiedRef.current.set(activeDoc.id, f.lastModified))
      .catch(() => {});
    setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'saved' }));
    setDocuments((prev) =>
      prev.map((doc) =>
        doc.id === activeDoc.id
          ? {
              ...doc,
              filename: normalizeMarkdownFilename(saved.filename),
              title: deriveTitleFromFilename(saved.filename),
              updatedAt: Date.now(),
            }
          : doc,
      ),
    );
  }, [activeDoc, handleExportMarkdown]);

  const handleResetSamples = useCallback(() => {
    fileHandlesRef.current.clear();
    handleLastModifiedRef.current.clear();
    desktopPathsRef.current.clear();
    scannedPathByDocRef.current.clear();
    pendingAutoSaveDocIdsRef.current.clear();
    recentSelfWriteRef.current.clear();
    setDiskStatusByDoc({});
    setDocuments(SEED_DOCUMENTS);
    setActiveDocId(SEED_DOCUMENTS[0].id);
  }, []);

  const handleJumpToHeading = useCallback(
    (item: OutlineItem) => {
      const previewRoot = previewRef.current;
      if (previewRoot) {
        const target = previewRoot.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      const textarea = editorRef.current;
      if (textarea) {
        textarea.scrollTop = Math.max(
          0,
          (item.line - JUMP_SCROLL_CONTEXT_LINES) * EDITOR_LINE_HEIGHT_PX,
        );
      }
    },
    [editorRef, previewRef],
  );

  const handleExportHtml = useCallback(() => {
    if (!activeDoc) return;
    const html = exportStandaloneHtml(activeDoc.title, ast);
    const htmlFilename = `${activeDoc.filename.replace(/\.(md|markdown)$/i, '')}.html`;
    downloadTextFile(htmlFilename, html, 'text/html;charset=utf-8');
  }, [activeDoc, ast]);

  const handleToggleSidebar = useCallback(() => {
    if (isNarrow) {
      setMobileDrawerOpen((open) => !open);
    } else {
      updatePref('sidebarOpen', !prefs.sidebarOpen);
    }
  }, [isNarrow, prefs.sidebarOpen, updatePref]);

  const activeScannedPath = activeDoc
    ? (activeDoc.sourcePath ?? scannedPathByDocRef.current.get(activeDoc.id) ?? null)
    : null;

  return {
    documents,
    activeDoc,
    activeDocId,
    activeScannedPath,
    setActiveDocId: handleSelectDoc,
    prefs,
    updatePref,
    isNarrow,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    effectiveViewMode,
    ast,
    activeDiskStatus,
    linkedDocIds,
    syncOpenDocumentsFromDisk,
    syncBrowserScannedContents,
    handleUpdateContent,
    handleToggleTask,
    handleCreateDoc,
    handleRenameDoc,
    handleDeleteDoc,
    handleImportFile,
    handleOpenLocalFile,
    handleOpenScannedFile,
    handleSaveToDisk,
    handleResetSamples,
    handleJumpToHeading,
    handleExportMarkdown,
    handleExportHtml,
    handleToggleSidebar,
  };
}
