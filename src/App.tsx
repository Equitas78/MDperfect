import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { loadWorkspaceAuto } from '../harness/src/browser';
import { STARTER_TEMPLATE } from './data/seedDocuments';
import { TopBar } from './components/layout/TopBar';
import { DocumentTabsBar } from './components/layout/DocumentTabsBar';
import { ExternalDiffModal, ExternalUpdateBanner } from './components/diff/ExternalChangeDiff';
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
import { getCollapsibleSectionHeadingIds } from './utils/sectionCollapse';
import { SPLIT_BOUNDS } from './utils/storageBarricade';

export default function App() {
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const [externalHarnessSource, setExternalHarnessSource] =
    useState<LoadedHarnessSource | null>(null);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [diffModalOpen, setDiffModalOpen] = useState(false);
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

  // Reset collapsed heading state and diff modal when switching active document
  useEffect(() => {
    setCollapsedHeadings(new Set());
    setDiffModalOpen(false);
  }, [ws.activeDoc?.id]);

  // Global Ctrl+Shift+F / Cmd+Shift+F shortcut for full-text search across folders & docs
  useEffect(() => {
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setGlobalSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, []);

  const collapsibleHeadingIds = useMemo(
    () => getCollapsibleSectionHeadingIds(ws.ast.blocks),
    [ws.ast.blocks],
  );

  const allSectionsCollapsed =
    collapsibleHeadingIds.length > 0 &&
    collapsibleHeadingIds.every((id) => collapsedHeadings.has(id));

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
    onOpenScannedEntry: async (entry: (typeof scanner.entries)[number]) => {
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
    onClearAllDocs: ws.handleClearAllDocs,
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

      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        onSearch={(q) => scanner.searchContent(q, ws.documents)}
        onSelectMatch={handleSelectSearchMatch}
      />
    </div>
  );
}
