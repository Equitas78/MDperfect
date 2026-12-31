import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  initMarkdownEngine,
  parseDocument,
  toggleDocumentTask,
} from '../engine/engineBridge';
import { exportStandaloneHtml } from '../engine/htmlExport';
import type { MarkdownDocument, OutlineItem, ViewMode } from '../engine/types';
import type { ExternalDocumentSnapshot } from '../components/diff/ExternalChangeDiff';
import { SEED_DOCUMENTS } from '../data/seedDocuments';
import { downloadTextFile } from '../utils/browserDownload';
import {
  desktopOpenLocalFileByPath,
  desktopPickLocalMarkdownFile,
  desktopReadLocalFile,
  desktopTakePendingLaunchFiles,
  desktopWriteLocalFile,
  isDesktopApp,
  subscribeDesktopFileDrop,
  subscribeDesktopOpenFiles,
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
  loadStoredRecentFiles,
  loadStoredTabState,
  persistStorageItem,
  type WorkspacePreferences,
} from '../utils/storageBarricade';
import {
  closeTab,
  closeUnpinnedTabs,
  normalizeTabState,
  openDocInTabs,
  togglePinTab,
  type TabState,
} from '../utils/tabManager';
import {
  createDocumentId,
  deriveTitleFromFilename,
  normalizeMarkdownFilename,
} from '../utils/textUtils';
import {
  deriveRepoGroupName,
  recordRecentFile,
  type RecentFileEntry,
} from '../utils/workspaceGroups';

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

function isSupportedDropFile(path: string): boolean {
  return /\.(md|markdown|mdc|txt)$/i.test(path.trim());
}

/**
 * Central workspace state controller: manages documents, open/pinned tabs,
 * active selection, persisted UI preferences, local disk handles & auto-save,
 * live external file reload with diff snapshots, CLI/drag-drop opening,
 * deferred AST parsing for large docs, and export actions.
 */
