import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { loadWorkspaceAuto } from '../harness/src/browser';
import { STARTER_TEMPLATE } from './data/seedDocuments';
import { TopBar } from './components/layout/TopBar';
import { DocumentTabsBar } from './components/layout/DocumentTabsBar';
import { ExternalDiffModal, ExternalUpdateBanner } from './components/diff/ExternalChangeDiff';
import {
  CommandPaletteModal,
  type PaletteCommand,
} from './components/search/CommandPaletteModal';
import { GlobalSearchModal } from './components/search/GlobalSearchModal';
import { WorkspaceSidebar } from './components/sidebar/WorkspaceSidebar';
import { MarkdownEditor } from './components/editor/MarkdownEditor';
import { MarkdownPreview } from './components/preview/MarkdownPreview';
import { ReaderControlBar } from './components/preview/ReaderControlBar';
import { TableOfContentsRail } from './components/preview/TableOfContentsRail';
import { HarnessCockpit } from './components/harness/HarnessCockpit';
import { useFolderScanner } from './hooks/useFolderScanner';
import { useScrollSync } from './hooks/useScrollSync';
import { useSplitResize } from './hooks/useSplitResize';
import { useWorkspaceState } from './hooks/useWorkspaceState';
import { desktopReadLocalFile } from './utils/desktopBridge';
import type { ContentSearchMatch } from './utils/folderSearch';
import type { LoadedHarnessSource } from './utils/harnessBrowserBridge';
import { computeChangedNewLines, isBlockLineRangeChanged } from './utils/lineDiff';
import { computeVisibleBlocks, getCollapsibleSectionHeadingIds } from './utils/sectionCollapse';
import { SPLIT_BOUNDS } from './utils/storageBarricade';
import type { RecentFileEntry } from './utils/workspaceGroups';

