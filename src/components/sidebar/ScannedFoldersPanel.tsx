import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSearch,
  FileText,
  Folder,
  FolderPlus,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { ScannedMarkdownEntry, WatchedFolder } from '../../utils/desktopBridge';
import {
  buildFolderTree,
  groupAndFilterScannedEntries,
  type FolderTreeNode,
} from '../../utils/folderTree';

interface ScannedFoldersPanelProps {
  desktopMode: boolean;
  folders: WatchedFolder[];
  entries: ScannedMarkdownEntry[];
  activeFilePath: string | null;
  isScanning: boolean;
  scanError: string | null;
  onClearError: () => void;
  onAddDesktopFolder: () => Promise<'added' | 'cancelled' | 'browser'>;
  onAddBrowserFolderFiles: (files: File[]) => Promise<void>;
  onRescanDesktop: () => Promise<void>;
  onRemoveFolder: (rootPath: string) => Promise<void>;
  onOpenEntry: (entry: ScannedMarkdownEntry) => Promise<void>;
  onOpenFolderInHarness: (folder: WatchedFolder) => Promise<void>;
  onOpenGlobalSearch: () => void;
}

const TreeNodeView: React.FC<{
  node: FolderTreeNode;
  depth: number;
  activeFilePath: string | null;
  expandedDirs: Set<string>;
  forceExpand: boolean;
  onToggleDir: (key: string) => void;
  onOpenEntry: (entry: ScannedMarkdownEntry) => Promise<void>;
}> = ({ node, depth, activeFilePath, expandedDirs, forceExpand, onToggleDir, onOpenEntry }) => {
  const paddingLeft = 10 + depth * 12;

  if (node.kind === 'dir') {
    const isExpanded = forceExpand || expandedDirs.has(node.fullKey);
    return (
      <div>
        <button
          type="button"
          onClick={() => onToggleDir(node.fullKey)}
          aria-expanded={isExpanded}
          style={{ paddingLeft }}
          className="w-full pr-2 py-1 flex items-center gap-1.5 text-left text-[11px] font-medium text-[#52524E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E] rounded transition-colors"
        >
          {isExpanded ? (
            <ChevronDown className="w-3 h-3 shrink-0 opacity-75" />
          ) : (
            <ChevronRight className="w-3 h-3 shrink-0 opacity-75" />
          )}
          <Folder className="w-3 h-3 shrink-0 opacity-75" />
          <span className="truncate">{node.name}</span>
        </button>
        {isExpanded &&
          node.children?.map((child) => (
            <TreeNodeView
              key={child.fullKey}
              node={child}
              depth={depth + 1}
              activeFilePath={activeFilePath}
              expandedDirs={expandedDirs}
              forceExpand={forceExpand}
              onToggleDir={onToggleDir}
              onOpenEntry={onOpenEntry}
            />
          ))}
      </div>
    );
  }

  const entry = node.entry!;
  const isActive = activeFilePath === entry.path;

  return (
    <button
      type="button"
      onClick={() => void onOpenEntry(entry)}
      style={{ paddingLeft: paddingLeft + 6 }}
      title={entry.relativePath}
      className={`w-full pr-2 py-1.5 flex items-center gap-1.5 text-left text-xs rounded transition-colors ${
        isActive
          ? 'bg-white dark:bg-[#1C2331] text-[#1D4ED8] dark:text-[#93C5FD] font-medium shadow-xs'
          : 'text-[#2B2B28] dark:text-[#CBD5E1] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E]'
      }`}
    >
      <FileText className="w-3 h-3 shrink-0 opacity-70" />
      <span className="truncate flex-1">{node.name}</span>
      {entry.extension === 'mdc' && (
        <span className="text-[10px] font-mono text-[#787872] dark:text-[#7D8590] shrink-0">
          mdc
        </span>
      )}
    </button>
  );
};

