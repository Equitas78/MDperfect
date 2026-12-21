import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  initMarkdownEngine,
  parseDocument,
  toggleDocumentTask,
} from './engine/engineBridge';
import { exportStandaloneHtml } from './engine/htmlExport';
import type {
  MarkdownDocument,
  OutlineItem,
  ReaderFont,
  ReadingWidth,
  ThemeMode,
  ViewMode,
} from './engine/types';
import { SEED_DOCUMENTS } from './data/seedDocuments';
import { TopBar } from './components/TopBar';
import { WorkspaceSidebar } from './components/WorkspaceSidebar';
import { MarkdownEditor } from './components/MarkdownEditor';
import { MarkdownPreview } from './components/MarkdownPreview';
import { ReaderControlBar } from './components/ReaderControlBar';

const STORAGE_KEYS = {
  docs: 'mdperfect.documents.v1',
  activeId: 'mdperfect.activeDocId.v1',
  prefs: 'mdperfect.preferences.v1',
};

interface Preferences {
  theme: ThemeMode;
  viewMode: ViewMode;
  readingWidth: ReadingWidth;
  readerFont: ReaderFont;
  sidebarOpen: boolean;
  syncScroll: boolean;
  splitRatio: number;
}

const DEFAULT_PREFS: Preferences = {
  theme: 'light',
  viewMode: 'split',
  readingWidth: 'wide',
  readerFont: 'sans',
  sidebarOpen: true,
  syncScroll: true,
  splitRatio: 46,
};

function loadInitialDocuments(): MarkdownDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.docs);
    if (raw) {
      const parsed = JSON.parse(raw) as MarkdownDocument[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read error
  }
  return SEED_DOCUMENTS;
}

function loadInitialPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.prefs);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Preferences>;
      return { ...DEFAULT_PREFS, ...parsed };
    }
  } catch {
    // Ignore storage read error
  }
  return DEFAULT_PREFS;
}

const STARTER_TEMPLATE = `# Untitled Specification

Write a concise overview of the problem, constraints, and proposed solution.

## Architecture Flow

\`\`\`mermaid
flowchart LR
  Input[Source Markdown] --> Core[Rust Engine]
  Core --> Preview[Wide-Screen Preview]
\`\`\`

## Action Items

- [ ] Outline core requirements
- [ ] Add wide comparison table
- [ ] Review architecture diagram
`;

