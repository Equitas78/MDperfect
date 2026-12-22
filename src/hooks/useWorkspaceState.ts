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
  desktopWriteLocalFile,
  type ScannedMarkdownEntry,
} from '../utils/desktopBridge';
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

interface UseWorkspaceStateOptions {
  editorRef: React.RefObject<HTMLTextAreaElement | null>;
  previewRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Central workspace state controller: manages documents, active selection,
 * persisted UI preferences, local disk file handles & auto-save, AST parsing,
 * and export actions.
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
  const [diskStatusByDoc, setDiskStatusByDoc] = useState<Record<string, DiskSyncStatus>>({});
  const [, setEngineVersion] = useState(0);

  const fileHandlesRef = useRef<Map<string, LocalFileHandle>>(new Map());
  const desktopPathsRef = useRef<Map<string, string>>(new Map());
  const scannedPathByDocRef = useRef<Map<string, string>>(new Map());
  const autoSaveTimerRef = useRef<number | null>(null);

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

  const scheduleAutoSave = useCallback((docId: string, nextContent: string) => {
    const desktopPath = desktopPathsRef.current.get(docId);
    const handle = fileHandlesRef.current.get(docId);
    if (!desktopPath && !handle) return;

    setDiskStatusByDoc((prev) => ({ ...prev, [docId]: 'saving' }));
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      if (desktopPath) {
        void desktopWriteLocalFile(desktopPath, nextContent)
          .then(() => {
            setDiskStatusByDoc((prev) => ({ ...prev, [docId]: 'saved' }));
          })
          .catch(() => {
            setDiskStatusByDoc((prev) => ({ ...prev, [docId]: 'error' }));
          });
        return;
      }
      if (handle) {
        void writeToLocalFileHandle(handle, nextContent).then((ok) => {
          setDiskStatusByDoc((prev) => ({ ...prev, [docId]: ok ? 'saved' : 'error' }));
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
      desktopPathsRef.current.delete(id);
      scannedPathByDocRef.current.delete(id);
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
    (filename: string, content: string, handle?: LocalFileHandle) => {
      const id = createDocumentId('doc-import');
      const imported: MarkdownDocument = {
        id,
        title: deriveTitleFromFilename(filename),
        filename: normalizeMarkdownFilename(filename),
        content,
        updatedAt: Date.now(),
      };
      if (handle) {
        fileHandlesRef.current.set(id, handle);
        setDiskStatusByDoc((prev) => ({ ...prev, [id]: 'saved' }));
      }
      setDocuments((prev) => [imported, ...prev]);
      setActiveDocId(id);
    },
    [],
  );

  const handleOpenLocalFile = useCallback(async (): Promise<'opened' | 'cancelled' | 'fallback'> => {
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
      // Reuse existing document tab if this scanned file is already open
      for (const [docId, existingPath] of scannedPathByDocRef.current.entries()) {
        if (existingPath === entry.path) {
          setDocuments((prev) =>
            prev.map((doc) =>
              doc.id === docId ? { ...doc, content, updatedAt: Date.now() } : doc,
            ),
          );
          setActiveDocId(docId);
          return;
        }
      }

      const id = createDocumentId('doc-scan');
      const imported: MarkdownDocument = {
        id,
        title: deriveTitleFromFilename(entry.filename),
        filename: entry.filename,
        content,
        updatedAt: Date.now(),
      };
      scannedPathByDocRef.current.set(id, entry.path);
      if (isNativeDiskPath) {
        desktopPathsRef.current.set(id, entry.path);
        setDiskStatusByDoc((prev) => ({ ...prev, [id]: 'saved' }));
      }
      setDocuments((prev) => [imported, ...prev]);
      setActiveDocId(id);
    },
    [],
  );

  const handleSaveToDisk = useCallback(async () => {
    if (!activeDoc) return;
    const desktopPath = desktopPathsRef.current.get(activeDoc.id);
    if (desktopPath) {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'saving' }));
      try {
        await desktopWriteLocalFile(desktopPath, activeDoc.content);
        setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'saved' }));
      } catch {
        setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'error' }));
      }
      return;
    }

    const existingHandle = fileHandlesRef.current.get(activeDoc.id);

    if (existingHandle) {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: 'saving' }));
      const ok = await writeToLocalFileHandle(existingHandle, activeDoc.content);
      setDiskStatusByDoc((prev) => ({ ...prev, [activeDoc.id]: ok ? 'saved' : 'error' }));
      return;
    }

    const saved = await saveAsLocalMarkdownFile(activeDoc.filename, activeDoc.content);
    if (saved === 'cancelled') return;
    if (saved === 'unsupported') {
      handleExportMarkdown();
      return;
    }

    fileHandlesRef.current.set(activeDoc.id, saved.handle);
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
    desktopPathsRef.current.clear();
    scannedPathByDocRef.current.clear();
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
    ? (scannedPathByDocRef.current.get(activeDoc.id) ?? null)
    : null;

  return {
    documents,
    activeDoc,
    activeDocId,
    activeScannedPath,
    setActiveDocId,
    prefs,
    updatePref,
    isNarrow,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    effectiveViewMode,
    ast,
    activeDiskStatus,
    linkedDocIds,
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
