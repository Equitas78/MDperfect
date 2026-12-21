import { useCallback, useEffect, useMemo, useState } from 'react';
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

interface UseWorkspaceStateOptions {
  editorRef: React.RefObject<HTMLTextAreaElement | null>;
  previewRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Central workspace state controller: manages documents, active selection,
 * persisted UI preferences, responsive breakpoint, AST parsing, and export actions.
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
  const [, setEngineVersion] = useState(0);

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

  const effectiveViewMode: ViewMode =
    isNarrow && prefs.viewMode === 'split' ? 'read' : prefs.viewMode;

  const ast = useMemo(() => parseDocument(activeDoc?.content ?? ''), [activeDoc?.content]);

  const updatePref = useCallback(
    <K extends keyof WorkspacePreferences>(key: K, value: WorkspacePreferences[K]) => {
      setPrefs((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const handleUpdateContent = useCallback(
    (nextContent: string) => {
      if (!activeDoc) return;
      const targetId = activeDoc.id;
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === targetId ? { ...doc, content: nextContent, updatedAt: Date.now() } : doc,
        ),
      );
    },
    [activeDoc],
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
      setDocuments(remaining);
      if (activeDocId === id) {
        setActiveDocId(remaining[0].id);
      }
    },
    [documents, activeDocId],
  );

  const handleImportFile = useCallback((filename: string, content: string) => {
    const id = createDocumentId('doc-import');
    const imported: MarkdownDocument = {
      id,
      title: deriveTitleFromFilename(filename),
      filename: normalizeMarkdownFilename(filename),
      content,
      updatedAt: Date.now(),
    };
    setDocuments((prev) => [imported, ...prev]);
    setActiveDocId(id);
  }, []);

  const handleResetSamples = useCallback(() => {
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

  const handleExportMarkdown = useCallback(() => {
    if (!activeDoc) return;
    downloadTextFile(activeDoc.filename, activeDoc.content, 'text/markdown;charset=utf-8');
  }, [activeDoc]);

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

  return {
    documents,
    activeDoc,
    activeDocId,
    setActiveDocId,
    prefs,
    updatePref,
    isNarrow,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    effectiveViewMode,
    ast,
    handleUpdateContent,
    handleToggleTask,
    handleCreateDoc,
    handleRenameDoc,
    handleDeleteDoc,
    handleImportFile,
    handleResetSamples,
    handleJumpToHeading,
    handleExportMarkdown,
    handleExportHtml,
    handleToggleSidebar,
  };
}
