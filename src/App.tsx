import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { loadWorkspaceAuto } from '../harness/src/browser';
import { STARTER_TEMPLATE } from './data/seedDocuments';
import { TopBar } from './components/layout/TopBar';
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
import type { LoadedHarnessSource } from './utils/harnessBrowserBridge';
import { SPLIT_BOUNDS } from './utils/storageBarricade';

export default function App() {
  const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const [externalHarnessSource, setExternalHarnessSource] =
    useState<LoadedHarnessSource | null>(null);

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
    onImportFile: ws.handleImportFile,
    onOpenLocalFile: ws.handleOpenLocalFile,
    onJumpToHeading: ws.handleJumpToHeading,
    onResetSamples: ws.handleResetSamples,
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
        filename={ws.activeDoc?.filename ?? 'untitled.md'}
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
                stats={ws.ast.stats}
              />
              <div className="flex-1 min-h-0 flex overflow-hidden">
                <div className="flex-1 min-w-0 h-full overflow-hidden">
                  <MarkdownPreview
                    ast={ws.ast}
                    readingWidth={ws.prefs.readingWidth}
                    readerFont={ws.prefs.readerFont}
                    theme={ws.prefs.theme}
                    mermaidPalette={ws.prefs.mermaidPalette}
                    onToggleTask={ws.handleToggleTask}
                    onInsertStarter={() => ws.handleUpdateContent(STARTER_TEMPLATE)}
                    scrollRef={previewScrollRef}
                    onScroll={handlePreviewScroll}
                  />
                </div>
                {ws.prefs.pinnedToc && (
                  <TableOfContentsRail
                    outline={ws.ast.outline}
                    scrollContainerRef={previewScrollRef}
                    onJumpToHeading={ws.handleJumpToHeading}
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
    </div>
  );
}