export default function App() {
  const [documents, setDocuments] = useState<MarkdownDocument[]>(loadInitialDocuments);
  const [activeDocId, setActiveDocId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.activeId);
      if (saved) return saved;
    } catch {
      // Ignore
    }
    return SEED_DOCUMENTS[0].id;
  });
  const [prefs, setPrefs] = useState<Preferences>(loadInitialPreferences);
  const [isNarrow, setIsNarrow] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [, setEngineVersion] = useState(0);

  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollLockRef = useRef<'editor' | 'preview' | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);

  // Attempt to load compiled Rust/WASM module if present
  useEffect(() => {
    void initMarkdownEngine().then((kind) => {
      if (kind === 'rust-wasm') {
        setEngineVersion((v) => v + 1);
      }
    });
  }, []);

  // Track responsive breakpoint
  useEffect(() => {
    const onResize = () => setIsNarrow(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [prefs.theme]);

  // Persist documents & preferences
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.docs, JSON.stringify(documents));
    } catch {
      // Ignore quota errors
    }
  }, [documents]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeId, activeDocId);
    } catch {
      // Ignore
    }
  }, [activeDocId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(prefs));
    } catch {
      // Ignore
    }
  }, [prefs]);

  const activeDoc = useMemo(() => {
    return documents.find((d) => d.id === activeDocId) ?? documents[0];
  }, [documents, activeDocId]);

  const effectiveViewMode: ViewMode = isNarrow && prefs.viewMode === 'split' ? 'read' : prefs.viewMode;

  const ast = useMemo(() => {
    return parseDocument(activeDoc?.content ?? '');
  }, [activeDoc?.content]);

  const updatePref = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleUpdateContent = useCallback(
    (nextContent: string) => {
      if (!activeDoc) return;
      setDocuments((prev) =>
        prev.map((doc) =>
          doc.id === activeDoc.id
            ? { ...doc, content: nextContent, updatedAt: Date.now() }
            : doc,
        ),
      );
    },
    [activeDoc],
  );

  const handleToggleTask = useCallback(
    (line: number) => {
      if (!activeDoc) return;
      const updated = toggleDocumentTask(activeDoc.content, line);
      handleUpdateContent(updated);
    },
    [activeDoc, handleUpdateContent],
  );

  const handleCreateDoc = useCallback(() => {
    const num = documents.length + 1;
    const id = `doc-${Date.now()}`;
    const newDoc: MarkdownDocument = {
      id,
      title: `Untitled Document ${num}`,
      filename: `untitled-${num}.md`,
      content: `# Untitled Document ${num}\n\n`,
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
    setDocuments((prev) =>
      prev.map((doc) => (doc.id === id ? { ...doc, title, filename, updatedAt: Date.now() } : doc)),
    );
  }, []);

  const handleDeleteDoc = useCallback(
    (id: string) => {
      setDocuments((prev) => {
        if (prev.length <= 1) return prev;
        const remaining = prev.filter((doc) => doc.id !== id);
        if (activeDocId === id && remaining.length > 0) {
          setActiveDocId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeDocId],
  );

  const handleImportFile = useCallback((filename: string, content: string) => {
    const cleanTitle = filename.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ');
    const title = cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1);
    const id = `doc-import-${Date.now()}`;
    const imported: MarkdownDocument = {
      id,
      title: title || 'Imported Document',
      filename: filename.endsWith('.md') ? filename : `${filename}.md`,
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

  const handleJumpToHeading = useCallback((item: OutlineItem) => {
    const previewRoot = previewScrollRef.current;
    if (previewRoot) {
      const target = previewRoot.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    const textarea = editorTextareaRef.current;
    if (textarea) {
      const approxTop = Math.max(0, (item.line - 2) * 24);
      textarea.scrollTop = approxTop;
    }
  }, []);

  // Bidirectional percentage scroll sync in Split mode
  const lockScrollSource = (source: 'editor' | 'preview') => {
    scrollLockRef.current = source;
    if (scrollLockTimerRef.current) {
      window.clearTimeout(scrollLockTimerRef.current);
    }
    scrollLockTimerRef.current = window.setTimeout(() => {
      scrollLockRef.current = null;
    }, 90);
  };

  const handleEditorScroll = useCallback(() => {
    if (!prefs.syncScroll || effectiveViewMode !== 'split') return;
    if (scrollLockRef.current === 'preview') return;
    const ed = editorTextareaRef.current;
    const pv = previewScrollRef.current;
    if (!ed || !pv) return;
    const maxEd = ed.scrollHeight - ed.clientHeight;
    const maxPv = pv.scrollHeight - pv.clientHeight;
    if (maxEd <= 0 || maxPv <= 0) return;
    lockScrollSource('editor');
    pv.scrollTop = (ed.scrollTop / maxEd) * maxPv;
  }, [prefs.syncScroll, effectiveViewMode]);

  const handlePreviewScroll = useCallback(() => {
    if (!prefs.syncScroll || effectiveViewMode !== 'split') return;
    if (scrollLockRef.current === 'editor') return;
    const ed = editorTextareaRef.current;
    const pv = previewScrollRef.current;
    if (!ed || !pv) return;
    const maxEd = ed.scrollHeight - ed.clientHeight;
    const maxPv = pv.scrollHeight - pv.clientHeight;
    if (maxEd <= 0 || maxPv <= 0) return;
    lockScrollSource('preview');
    ed.scrollTop = (pv.scrollTop / maxPv) * maxEd;
  }, [prefs.syncScroll, effectiveViewMode]);

  // Draggable split pane divider
  const handleStartSplitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    const onMove = (moveEvent: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(72, Math.max(25, Math.round(pct * 10) / 10));
      updatePref('splitRatio', clamped);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const triggerDownload = (filename: string, data: string, mime: string) => {
    const blob = new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMarkdown = () => {
    if (!activeDoc) return;
    triggerDownload(activeDoc.filename, activeDoc.content, 'text/markdown;charset=utf-8');
  };

  const handleExportHtml = () => {
    if (!activeDoc) return;
    const html = exportStandaloneHtml(activeDoc.title, ast);
    const htmlName = activeDoc.filename.replace(/\.md$/i, '') + '.html';
    triggerDownload(htmlName, html, 'text/html;charset=utf-8');
  };

  const handleToggleSidebar = () => {
    if (isNarrow) {
      setMobileDrawerOpen((v) => !v);
    } else {
      updatePref('sidebarOpen', !prefs.sidebarOpen);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#FAFAF9] dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4]">
      <TopBar
        filename={activeDoc?.filename ?? 'untitled.md'}
        sidebarOpen={isNarrow ? mobileDrawerOpen : prefs.sidebarOpen}
        onToggleSidebar={handleToggleSidebar}
        viewMode={effectiveViewMode}
        onChangeViewMode={(mode) => updatePref('viewMode', mode)}
        theme={prefs.theme}
        onToggleTheme={() => updatePref('theme', prefs.theme === 'dark' ? 'light' : 'dark')}
        onExportMarkdown={handleExportMarkdown}
        onExportHtml={handleExportHtml}
        onPrint={() => window.print()}
      />

      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Desktop Collapsible Sidebar */}
        {!isNarrow && prefs.sidebarOpen && (
          <WorkspaceSidebar
            documents={documents}
            activeDocId={activeDoc?.id ?? ''}
            outline={ast.outline}
            onSelectDoc={setActiveDocId}
            onCreateDoc={handleCreateDoc}
            onRenameDoc={handleRenameDoc}
            onDeleteDoc={handleDeleteDoc}
            onImportFile={handleImportFile}
            onJumpToHeading={handleJumpToHeading}
            onResetSamples={handleResetSamples}
          />
        )}

        {/* Mobile Slide-Over Drawer */}
        {isNarrow && mobileDrawerOpen && (
          <div className="fixed inset-0 z-40 flex">
            <div className="relative z-10 flex h-full shadow-2xl">
              <WorkspaceSidebar
                documents={documents}
                activeDocId={activeDoc?.id ?? ''}
                outline={ast.outline}
                onSelectDoc={setActiveDocId}
                onCreateDoc={handleCreateDoc}
                onRenameDoc={handleRenameDoc}
                onDeleteDoc={handleDeleteDoc}
                onImportFile={handleImportFile}
                onJumpToHeading={handleJumpToHeading}
                onResetSamples={handleResetSamples}
                onCloseMobile={() => setMobileDrawerOpen(false)}
              />
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close workspace navigation"
                className="absolute top-3 -right-11 p-2 rounded-lg bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4] shadow-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="flex-1 bg-black/45"
              onClick={() => setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
          </div>
        )}

        {/* Main Workspace Canvas */}
        <main
          ref={splitContainerRef}
          className="flex-1 flex min-w-0 min-h-0 overflow-hidden"
        >
          {/* Editor Pane */}
          {(effectiveViewMode === 'split' || effectiveViewMode === 'write') && (
            <section
              aria-label="Markdown editor"
              style={
                effectiveViewMode === 'split'
                  ? { width: `${prefs.splitRatio}%` }
                  : { width: '100%' }
              }
              className="h-full min-w-0 shrink-0 flex flex-col"
            >
              <MarkdownEditor
                content={activeDoc?.content ?? ''}
                onChange={handleUpdateContent}
                onImportFile={handleImportFile}
                textareaRef={editorTextareaRef}
                onScroll={handleEditorScroll}
              />
            </section>
          )}

          {/* Draggable Split Resizer */}
          {effectiveViewMode === 'split' && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize editor and preview panes"
              aria-valuenow={Math.round(prefs.splitRatio)}
              aria-valuemin={25}
              aria-valuemax={72}
              tabIndex={0}
              onPointerDown={handleStartSplitDrag}
              onDoubleClick={() => updatePref('splitRatio', 50)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') updatePref('splitRatio', Math.max(25, prefs.splitRatio - 3));
                if (e.key === 'ArrowRight') updatePref('splitRatio', Math.min(72, prefs.splitRatio + 3));
              }}
              title="Drag to resize panes · Double-click to reset 50/50"
              className="no-print w-1.5 shrink-0 cursor-col-resize bg-[#E5E5E1] dark:bg-[#232936] hover:bg-[#2563EB]/60 dark:hover:bg-[#60A5FA]/60 transition-colors focus:outline-none focus:bg-[#2563EB]"
            />
          )}

          {/* Preview / Reader Pane */}
          {(effectiveViewMode === 'split' || effectiveViewMode === 'read') && (
            <section
              aria-label="Markdown preview"
              className="flex-1 h-full min-w-0 flex flex-col overflow-hidden"
            >
              <ReaderControlBar
                readingWidth={prefs.readingWidth}
                onChangeReadingWidth={(w) => updatePref('readingWidth', w)}
                readerFont={prefs.readerFont}
                onChangeReaderFont={(f) => updatePref('readerFont', f)}
                showSyncToggle={effectiveViewMode === 'split'}
                syncScroll={prefs.syncScroll}
                onToggleSyncScroll={() => updatePref('syncScroll', !prefs.syncScroll)}
                stats={ast.stats}
              />
              <div className="flex-1 min-h-0 overflow-hidden">
                <MarkdownPreview
                  ast={ast}
                  readingWidth={prefs.readingWidth}
                  readerFont={prefs.readerFont}
                  theme={prefs.theme}
                  onToggleTask={handleToggleTask}
                  onInsertStarter={() => handleUpdateContent(STARTER_TEMPLATE)}
                  scrollRef={previewScrollRef}
                  onScroll={handlePreviewScroll}
                />
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