export default function App() {
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const [externalHarnessSource, setExternalHarnessSource] =
    useState<LoadedHarnessSource | null>(null);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState<'all' | 'commands'>('all');
  const [previewFindOpen, setPreviewFindOpen] = useState(false);
  const [previewFindQuery, setPreviewFindQuery] = useState('');
  const [diffModalOpen, setDiffModalOpen] = useState(false);
  const [activeChangedIdx, setActiveChangedIdx] = useState(0);
  const [activeChangedTrigger, setActiveChangedTrigger] = useState(0);
  const [collapsedHeadings, setCollapsedHeadings] = useState<Set<string>>(() => new Set());

  const ws = useWorkspaceState({
    editorRef: editorTextareaRef,
    previewRef: previewScrollRef,
  });

  const scanner = useFolderScanner({
    onDesktopFilesChanged: (changedPaths) => {
      void ws.syncOpenDocumentsFromDisk(changedPaths);
    },
    onBrowserFolderRescanned: (fileContents) => {
      ws.syncBrowserScannedContents(fileContents);
    },
  });

  // Reset per-document review state when switching active document
  useEffect(() => {
    setCollapsedHeadings(new Set());
    setDiffModalOpen(false);
    setActiveChangedIdx(0);
    setActiveChangedTrigger(0);
  }, [ws.activeDoc?.id]);

  // Global keyboard shortcuts: Ctrl+P / Ctrl+Shift+P (Command Palette),
  // Ctrl+Shift+F (Global Search), and Ctrl+F outside editor textarea (Preview Find).
  useEffect(() => {
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === 'p') {
        e.preventDefault();
        setPaletteMode(e.shiftKey ? 'commands' : 'all');
        setPaletteOpen((open) => (e.shiftKey ? true : !open));
        return;
      }

      if (e.shiftKey && key === 'f') {
        e.preventDefault();
        setGlobalSearchOpen((open) => !open);
        return;
      }

      if (!e.shiftKey && key === 'f') {
        const activeEl = document.activeElement;
        const isInTextInput =
          activeEl === editorTextareaRef.current ||
          activeEl?.tagName === 'TEXTAREA' ||
          activeEl?.tagName === 'INPUT';
        if (
          !isInTextInput &&
          (ws.effectiveViewMode === 'read' || ws.effectiveViewMode === 'split')
        ) {
          e.preventDefault();
          setPreviewFindOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, [ws.effectiveViewMode]);

  const collapsibleHeadingIds = useMemo(
    () => getCollapsibleSectionHeadingIds(ws.ast.blocks),
    [ws.ast.blocks],
  );

  const allSectionsCollapsed =
    collapsibleHeadingIds.length > 0 &&
    collapsibleHeadingIds.every((id) => collapsedHeadings.has(id));

  const changedLines = useMemo<Set<number>>(() => {
    if (!ws.activeExternalDiff) return new Set();
    return computeChangedNewLines(ws.activeExternalDiff.before, ws.activeExternalDiff.after);
  }, [ws.activeExternalDiff]);

  const changedBlockCount = useMemo(() => {
    if (changedLines.size === 0) return 0;
    const visible = computeVisibleBlocks(ws.ast.blocks, collapsedHeadings);
    let count = 0;
    for (const item of visible) {
      const nextLine = ws.ast.blocks[item.index + 1]?.line;
      if (isBlockLineRangeChanged(item.block.line, nextLine, changedLines)) {
        count += 1;
      }
    }
    return count;
  }, [changedLines, ws.ast.blocks, collapsedHeadings]);

  useEffect(() => {
    setActiveChangedIdx(0);
    setActiveChangedTrigger(0);
  }, [ws.activeExternalDiff?.updatedAt]);

  const handleStepInlineChange = useCallback(
    (delta: number) => {
      if (changedBlockCount === 0) return;
      setCollapsedHeadings((prev) => (prev.size > 0 ? new Set() : prev));
      setActiveChangedIdx((prev) => ((prev + delta) % changedBlockCount + changedBlockCount) % changedBlockCount);
      setActiveChangedTrigger((n) => n + 1);
    },
    [changedBlockCount],
  );

  const handleToggleHeadingCollapse = useCallback((headingId: string) => {
    setCollapsedHeadings((prev) => {
      const next = new Set(prev);
      if (next.has(headingId)) next.delete(headingId);
      else next.add(headingId);
      return next;
    });
  }, []);

  const handleToggleAllSections = useCallback(() => {
    if (allSectionsCollapsed) {
      setCollapsedHeadings(new Set());
    } else {
      setCollapsedHeadings(new Set(collapsibleHeadingIds));
    }
  }, [allSectionsCollapsed, collapsibleHeadingIds]);

  const handleJumpToHeading = useCallback(
    (item: (typeof ws.ast.outline)[number]) => {
      // Expand any collapsed sections so jumped heading is always visible
      setCollapsedHeadings((prev) => (prev.size > 0 ? new Set() : prev));
      window.requestAnimationFrame(() => ws.handleJumpToHeading(item));
    },
    [ws],
  );

  const readScannedByPath = useCallback(
    async (path: string): Promise<string | null> => {
      const matched = scanner.entries.find((e) => e.path === path);
      if (!matched) return null;
      return scanner.readEntryContent(matched);
    },
    [scanner],
  );

  const handleReopenRecent = useCallback(
    (entry: RecentFileEntry) => {
      void ws.handleReopenRecent(entry, readScannedByPath).then((reopened) => {
        if (reopened && ws.effectiveViewMode === 'harness') {
          ws.updatePref('viewMode', ws.isNarrow ? 'read' : 'split');
        }
      });
    },
    [readScannedByPath, ws],
  );

  const handleOpenScannedEntry = useCallback(
    async (entry: (typeof scanner.entries)[number]) => {
      const text = await scanner.readEntryContent(entry);
      if (text === null) return;
      ws.handleOpenScannedFile(
        entry,
        text,
        scanner.desktopMode && !entry.path.startsWith('browser://'),
      );
      if (ws.effectiveViewMode === 'harness') {
        ws.updatePref('viewMode', ws.isNarrow ? 'read' : 'split');
      }
    },
    [scanner, ws],
  );

  const handleSelectSearchMatch = useCallback(
    async (match: ContentSearchMatch) => {
      if (match.source === 'workspace' && match.docId) {
        ws.setActiveDocId(match.docId);
      } else {
        const matchedEntry = scanner.entries.find((e) => e.path === match.path);
        if (matchedEntry) {
          const text = await scanner.readEntryContent(matchedEntry);
          if (text !== null) {
            ws.handleOpenScannedFile(
              matchedEntry,
              text,
              scanner.desktopMode && !matchedEntry.path.startsWith('browser://'),
            );
          }
        } else if (scanner.desktopMode && !match.path.startsWith('browser://')) {
          try {
            const text = await desktopReadLocalFile(match.path);
            ws.handleImportFile(match.filename, text, undefined, match.path);
          } catch {
            return;
          }
        }
      }

      if (ws.effectiveViewMode === 'harness') {
        ws.updatePref('viewMode', ws.isNarrow ? 'read' : 'split');
      }

      setCollapsedHeadings(new Set());
      window.setTimeout(() => {
        ws.handleJumpToLine(match.lineNumber);
      }, 60);
    },
    [scanner, ws],
  );

  const paletteCommands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: 'new-doc',
        label: 'New Markdown document',
        category: 'File',
        keywords: ['create', 'blank', 'note'],
        run: () => ws.handleCreateDoc(),
      },
      {
        id: 'open-file',
        label: 'Open Markdown file from disk',
        category: 'File',
        keywords: ['load', 'browse', 'local'],
        run: () => void ws.handleOpenLocalFile(),
      },
      {
        id: 'save-disk',
        label: 'Save active document to disk',
        category: 'File',
        shortcut: 'Ctrl+S',
        keywords: ['write', 'persist'],
        run: () => void ws.handleSaveToDisk(),
      },
      {
        id: 'preview-find',
        label: 'Find in document preview',
        category: 'Search',
        shortcut: 'Ctrl+F',
        keywords: ['search', 'highlight', 'match'],
        run: () => {
          if (ws.effectiveViewMode === 'write' || ws.effectiveViewMode === 'harness') {
            ws.updatePref('viewMode', ws.isNarrow ? 'read' : 'split');
          }
          setPreviewFindOpen(true);
        },
      },
      {
        id: 'global-search',
        label: 'Search across all folders and open docs',
        category: 'Search',
        shortcut: 'Ctrl+Shift+F',
        keywords: ['grep', 'find', 'workspace'],
        run: () => setGlobalSearchOpen(true),
      },
      {
        id: 'mode-read',
        label: 'Switch to Read mode',
        category: 'View',
        keywords: ['preview', 'reader'],
        run: () => ws.updatePref('viewMode', 'read'),
      },
      {
        id: 'mode-split',
        label: 'Switch to Split mode',
        category: 'View',
        keywords: ['editor', 'preview'],
        run: () => ws.updatePref('viewMode', 'split'),
      },
      {
        id: 'mode-write',
        label: 'Switch to Write mode',
        category: 'View',
        keywords: ['editor', 'source'],
        run: () => ws.updatePref('viewMode', 'write'),
      },
      {
        id: 'mode-harness',
        label: 'Open Agent Harness cockpit',
        category: 'View',
        keywords: ['skills', 'rules', 'cursor'],
        run: () => ws.updatePref('viewMode', 'harness'),
      },
      {
        id: 'toggle-theme',
        label: ws.prefs.theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme',
        category: 'Appearance',
        keywords: ['dark', 'light', 'color'],
        run: () => ws.updatePref('theme', ws.prefs.theme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'toggle-width',
        label: `Cycle reading width (currently ${ws.prefs.readingWidth})`,
        category: 'Reading',
        keywords: ['wide', 'full', 'standard', 'measure'],
        run: () => {
          const order = ['standard', 'wide', 'full'] as const;
          const next = order[(order.indexOf(ws.prefs.readingWidth) + 1) % order.length];
          ws.updatePref('readingWidth', next);
        },
      },
      {
        id: 'toggle-sections',
        label: allSectionsCollapsed ? 'Expand all sections' : 'Collapse all sections',
        category: 'Reading',
        keywords: ['fold', 'headings', 'outline'],
        run: handleToggleAllSections,
      },
      {
        id: 'toggle-sidebar',
        label: ws.prefs.sidebarOpen ? 'Hide workspace sidebar' : 'Show workspace sidebar',
        category: 'View',
        keywords: ['panel', 'docs'],
        run: () => ws.handleToggleSidebar(),
      },
      {
        id: 'export-html',
        label: 'Export document as standalone HTML',
        category: 'Export',
        keywords: ['download', 'web'],
        run: () => ws.handleExportHtml(),
      },
      {
        id: 'clear-unpinned',
        label: 'Close unpinned tabs',
        category: 'Tabs',
        keywords: ['cleanup', 'tabs'],
        run: () => ws.handleCloseUnpinnedTabs(),
      },
    ],
    [allSectionsCollapsed, handleToggleAllSections, ws],
  );

  const { handleEditorScroll, handlePreviewScroll } = useScrollSync({
    enabled: ws.prefs.syncScroll && ws.effectiveViewMode === 'split',
    editorRef: editorTextareaRef,
    previewRef: previewScrollRef,
  });

  const splitResize = useSplitResize({
    containerRef: splitContainerRef,
    splitRatio: ws.prefs.splitRatio,
    onChangeSplitRatio: (ratio) => ws.updatePref('splitRatio', ratio),
  });

  const sharedSidebarProps = {
    documents: ws.documents,
    activeDocId: ws.activeDoc?.id ?? '',
    activeScannedPath: ws.activeScannedPath,
    linkedDocIds: ws.linkedDocIds,
    recentFiles: ws.recentFiles,
    outline: ws.ast.outline,
    desktopMode: scanner.desktopMode,
    scannedFolders: scanner.folders,
    scannedEntries: scanner.entries,
    isScanningFolders: scanner.isScanning,
    scanFolderError: scanner.scanError,
    onClearScanError: scanner.clearScanError,
    onAddDesktopFolder: scanner.addDesktopFolder,
    onAddBrowserFolderFiles: scanner.addBrowserFolderFiles,
    onRescanDesktopFolders: scanner.rescanDesktop,
    onRemoveScannedFolder: scanner.removeFolder,
    onOpenScannedEntry: handleOpenScannedEntry,
    onOpenFolderInHarness: async (folder: (typeof scanner.folders)[number]) => {
      const fileMap = await scanner.loadFolderFileMapForHarness(folder);
      if (!fileMap || Object.keys(fileMap).length === 0) return;
      const loaded = loadWorkspaceAuto(fileMap, folder.name);
      setExternalHarnessSource({
        sourceKind: 'local',
        sourceLabel: folder.name,
        loaded,
      });
      ws.updatePref('viewMode', 'harness');
    },
    onSelectDoc: ws.setActiveDocId,
    onCreateDoc: ws.handleCreateDoc,
    onRenameDoc: ws.handleRenameDoc,
    onDeleteDoc: ws.handleDeleteDoc,
    onClearDocGroup: ws.handleClearDocGroup,
    onClearAllDocs: ws.handleClearAllDocs,
    onReopenRecent: handleReopenRecent,
    onImportFile: ws.handleImportFile,
    onOpenLocalFile: ws.handleOpenLocalFile,
    onJumpToHeading: handleJumpToHeading,
    onResetSamples: ws.handleResetSamples,
    onOpenGlobalSearch: () => setGlobalSearchOpen(true),
  };

  const tocVisibilityClass =
    ws.effectiveViewMode === 'read'
      ? 'hidden lg:flex'
      : ws.prefs.sidebarOpen
        ? 'hidden 2xl:flex'
        : 'hidden xl:flex';

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#FAFAF9] dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4]">
      <TopBar
        filename={ws.activeDoc?.filename ?? ''}
        diskStatus={ws.activeDiskStatus}
        sidebarOpen={ws.isNarrow ? ws.mobileDrawerOpen : ws.prefs.sidebarOpen}
        onToggleSidebar={ws.handleToggleSidebar}
        viewMode={ws.effectiveViewMode}
        onChangeViewMode={(mode) => ws.updatePref('viewMode', mode)}
        theme={ws.prefs.theme}
        onToggleTheme={() =>
          ws.updatePref('theme', ws.prefs.theme === 'dark' ? 'light' : 'dark')
        }
        onOpenCommandPalette={() => {
          setPaletteMode('all');
          setPaletteOpen(true);
        }}
        onSaveToDisk={() => void ws.handleSaveToDisk()}
        onExportMarkdown={ws.handleExportMarkdown}
        onExportHtml={ws.handleExportHtml}
        onPrint={() => window.print()}
      />

      {ws.effectiveViewMode !== 'harness' && (
        <DocumentTabsBar
          documents={ws.documents}
          openTabIds={ws.openTabIds}
          pinnedDocIds={ws.pinnedDocIds}
          activeDocId={ws.activeDoc?.id ?? ''}
          linkedDocIds={ws.linkedDocIds}
          externalUpdatedDocIds={ws.externalUpdatedDocIds}
          onSelectTab={ws.setActiveDocId}
          onCloseTab={ws.handleCloseTab}
          onTogglePinTab={ws.handleTogglePinTab}
          onCloseUnpinnedTabs={ws.handleCloseUnpinnedTabs}
        />
      )}

      {ws.effectiveViewMode !== 'harness' && ws.activeDoc && ws.activeExternalDiff && (
        <ExternalUpdateBanner
          snapshot={ws.activeExternalDiff}
          changedBlockCount={changedBlockCount}
          activeChangedIndex={activeChangedIdx}
          onPrevChange={() => handleStepInlineChange(-1)}
          onNextChange={() => handleStepInlineChange(1)}
          onViewDiff={() => setDiffModalOpen(true)}
          onDismiss={() => ws.dismissExternalDiff(ws.activeDoc!.id)}
        />
      )}

      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {ws.effectiveViewMode !== 'harness' && !ws.isNarrow && ws.prefs.sidebarOpen && (
          <WorkspaceSidebar {...sharedSidebarProps} />
        )}

        {ws.isNarrow && ws.mobileDrawerOpen && (
          <div className="fixed inset-0 z-40 flex">
            <div className="relative z-10 flex h-full shadow-2xl">
              <WorkspaceSidebar
                {...sharedSidebarProps}
                onCloseMobile={() => ws.setMobileDrawerOpen(false)}
              />
              <button
                type="button"
                onClick={() => ws.setMobileDrawerOpen(false)}
                aria-label="Close workspace navigation"
                className="absolute top-3 -right-11 p-2 rounded-lg bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4] shadow-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="flex-1 bg-black/45"
              onClick={() => ws.setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
          </div>
        )}

        <main ref={splitContainerRef} className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
          {(ws.effectiveViewMode === 'split' || ws.effectiveViewMode === 'write') && (
            <section
              aria-label="Markdown editor"
              style={
                ws.effectiveViewMode === 'split'
                  ? { width: `${ws.prefs.splitRatio}%` }
                  : { width: '100%' }
              }
              className="h-full min-w-0 shrink-0 flex flex-col"
            >
              <MarkdownEditor
                content={ws.activeDoc?.content ?? ''}
                onChange={ws.handleUpdateContent}
                onImportFile={ws.handleImportFile}
                onSaveToDisk={() => void ws.handleSaveToDisk()}
                textareaRef={editorTextareaRef}
                onScroll={handleEditorScroll}
              />
            </section>
          )}

          {ws.effectiveViewMode === 'split' && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize editor and preview panes"
              aria-valuenow={Math.round(ws.prefs.splitRatio)}
              aria-valuemin={SPLIT_BOUNDS.min}
              aria-valuemax={SPLIT_BOUNDS.max}
              tabIndex={0}
              onPointerDown={splitResize.handleStartDrag}
              onDoubleClick={splitResize.handleResetSplit}
              onKeyDown={splitResize.handleKeyDown}
              title="Drag to resize panes · Double-click to reset 50/50"
              className="no-print w-1.5 shrink-0 cursor-col-resize bg-[#E5E5E1] dark:bg-[#232936] hover:bg-[#2563EB]/60 dark:hover:bg-[#60A5FA]/60 transition-colors focus:outline-none focus:bg-[#2563EB]"
            />
          )}

          {(ws.effectiveViewMode === 'split' || ws.effectiveViewMode === 'read') && (
            <section
              aria-label="Markdown preview"
              className="flex-1 h-full min-w-0 flex flex-col overflow-hidden"
            >
              <ReaderControlBar
                readingWidth={ws.prefs.readingWidth}
                onChangeReadingWidth={(width) => ws.updatePref('readingWidth', width)}
                readerFont={ws.prefs.readerFont}
                onChangeReaderFont={(font) => ws.updatePref('readerFont', font)}
                mermaidPalette={ws.prefs.mermaidPalette}
                onChangeMermaidPalette={(palette) => ws.updatePref('mermaidPalette', palette)}
                showSyncToggle={ws.effectiveViewMode === 'split'}
                syncScroll={ws.prefs.syncScroll}
                onToggleSyncScroll={() => ws.updatePref('syncScroll', !ws.prefs.syncScroll)}
                showTocToggle={ws.ast.outline.length >= 2}
                pinnedToc={ws.prefs.pinnedToc}
                onTogglePinnedToc={() => ws.updatePref('pinnedToc', !ws.prefs.pinnedToc)}
                hasCollapsibleSections={collapsibleHeadingIds.length > 0}
                allSectionsCollapsed={allSectionsCollapsed}
                onToggleAllSections={handleToggleAllSections}
                findOpen={previewFindOpen}
                onToggleFind={() => setPreviewFindOpen((open) => !open)}
                stats={ws.ast.stats}
              />
              <div className="flex-1 min-h-0 flex overflow-hidden">
                <div className="flex-1 min-w-0 h-full overflow-hidden">
                  <MarkdownPreview
                    docId={ws.activeDoc?.id}
                    hasDocument={Boolean(ws.activeDoc)}
                    ast={ws.ast}
                    readingWidth={ws.prefs.readingWidth}
                    readerFont={ws.prefs.readerFont}
                    theme={ws.prefs.theme}
                    mermaidPalette={ws.prefs.mermaidPalette}
                    collapsedHeadings={collapsedHeadings}
                    onToggleHeadingCollapse={handleToggleHeadingCollapse}
                    findOpen={previewFindOpen}
                    findQuery={previewFindQuery}
                    onChangeFindQuery={setPreviewFindQuery}
                    onCloseFind={() => setPreviewFindOpen(false)}
                    changedLines={changedLines}
                    activeChangedIndex={activeChangedIdx}
                    activeChangedTrigger={activeChangedTrigger}
                    onToggleTask={ws.handleToggleTask}
                    onInsertStarter={() => ws.handleUpdateContent(STARTER_TEMPLATE)}
                    onCreateDoc={ws.handleCreateDoc}
                    scrollRef={previewScrollRef}
                    onScroll={handlePreviewScroll}
                  />
                </div>
                {ws.prefs.pinnedToc && (
                  <TableOfContentsRail
                    outline={ws.ast.outline}
                    scrollContainerRef={previewScrollRef}
                    onJumpToHeading={handleJumpToHeading}
                    responsiveVisibilityClass={tocVisibilityClass}
                  />
                )}
              </div>
            </section>
          )}
          {ws.effectiveViewMode === 'harness' && (
            <HarnessCockpit
              theme={ws.prefs.theme}
              mermaidPalette={ws.prefs.mermaidPalette}
              externalSource={externalHarnessSource}
              onOpenPlanInEditor={(_title, filename, content) => {
                ws.handleImportFile(filename, content);
                ws.updatePref('viewMode', ws.isNarrow ? 'read' : 'split');
              }}
            />
          )}
        </main>
      </div>

      {diffModalOpen && ws.activeDoc && ws.activeExternalDiff && (
        <ExternalDiffModal
          filename={ws.activeDoc.filename}
          snapshot={ws.activeExternalDiff}
          onRestorePrevious={() => {
            ws.restoreExternalDiff(ws.activeDoc!.id);
            setDiffModalOpen(false);
          }}
          onClose={() => setDiffModalOpen(false)}
        />
      )}

      <CommandPaletteModal
        open={paletteOpen}
        initialMode={paletteMode}
        onClose={() => setPaletteOpen(false)}
        documents={ws.documents}
        activeDocId={ws.activeDoc?.id ?? ''}
        recentFiles={ws.recentFiles}
        scannedEntries={scanner.entries}
        scannedFolders={scanner.folders}
        commands={paletteCommands}
        onSelectDoc={(docId) => {
          ws.setActiveDocId(docId);
          if (ws.effectiveViewMode === 'harness') {
            ws.updatePref('viewMode', ws.isNarrow ? 'read' : 'split');
          }
        }}
        onSelectRecent={handleReopenRecent}
        onSelectScannedEntry={(entry) => void handleOpenScannedEntry(entry)}
      />

      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        onSearch={(q) => scanner.searchContent(q, ws.documents)}
        onSelectMatch={handleSelectSearchMatch}
      />
    </div>
  );
}