export function useWorkspaceState({ editorRef, previewRef }: UseWorkspaceStateOptions) {
  const [documents, setDocuments] = useState<MarkdownDocument[]>(() =>
    loadStoredDocuments(SEED_DOCUMENTS),
  );
  const [activeDocId, setActiveDocId] = useState<string>(() => {
    const initialDocs = loadStoredDocuments(SEED_DOCUMENTS);
    if (initialDocs.length === 0) return '';
    return loadStoredActiveDocId(initialDocs[0].id);
  });
  const [tabState, setTabState] = useState<TabState>(() => {
    const initialDocs = loadStoredDocuments(SEED_DOCUMENTS);
    if (initialDocs.length === 0) return { openTabIds: [], pinnedDocIds: [] };
    const initialActive = loadStoredActiveDocId(initialDocs[0].id);
    const stored = loadStoredTabState();
    const fallbackOpen = stored.openTabIds.length > 0 ? stored.openTabIds : [initialActive];
    return normalizeTabState(
      initialDocs.map((d) => d.id),
      fallbackOpen,
      stored.pinnedDocIds,
      initialActive,
    );
  });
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
  const [externalDiffByDoc, setExternalDiffByDoc] = useState<
    Record<string, ExternalDocumentSnapshot>
  >({});
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(loadStoredRecentFiles);
  const [, setEngineVersion] = useState(0);

  const fileHandlesRef = useRef<Map<string, LocalFileHandle>>(new Map());
  const handleLastModifiedRef = useRef<Map<string, number>>(new Map());
  const desktopPathsRef = useRef<Map<string, string>>(new Map());
  const scannedPathByDocRef = useRef<Map<string, string>>(new Map());
  const closedDocCacheRef = useRef<Map<string, MarkdownDocument>>(new Map());
  const pendingAutoSaveDocIdsRef = useRef<Set<string>>(new Set());
  const recentSelfWriteRef = useRef<Map<string, { content: string; at: number }>>(new Map());
  const autoSaveTimerRef = useRef<number | null>(null);
  const documentsRef = useRef<MarkdownDocument[]>(documents);
  const activeDocIdRef = useRef<string>(activeDocId);
  const tabStateRef = useRef<TabState>(tabState);

  documentsRef.current = documents;
  activeDocIdRef.current = activeDocId;
  tabStateRef.current = tabState;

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

  // Keep open/pinned tabs normalized whenever documents or activeDocId change
  useEffect(() => {
    const availableIds = documents.map((d) => d.id);
    setTabState((prev) => {
      const normalized = normalizeTabState(
        availableIds,
        prev.openTabIds,
        prev.pinnedDocIds,
        activeDocId,
      );
      if (
        normalized.openTabIds.length === prev.openTabIds.length &&
        normalized.pinnedDocIds.length === prev.pinnedDocIds.length &&
        normalized.openTabIds.every((id, idx) => id === prev.openTabIds[idx]) &&
        normalized.pinnedDocIds.every((id, idx) => id === prev.pinnedDocIds[idx])
      ) {
        return prev;
      }
      return normalized;
    });
  }, [documents, activeDocId]);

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

  useEffect(() => {
    persistStorageItem(STORAGE_KEYS.tabs, JSON.stringify(tabState));
  }, [tabState]);

  useEffect(() => {
    persistStorageItem(STORAGE_KEYS.recent, JSON.stringify(recentFiles));
  }, [recentFiles]);

  const recordDocAsRecent = useCallback((doc: MarkdownDocument) => {
    const entry: RecentFileEntry = {
      id: doc.id,
      title: doc.title,
      filename: doc.filename,
      sourcePath: doc.sourcePath,
      repoLabel: deriveRepoGroupName(doc.sourcePath),
      lastOpenedAt: Date.now(),
    };
    setRecentFiles((prev) => recordRecentFile(prev, entry));
  }, []);

  const activeDoc = useMemo(
    () => documents.find((doc) => doc.id === activeDocId) ?? documents[0],
    [documents, activeDocId],
  );

  const activeDiskStatus: DiskSyncStatus = activeDoc
    ? (diskStatusByDoc[activeDoc.id] ?? 'unlinked')
    : 'unlinked';

  const activeExternalDiff: ExternalDocumentSnapshot | null = activeDoc
    ? (externalDiffByDoc[activeDoc.id] ?? null)
    : null;

  const externalUpdatedDocIds = useMemo(
    () => new Set(Object.keys(externalDiffByDoc)),
    [externalDiffByDoc],
  );

  const linkedDocIds = useMemo(() => {
    const set = new Set<string>();
    for (const [id, status] of Object.entries(diskStatusByDoc)) {
      if (status !== 'unlinked') set.add(id);
    }
    return set;
  }, [diskStatusByDoc]);

  const effectiveViewMode: ViewMode =
    isNarrow && prefs.viewMode === 'split' ? 'read' : prefs.viewMode;

  // Defer parsing while typing rapidly so very large (50k+ word) docs keep input responsive
  const deferredContent = useDeferredValue(activeDoc?.content ?? '');
  const ast = useMemo(() => parseDocument(deferredContent), [deferredContent]);

  const updatePref = useCallback(
    <K extends keyof WorkspacePreferences>(key: K, value: WorkspacePreferences[K]) => {
      setPrefs((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const recordExternalSnapshot = useCallback((docId: string, before: string, after: string) => {
    if (before === after) return;
    setExternalDiffByDoc((prev) => {
      const existing = prev[docId];
      return {
        ...prev,
        [docId]: {
          // Preserve initial `before` across sequential agent writes until dismissed
          before: existing ? existing.before : before,
          after,
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  const dismissExternalDiff = useCallback((docId: string) => {
    setExternalDiffByDoc((prev) => {
      if (!(docId in prev)) return prev;
      const next = { ...prev };
      delete next[docId];
      return next;
    });
  }, []);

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

      const currentDocs = documentsRef.current;
      const current = currentDocs.find((item) => item.id === doc.id);
      const result = applyExternalContentUpdate(
        currentDocs,
        doc.id,
        diskContent,
        pendingAutoSaveDocIdsRef.current.has(doc.id),
      );
      if (!result.updated) {
        return false;
      }

      documentsRef.current = result.docs;
      setDocuments((prev) => {
        const applied = applyExternalContentUpdate(
          prev,
          doc.id,
          diskContent!,
          pendingAutoSaveDocIdsRef.current.has(doc.id),
        );
        return applied.updated ? applied.docs : prev;
      });

      if (current) {
        recordExternalSnapshot(doc.id, current.content, diskContent);
      }
      setDiskStatusByDoc((prev) =>
        prev[doc.id] === 'saved' ? prev : { ...prev, [doc.id]: 'saved' },
      );

      return true;
    },
    [recordExternalSnapshot],
  );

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

  const syncBrowserScannedContents = useCallback(
    (fileContents: Record<string, string>) => {
      const normalizedMap = new Map<string, string>();
      for (const [path, text] of Object.entries(fileContents)) {
        normalizedMap.set(normalizePathKey(path), text);
      }
      if (normalizedMap.size === 0) return;

      const changedRecords: Array<{ id: string; before: string; after: string }> = [];
      let nextSnapshot = documentsRef.current;
      for (const doc of documentsRef.current) {
        const path = doc.sourcePath ?? scannedPathByDocRef.current.get(doc.id);
        if (!path) continue;
        const fresh = normalizedMap.get(normalizePathKey(path));
        if (fresh === undefined) continue;
        const res = applyExternalContentUpdate(
          nextSnapshot,
          doc.id,
          fresh,
          pendingAutoSaveDocIdsRef.current.has(doc.id),
        );
        if (res.updated) {
          changedRecords.push({ id: doc.id, before: doc.content, after: fresh });
          nextSnapshot = res.docs;
        }
      }

      if (changedRecords.length === 0) return;

      documentsRef.current = nextSnapshot;
      setDocuments((prev) => {
        let next = prev;
        for (const rec of changedRecords) {
          const res = applyExternalContentUpdate(
            next,
            rec.id,
            rec.after,
            pendingAutoSaveDocIdsRef.current.has(rec.id),
          );
          if (res.updated) {
            next = res.docs;
          }
        }
        return next;
      });

      for (const rec of changedRecords) {
        recordExternalSnapshot(rec.id, rec.before, rec.after);
      }
    },
    [recordExternalSnapshot],
  );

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
      if (!activeDoc) {
        if (!nextContent) return;
        const id = createDocumentId('doc');
        const newDoc: MarkdownDocument = {
          id,
          title: 'Untitled Document 1',
          filename: 'untitled-1.md',
          content: nextContent,
          updatedAt: Date.now(),
        };
        documentsRef.current = [newDoc];
        setDocuments([newDoc]);
        setActiveDocId(id);
        setTabState((prev) => openDocInTabs(prev, id));
        return;
      }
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

  const restoreExternalDiff = useCallback(
    (docId: string) => {
      const snapshot = externalDiffByDoc[docId];
      if (!snapshot) return;
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === docId ? { ...doc, content: snapshot.before, updatedAt: Date.now() } : doc,
        ),
      );
      scheduleAutoSave(docId, snapshot.before);
      dismissExternalDiff(docId);
    },
    [externalDiffByDoc, scheduleAutoSave, dismissExternalDiff],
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
      setTabState((prev) => openDocInTabs(prev, id));
      const found = documentsRef.current.find((d) => d.id === id);
      if (found) {
        recordDocAsRecent(found);
      }
      void syncOpenDocumentsFromDisk(undefined, id);
    },
    [recordDocAsRecent, syncOpenDocumentsFromDisk],
  );

  const handleCloseTab = useCallback((id: string) => {
    const { nextState, nextActiveId } = closeTab(tabStateRef.current, id, activeDocIdRef.current);
    tabStateRef.current = nextState;
    setTabState(nextState);
    if (nextActiveId !== activeDocIdRef.current) {
      setActiveDocId(nextActiveId);
    }
  }, []);

  const handleTogglePinTab = useCallback((id: string) => {
    setTabState((prev) => togglePinTab(prev, id));
  }, []);

  const handleCloseUnpinnedTabs = useCallback(() => {
    const { nextState, nextActiveId } = closeUnpinnedTabs(
      tabStateRef.current,
      activeDocIdRef.current,
    );
    tabStateRef.current = nextState;
    setTabState(nextState);
    if (nextActiveId !== activeDocIdRef.current) {
      setActiveDocId(nextActiveId);
    }
  }, []);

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
    const nextDocs = [newDoc, ...documentsRef.current];
    documentsRef.current = nextDocs;
    setDocuments(nextDocs);
    setActiveDocId(id);
    setTabState((prev) => openDocInTabs(prev, id));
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
      const removed = documentsRef.current.find((doc) => doc.id === id);
      if (removed) {
        closedDocCacheRef.current.set(removed.id, removed);
        recordDocAsRecent(removed);
      }
      const remaining = documentsRef.current.filter((doc) => doc.id !== id);
      fileHandlesRef.current.delete(id);
      handleLastModifiedRef.current.delete(id);
      desktopPathsRef.current.delete(id);
      scannedPathByDocRef.current.delete(id);
      pendingAutoSaveDocIdsRef.current.delete(id);
      recentSelfWriteRef.current.delete(id);
      dismissExternalDiff(id);
      setDiskStatusByDoc((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      documentsRef.current = remaining;
      setDocuments(remaining);
      if (activeDocIdRef.current === id) {
        setActiveDocId(remaining[0]?.id ?? '');
      }
    },
    [dismissExternalDiff, recordDocAsRecent],
  );

  const handleClearDocGroup = useCallback(
    (docIds: string[]) => {
      if (docIds.length === 0) return;
      const removeSet = new Set(docIds);
      const removedDocs = documentsRef.current.filter((doc) => removeSet.has(doc.id));
      for (const removed of removedDocs) {
        closedDocCacheRef.current.set(removed.id, removed);
        fileHandlesRef.current.delete(removed.id);
        handleLastModifiedRef.current.delete(removed.id);
        desktopPathsRef.current.delete(removed.id);
        scannedPathByDocRef.current.delete(removed.id);
        pendingAutoSaveDocIdsRef.current.delete(removed.id);
        recentSelfWriteRef.current.delete(removed.id);
      }
      if (removedDocs.length > 0) {
        setRecentFiles((prev) => {
          let next = prev;
          for (const removed of removedDocs) {
            next = recordRecentFile(next, {
              id: removed.id,
              title: removed.title,
              filename: removed.filename,
              sourcePath: removed.sourcePath,
              repoLabel: deriveRepoGroupName(removed.sourcePath),
              lastOpenedAt: Date.now(),
            });
          }
          return next;
        });
      }
      setDiskStatusByDoc((prev) => {
        const next = { ...prev };
        for (const id of docIds) delete next[id];
        return next;
      });
      setExternalDiffByDoc((prev) => {
        const next = { ...prev };
        for (const id of docIds) delete next[id];
        return next;
      });
      const remaining = documentsRef.current.filter((doc) => !removeSet.has(doc.id));
      documentsRef.current = remaining;
      setDocuments(remaining);
      if (removeSet.has(activeDocIdRef.current)) {
        setActiveDocId(remaining[0]?.id ?? '');
      }
    },
    [],
  );

  const handleClearAllDocs = useCallback(() => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const snapshot = documentsRef.current;
    for (const doc of snapshot) {
      closedDocCacheRef.current.set(doc.id, doc);
    }
    if (snapshot.length > 0) {
      setRecentFiles((prev) => {
        let next = prev;
        for (const doc of snapshot) {
          next = recordRecentFile(next, {
            id: doc.id,
            title: doc.title,
            filename: doc.filename,
            sourcePath: doc.sourcePath,
            repoLabel: deriveRepoGroupName(doc.sourcePath),
            lastOpenedAt: Date.now(),
          });
        }
        return next;
      });
    }
    fileHandlesRef.current.clear();
    handleLastModifiedRef.current.clear();
    desktopPathsRef.current.clear();
    scannedPathByDocRef.current.clear();
    pendingAutoSaveDocIdsRef.current.clear();
    recentSelfWriteRef.current.clear();
    setDiskStatusByDoc({});
    setExternalDiffByDoc({});
    documentsRef.current = [];
    setDocuments([]);
    setActiveDocId('');
    const emptyTabs: TabState = { openTabIds: [], pinnedDocIds: [] };
    tabStateRef.current = emptyTabs;
    setTabState(emptyTabs);
  }, []);

  const handleImportFile = useCallback(
    (filename: string, content: string, handle?: LocalFileHandle, sourcePath?: string) => {
      const existingBefore = documentsRef.current;
      const result = upsertDocument(existingBefore, {
        filename,
        content,
        sourcePath,
        idPrefix: 'doc-import',
        activeDocId: activeDocIdRef.current,
      });

      const targetId = result.docId;
      if (result.replaced) {
        const prevDoc = existingBefore.find((d) => d.id === targetId);
        if (prevDoc && prevDoc.content !== content) {
          recordExternalSnapshot(targetId, prevDoc.content, content);
        }
      }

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
      setTabState((prev) => openDocInTabs(prev, targetId));
      const upsertedDoc = result.docs.find((d) => d.id === targetId);
      if (upsertedDoc) {
        recordDocAsRecent(upsertedDoc);
      }
    },
    [recordDocAsRecent, recordExternalSnapshot],
  );

  const handleReopenRecent = useCallback(
    async (
      entry: RecentFileEntry,
      readScannedByPath?: (path: string) => Promise<string | null>,
    ): Promise<boolean> => {
      const existing = documentsRef.current.find(
        (d) =>
          d.id === entry.id ||
          (entry.sourcePath &&
            d.sourcePath &&
            normalizePathKey(d.sourcePath) === normalizePathKey(entry.sourcePath)),
      );
      if (existing) {
        handleSelectDoc(existing.id);
        return true;
      }

      if (isDesktopApp() && isNativeDiskSourcePath(entry.sourcePath)) {
        try {
          const opened = await desktopOpenLocalFileByPath(entry.sourcePath);
          handleImportFile(opened.filename, opened.content, undefined, opened.path);
          return true;
        } catch {
          // Fall through to cached or scanned fallback
        }
      }

      if (entry.sourcePath && readScannedByPath) {
        const scannedContent = await readScannedByPath(entry.sourcePath);
        if (scannedContent !== null) {
          handleImportFile(entry.filename, scannedContent, undefined, entry.sourcePath);
          return true;
        }
      }

      const cached =
        closedDocCacheRef.current.get(entry.id) ??
        Array.from(closedDocCacheRef.current.values()).find(
          (doc) =>
            entry.sourcePath &&
            doc.sourcePath &&
            normalizePathKey(doc.sourcePath) === normalizePathKey(entry.sourcePath),
        );
      if (cached) {
        const nextDocs = [cached, ...documentsRef.current];
        documentsRef.current = nextDocs;
        setDocuments(nextDocs);
        setActiveDocId(cached.id);
        setTabState((prev) => openDocInTabs(prev, cached.id));
        recordDocAsRecent(cached);
        return true;
      }

      return false;
    },
    [handleImportFile, handleSelectDoc, recordDocAsRecent],
  );

  // Sync on startup, open CLI "Open With" launch files, subscribe to single-instance
  // open-files & native drag-drop, sync on window focus / visibility return, and gently poll.
  useEffect(() => {
    let unlistenDrop: (() => void) | null = null;
    let unlistenOpenFiles: (() => void) | null = null;

    if (isDesktopApp()) {
      void desktopTakePendingLaunchFiles().then((launchFiles) => {
        for (const f of launchFiles) {
          handleImportFile(f.filename, f.content, undefined, f.path);
        }
      });

      void subscribeDesktopOpenFiles((files) => {
        for (const f of files) {
          handleImportFile(f.filename, f.content, undefined, f.path);
        }
      }).then((fn) => {
        unlistenOpenFiles = fn;
      });

      void subscribeDesktopFileDrop((paths) => {
        const mdPaths = paths.filter(isSupportedDropFile);
        for (const p of mdPaths) {
          void desktopOpenLocalFileByPath(p)
            .then((opened) => {
              handleImportFile(opened.filename, opened.content, undefined, opened.path);
            })
            .catch(() => {});
        }
      }).then((fn) => {
        unlistenDrop = fn;
      });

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
        Boolean(
          desktopPathsRef.current.get(active.id) ??
            (isNativeDiskSourcePath(active.sourcePath) ? active.sourcePath : undefined),
        );
      const hasHandle = fileHandlesRef.current.has(active.id);
      if (hasNativePath || hasHandle) {
        void refreshSingleDocFromDisk(active, false);
      }
    }, EXTERNAL_POLL_INTERVAL_MS);

    return () => {
      unlistenDrop?.();
      unlistenOpenFiles?.();
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(pollId);
    };
  }, [handleImportFile, syncOpenDocumentsFromDisk, refreshSingleDocFromDisk]);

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
      const existingBefore = documentsRef.current;
      const result = upsertDocument(existingBefore, {
        filename: entry.filename,
        content,
        sourcePath: entry.path,
        idPrefix: 'doc-scan',
        activeDocId: activeDocIdRef.current,
      });

      const targetId = result.docId;
      if (result.replaced) {
        const prevDoc = existingBefore.find((d) => d.id === targetId);
        if (prevDoc && prevDoc.content !== content) {
          recordExternalSnapshot(targetId, prevDoc.content, content);
        }
      }

      scannedPathByDocRef.current.set(targetId, entry.path);
      if (isNativeDiskPath) {
        desktopPathsRef.current.set(targetId, entry.path);
        setDiskStatusByDoc((prev) => ({ ...prev, [targetId]: 'saved' }));
      }
      documentsRef.current = result.docs;
      setDocuments(result.docs);
      setActiveDocId(targetId);
      setTabState((prev) => openDocInTabs(prev, targetId));
      const openedDoc = result.docs.find((d) => d.id === targetId);
      if (openedDoc) {
        recordDocAsRecent(openedDoc);
      }
    },
    [recordDocAsRecent, recordExternalSnapshot],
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
    setExternalDiffByDoc({});
    documentsRef.current = SEED_DOCUMENTS;
    setDocuments(SEED_DOCUMENTS);
    setActiveDocId(SEED_DOCUMENTS[0].id);
    setTabState({ openTabIds: [SEED_DOCUMENTS[0].id], pinnedDocIds: [] });
  }, []);

  const handleJumpToLine = useCallback(
    (line: number) => {
      const textarea = editorRef.current;
      if (textarea) {
        textarea.scrollTop = Math.max(
          0,
          (line - JUMP_SCROLL_CONTEXT_LINES) * EDITOR_LINE_HEIGHT_PX,
        );
      }
      const previewRoot = previewRef.current;
      if (previewRoot) {
        const lineNodes = Array.from(previewRoot.querySelectorAll<HTMLElement>('[data-source-line]'));
        let best: HTMLElement | null = null;
        let bestDist = Infinity;
        for (const el of lineNodes) {
          const elLine = Number(el.dataset.sourceLine);
          if (!Number.isFinite(elLine)) continue;
          const dist = Math.abs(elLine - line);
          if (dist < bestDist) {
            bestDist = dist;
            best = el;
          }
        }
        best?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    [editorRef, previewRef],
  );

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
    openTabIds: tabState.openTabIds,
    pinnedDocIds: tabState.pinnedDocIds,
    setActiveDocId: handleSelectDoc,
    prefs,
    updatePref,
    isNarrow,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    effectiveViewMode,
    ast,
    activeDiskStatus,
    activeExternalDiff,
    externalUpdatedDocIds,
    dismissExternalDiff,
    restoreExternalDiff,
    linkedDocIds,
    syncOpenDocumentsFromDisk,
    syncBrowserScannedContents,
    handleCloseTab,
    handleTogglePinTab,
    handleCloseUnpinnedTabs,
    handleUpdateContent,
    handleToggleTask,
    handleCreateDoc,
    handleRenameDoc,
    handleDeleteDoc,
    handleClearDocGroup,
    handleClearAllDocs,
    recentFiles,
    handleReopenRecent,
    handleImportFile,
    handleOpenLocalFile,
    handleOpenScannedFile,
    handleSaveToDisk,
    handleResetSamples,
    handleJumpToLine,
    handleJumpToHeading,
    handleExportMarkdown,
    handleExportHtml,
    handleToggleSidebar,
  };
}