export const ScannedFoldersPanel: React.FC<ScannedFoldersPanelProps> = ({
  desktopMode,
  folders,
  entries,
  activeFilePath,
  isScanning,
  scanError,
  onClearError,
  onAddDesktopFolder,
  onAddBrowserFolderFiles,
  onRescanDesktop,
  onRemoveFolder,
  onOpenEntry,
  onOpenFolderInHarness,
  onOpenGlobalSearch,
}) => {
  const [query, setQuery] = useState('');
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() => new Set());
  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const isFiltering = query.trim().length > 0;

  const groups = useMemo(
    () => groupAndFilterScannedEntries(folders, entries, query),
    [folders, entries, query],
  );

  const toggleDir = (key: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleAddClick = () => {
    if (!desktopMode) {
      dirInputRef.current?.click();
      return;
    }
    void onAddDesktopFolder().then((res) => {
      if (res === 'browser') {
        dirInputRef.current?.click();
      }
    });
  };

  const handleBrowserDirChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Snapshot live FileList before resetting input value
    const fileArray = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileArray.length === 0) return;
    void onAddBrowserFolderFiles(fileArray);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0" data-testid="scanned-folders-panel">
      <input
        ref={dirInputRef}
        type="file"
        multiple
        webkitdirectory=""
        data-testid="sidebar-folder-input"
        onChange={handleBrowserDirChange}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Action Bar + Search */}
      <div className="p-3 space-y-2.5 border-b border-[#E5E5E1] dark:border-[#232936]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isScanning}
            onClick={handleAddClick}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {isScanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderPlus className="w-3.5 h-3.5" />
            )}
            <span>{isScanning ? 'Scanning…' : 'Scan folder'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenGlobalSearch}
            aria-label="Search inside all scanned files"
            title="Full-text search inside files (Ctrl+Shift+F)"
            className="p-1.5 rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#3F3F3C] dark:text-[#CBD5E1] hover:bg-[#FAFAF9] dark:hover:bg-[#1E2532] transition-colors shrink-0"
          >
            <FileSearch className="w-3.5 h-3.5" />
          </button>

          {desktopMode && folders.length > 0 && (
            <button
              type="button"
              onClick={() => void onRescanDesktop()}
              aria-label="Rescan watched folders"
              title="Rescan all watched Windows folders"
              className="p-1.5 rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#3F3F3C] dark:text-[#CBD5E1] hover:bg-[#FAFAF9] dark:hover:bg-[#1E2532] transition-colors shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8A8A84] dark:text-[#64748B] pointer-events-none" />
          <label htmlFor="sidebar-folder-search" className="sr-only">
            Filter scanned Markdown files
          </label>
          <input
            id="sidebar-folder-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter scanned .md files…"
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#DCDCD7] dark:border-[#232936] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] placeholder:text-[#8A8A84] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/35"
          />
        </div>
      </div>

      {scanError && (
        <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span className="truncate">{scanError}</span>
          <button type="button" onClick={onClearError} className="underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Folder Tree List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {folders.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-2">
            <p className="text-xs font-medium text-[#141413] dark:text-[#ECEFF4]">
              No folders scanned yet
            </p>
            <p className="text-[11px] text-[#63635E] dark:text-[#94A3B8] leading-relaxed">
              Add any project, docs, or <code className="font-mono">.cursor/skills</code> folder to recursively scan all <code className="font-mono">.md</code> and <code className="font-mono">.mdc</code> files.
            </p>
          </div>
        ) : (
          groups.map(({ folder, entries: groupEntries, hasHarnessOrSkills }) => {
            const rootKey = `root:${folder.path}`;
            const isRootExpanded =
              (isFiltering && groupEntries.length > 0) || expandedDirs.has(rootKey);
            const treeNodes = buildFolderTree(groupEntries);

            return (
              <div key={folder.path} className="space-y-0.5">
                <div className="flex items-center gap-1 px-1.5 py-1 rounded-md hover:bg-[#EAEAE6]/70 dark:hover:bg-[#1A212E]/70 group">
                  <button
                    type="button"
                    onClick={() => toggleDir(rootKey)}
                    aria-expanded={isRootExpanded}
                    className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                    title={folder.path}
                  >
                    {isRootExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#63635E] dark:text-[#94A3B8] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#63635E] dark:text-[#94A3B8] shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-[#141413] dark:text-[#F8FAFC] truncate">
                      {folder.name}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[#787872] dark:text-[#7D8590] shrink-0">
                      {groupEntries.length}
                    </span>
                  </button>

                  {hasHarnessOrSkills && (
                    <button
                      type="button"
                      onClick={() => void onOpenFolderInHarness(folder)}
                      aria-label={`Inspect ${folder.name} in Harness`}
                      title="Open folder in Harness Cockpit"
                      className="p-1 rounded text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#2563EB]/10 transition-colors shrink-0"
                    >
                      <Layers className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void onRemoveFolder(folder.path)}
                    aria-label={`Remove watched folder ${folder.name}`}
                    title="Remove folder"
                    className="p-1 rounded text-[#787872] dark:text-[#7D8590] hover:text-rose-600 dark:hover:text-rose-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                {isRootExpanded && (
                  <div className="space-y-0.5">
                    {treeNodes.length === 0 ? (
                      <div className="pl-6 py-1 text-[11px] text-[#787872] dark:text-[#7D8590]">
                        No matching files
                      </div>
                    ) : (
                      treeNodes.map((node) => (
                        <TreeNodeView
                          key={node.fullKey}
                          node={node}
                          depth={0}
                          activeFilePath={activeFilePath}
                          expandedDirs={expandedDirs}
                          forceExpand={isFiltering}
                          onToggleDir={toggleDir}
                          onOpenEntry={onOpenEntry}
                        />
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer summary */}
      <div className="p-3 border-t border-[#E5E5E1] dark:border-[#232936] flex items-center justify-between text-[11px] text-[#787872] dark:text-[#7D8590] tabular-nums">
        <span>
          {folders.length} {folders.length === 1 ? 'folder' : 'folders'} · {entries.length} files
        </span>
        <span className="font-mono">{desktopMode ? 'MD-Perfect.exe' : 'Local scan'}</span>
      </div>
    </div>
  );
};
