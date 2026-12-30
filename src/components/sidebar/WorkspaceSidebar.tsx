import React, { useMemo, useRef, useState } from 'react';
import {
  FileText,
  FolderOpen,
  FolderSearch,
  ListTree,
  ListX,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { MarkdownDocument, OutlineItem } from '../../engine/types';
import type { ScannedMarkdownEntry, WatchedFolder } from '../../utils/desktopBridge';
import { DocumentListItem } from './DocumentListItem';
import { OutlinePanel } from './OutlinePanel';
import { ScannedFoldersPanel } from './ScannedFoldersPanel';

interface WorkspaceSidebarProps {
  documents: MarkdownDocument[];
  activeDocId: string;
  activeScannedPath: string | null;
  linkedDocIds: Set<string>;
  outline: OutlineItem[];
  desktopMode: boolean;
  scannedFolders: WatchedFolder[];
  scannedEntries: ScannedMarkdownEntry[];
  isScanningFolders: boolean;
  scanFolderError: string | null;
  onClearScanError: () => void;
  onAddDesktopFolder: () => Promise<'added' | 'cancelled' | 'browser'>;
  onAddBrowserFolderFiles: (files: File[]) => Promise<void>;
  onRescanDesktopFolders: () => Promise<void>;
  onRemoveScannedFolder: (rootPath: string) => Promise<void>;
  onOpenScannedEntry: (entry: ScannedMarkdownEntry) => Promise<void>;
  onOpenFolderInHarness: (folder: WatchedFolder) => Promise<void>;
  onSelectDoc: (id: string) => void;
  onCreateDoc: () => void;
  onRenameDoc: (id: string, title: string, filename: string) => void;
  onDeleteDoc: (id: string) => void;
  onClearAllDocs: () => void;
  onImportFile: (filename: string, content: string) => void;
  onOpenLocalFile: () => Promise<'opened' | 'cancelled' | 'fallback'>;
  onJumpToHeading: (item: OutlineItem) => void;
  onResetSamples: () => void;
  onOpenGlobalSearch: () => void;
  onCloseMobile?: () => void;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  documents,
  activeDocId,
  activeScannedPath,
  linkedDocIds,
  outline,
  desktopMode,
  scannedFolders,
  scannedEntries,
  isScanningFolders,
  scanFolderError,
  onClearScanError,
  onAddDesktopFolder,
  onAddBrowserFolderFiles,
  onRescanDesktopFolders,
  onRemoveScannedFolder,
  onOpenScannedEntry,
  onOpenFolderInHarness,
  onSelectDoc,
  onCreateDoc,
  onRenameDoc,
  onDeleteDoc,
  onClearAllDocs,
  onImportFile,
  onOpenLocalFile,
  onJumpToHeading,
  onResetSamples,
  onOpenGlobalSearch,
  onCloseMobile,
}) => {
  const [tab, setTab] = useState<'docs' | 'folders' | 'outline'>('docs');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (doc) =>
        doc.title.toLowerCase().includes(q) ||
        doc.filename.toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q),
    );
  }, [documents, query]);

  const startRename = (doc: MarkdownDocument) => {
    setEditingId(doc.id);
    setDraftTitle(doc.title);
    setConfirmDeleteId(null);
  };

  const commitRename = (doc: MarkdownDocument) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      const slug = trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      onRenameDoc(doc.id, trimmed, `${slug || 'untitled'}.md`);
    }
    setEditingId(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportFile(file.name, text);
    e.target.value = '';
  };

  const handleOpenClick = async () => {
    const result = await onOpenLocalFile();
    if (result === 'fallback') {
      fileInputRef.current?.click();
    } else if (result === 'opened') {
      onCloseMobile?.();
    }
  };

  return (
    <aside
      aria-label="Workspace navigation"
      className="flex flex-col h-full w-[268px] shrink-0 border-r border-[#E5E5E1] dark:border-[#232936] bg-[#F4F4F2] dark:bg-[#12161F]"
    >
      {/* Tab Switcher */}
      <div className="p-3 border-b border-[#E5E5E1] dark:border-[#232936]">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#EAEAE6] dark:bg-[#0E1116]">
          <button
            type="button"
            onClick={() => setTab('docs')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'docs'
                ? 'bg-white dark:bg-[#1C2331] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Docs</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('folders')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'folders'
                ? 'bg-white dark:bg-[#1C2331] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
            }`}
          >
            <FolderSearch className="w-3.5 h-3.5 shrink-0" />
            <span>Folders</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('outline')}
            className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'outline'
                ? 'bg-white dark:bg-[#1C2331] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
            }`}
          >
            <ListTree className="w-3.5 h-3.5 shrink-0" />
            <span>Outline</span>
          </button>
        </div>
      </div>

      {tab === 'docs' ? (
        <>
          {/* Actions + Search */}
          <div className="p-3 space-y-2.5 border-b border-[#E5E5E1] dark:border-[#232936]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCreateDoc}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New document</span>
              </button>
              <button
                type="button"
                onClick={() => void handleOpenClick()}
                aria-label="Open local Markdown file"
                title="Open .md file from disk (auto-saves when supported)"
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#3F3F3C] dark:text-[#CBD5E1] hover:bg-[#FAFAF9] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".md,.markdown,.mdc,.txt"
                data-testid="sidebar-file-input"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8A8A84] dark:text-[#64748B] pointer-events-none" />
              <label htmlFor="sidebar-doc-search" className="sr-only">
                Filter documents
              </label>
              <input
                id="sidebar-doc-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter documents…"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#DCDCD7] dark:border-[#232936] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] placeholder:text-[#8A8A84] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/35"
              />
            </div>
          </div>

          {/* Open list header + quick Clear all */}
          {documents.length > 0 && (
            <div className="px-3 py-1.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#EFEFEB]/60 dark:bg-[#10141C]">
              {confirmClearAll ? (
                <div
                  data-testid="confirm-clear-docs-bar"
                  className="py-0.5 space-y-1.5 text-[11px]"
                >
                  <div className="text-[#141413] dark:text-[#ECEFF4] font-medium leading-snug">
                    Remove all {documents.length} from sidebar?
                    <span className="block text-[10px] font-normal text-[#787872] dark:text-[#7D8590]">
                      Original files on disk stay untouched.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClearAllDocs();
                        setConfirmClearAll(false);
                        setConfirmDeleteId(null);
                        setEditingId(null);
                        setQuery('');
                      }}
                      className="px-2 py-0.5 rounded bg-rose-600 text-white font-medium hover:bg-rose-700 transition-colors"
                    >
                      Clear list
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2 py-0.5 rounded text-[#63635E] dark:text-[#94A3B8] hover:bg-[#E5E5E1] dark:hover:bg-[#1E2532] transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#787872] dark:text-[#7D8590]">
                  <span className="tabular-nums">
                    {documents.length} {documents.length === 1 ? 'open doc' : 'open docs'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearAll(true);
                      setConfirmDeleteId(null);
                    }}
                    aria-label="Clear all open documents from sidebar"
                    title="Remove all open docs from sidebar (files on disk are not deleted)"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[#63635E] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-[#E5E5E1]/80 dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
                  >
                    <ListX className="w-3.5 h-3.5" />
                    <span>Clear all</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Document List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {documents.length === 0 ? (
              <div
                data-testid="sidebar-docs-empty"
                className="px-3 py-10 text-center space-y-2"
              >
                <div className="text-xs font-medium text-[#3F3F3C] dark:text-[#CBD5E1]">
                  No open documents
                </div>
                <p className="text-[11px] leading-relaxed text-[#787872] dark:text-[#7D8590]">
                  Open a file from disk, browse Folders, or start a new document. Clearing never
                  deletes files on disk.
                </p>
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-[#63635E] dark:text-[#94A3B8]">
                No documents match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredDocs.map((doc) => (
                <DocumentListItem
                  key={doc.id}
                  doc={doc}
                  isActive={doc.id === activeDocId}
                  isDiskLinked={linkedDocIds.has(doc.id)}
                  isEditing={editingId === doc.id}
                  draftTitle={draftTitle}
                  isConfirmingDelete={confirmDeleteId === doc.id}
                  canDelete={true}
                  onSelect={() => {
                    onSelectDoc(doc.id);
                    onCloseMobile?.();
                  }}
                  onStartRename={() => startRename(doc)}
                  onChangeDraftTitle={setDraftTitle}
                  onCommitRename={() => commitRename(doc)}
                  onCancelRename={() => setEditingId(null)}
                  onToggleDeleteConfirm={() => {
                    setConfirmClearAll(false);
                    setConfirmDeleteId(confirmDeleteId === doc.id ? null : doc.id);
                  }}
                  onConfirmDelete={() => {
                    onDeleteDoc(doc.id);
                    setConfirmDeleteId(null);
                  }}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                />
              ))
            )}
          </div>

          <div className="p-3 border-t border-[#E5E5E1] dark:border-[#232936] flex items-center justify-between text-[11px] text-[#787872] dark:text-[#7D8590]">
            <span className="tabular-nums">
              {documents.length} {documents.length === 1 ? 'doc' : 'docs'} in sidebar
            </span>
            <button
              type="button"
              onClick={() => {
                setConfirmClearAll(false);
                onResetSamples();
              }}
              className="inline-flex items-center gap-1 hover:text-[#141413] dark:hover:text-[#ECEFF4] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restore samples</span>
            </button>
          </div>
        </>
      ) : tab === 'folders' ? (
        <ScannedFoldersPanel
          desktopMode={desktopMode}
          folders={scannedFolders}
          entries={scannedEntries}
          activeFilePath={activeScannedPath}
          isScanning={isScanningFolders}
          scanError={scanFolderError}
          onClearError={onClearScanError}
          onAddDesktopFolder={onAddDesktopFolder}
          onAddBrowserFolderFiles={onAddBrowserFolderFiles}
          onRescanDesktop={onRescanDesktopFolders}
          onRemoveFolder={onRemoveScannedFolder}
          onOpenEntry={async (entry) => {
            await onOpenScannedEntry(entry);
            onCloseMobile?.();
          }}
          onOpenFolderInHarness={async (folder) => {
            await onOpenFolderInHarness(folder);
            onCloseMobile?.();
          }}
          onOpenGlobalSearch={onOpenGlobalSearch}
        />
      ) : (
        <OutlinePanel
          outline={outline}
          onJumpToHeading={onJumpToHeading}
          onCloseMobile={onCloseMobile}
        />
      )}
    </aside>
  );
};
