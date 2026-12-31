import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Command,
  FileText,
  FolderSearch,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import type { MarkdownDocument } from '../../engine/types';
import type { ScannedMarkdownEntry, WatchedFolder } from '../../utils/desktopBridge';
import { normalizePathKey } from '../../utils/documentSync';
import { deriveRepoGroupName, type RecentFileEntry } from '../../utils/workspaceGroups';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords?: string[];
  run: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  initialMode?: 'all' | 'commands';
  onClose: () => void;
  documents: MarkdownDocument[];
  activeDocId: string;
  recentFiles: RecentFileEntry[];
  scannedEntries: ScannedMarkdownEntry[];
  scannedFolders: WatchedFolder[];
  commands: PaletteCommand[];
  onSelectDoc: (docId: string) => void;
  onSelectRecent: (entry: RecentFileEntry) => void;
  onSelectScannedEntry: (entry: ScannedMarkdownEntry) => void;
}

type PaletteItem =
  | {
      key: string;
      kind: 'doc';
      title: string;
      subtitle: string;
      badge: string;
      isActive?: boolean;
      searchText: string;
      docId: string;
    }
  | {
      key: string;
      kind: 'recent';
      title: string;
      subtitle: string;
      badge: string;
      searchText: string;
      entry: RecentFileEntry;
    }
  | {
      key: string;
      kind: 'scanned';
      title: string;
      subtitle: string;
      badge: string;
      searchText: string;
      entry: ScannedMarkdownEntry;
    }
  | {
      key: string;
      kind: 'command';
      title: string;
      subtitle: string;
      badge: string;
      shortcut?: string;
      searchText: string;
      command: PaletteCommand;
    };

function matchesTokens(haystack: string, query: string): boolean {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const lower = haystack.toLowerCase();
  return tokens.every((tok) => lower.includes(tok));
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  initialMode = 'all',
  onClose,
  documents,
  activeDocId,
  recentFiles,
  scannedEntries,
  scannedFolders,
  commands,
  onSelectDoc,
  onSelectRecent,
  onSelectScannedEntry,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [rawQuery, setRawQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setRawQuery(initialMode === 'commands' ? '>' : '');
    setActiveIndex(0);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }, [open, initialMode]);

  const commandOnly = rawQuery.trimStart().startsWith('>');
  const searchQuery = commandOnly ? rawQuery.trimStart().slice(1).trim() : rawQuery.trim();

  const items = useMemo<PaletteItem[]>(() => {
    const out: PaletteItem[] = [];

    if (!commandOnly) {
      const openPathKeys = new Set<string>();
      const openDocIds = new Set<string>();

      for (const doc of documents) {
        openDocIds.add(doc.id);
        if (doc.sourcePath) openPathKeys.add(normalizePathKey(doc.sourcePath));
        const repoLabel = deriveRepoGroupName(doc.sourcePath, scannedFolders);
        const searchText = `${doc.title} ${doc.filename} ${repoLabel} ${doc.sourcePath ?? ''}`;
        if (!matchesTokens(searchText, searchQuery)) continue;
        out.push({
          key: `doc-${doc.id}`,
          kind: 'doc',
          title: doc.title,
          subtitle: doc.filename,
          badge: repoLabel,
          isActive: doc.id === activeDocId,
          searchText,
          docId: doc.id,
        });
      }

      for (const recent of recentFiles) {
        const pathKey = recent.sourcePath ? normalizePathKey(recent.sourcePath) : null;
        if (openDocIds.has(recent.id) || (pathKey && openPathKeys.has(pathKey))) continue;
        const searchText = `${recent.title} ${recent.filename} ${recent.repoLabel} ${recent.sourcePath ?? ''} recent`;
        if (!matchesTokens(searchText, searchQuery)) continue;
        out.push({
          key: `recent-${recent.id}-${recent.sourcePath ?? ''}`,
          kind: 'recent',
          title: recent.title,
          subtitle: recent.filename,
          badge: `Recent · ${recent.repoLabel}`,
          searchText,
          entry: recent,
        });
      }

      let scannedAdded = 0;
      for (const entry of scannedEntries) {
        if (scannedAdded >= 25) break;
        if (openPathKeys.has(normalizePathKey(entry.path))) continue;
        const searchText = `${entry.filename} ${entry.relativePath} ${entry.rootName}`;
        if (!matchesTokens(searchText, searchQuery)) continue;
        out.push({
          key: `scan-${entry.path}`,
          kind: 'scanned',
          title: entry.filename,
          subtitle: entry.relativePath,
          badge: entry.rootName,
          searchText,
          entry,
        });
        scannedAdded += 1;
      }
    }

    for (const cmd of commands) {
      const searchText = `${cmd.label} ${cmd.category} ${(cmd.keywords ?? []).join(' ')}`;
      if (!matchesTokens(searchText, searchQuery)) continue;
      out.push({
        key: `cmd-${cmd.id}`,
        kind: 'command',
        title: cmd.label,
        subtitle: cmd.category,
        badge: 'Command',
        shortcut: cmd.shortcut,
        searchText,
        command: cmd,
      });
    }

    return out.slice(0, 60);
  }, [
    commandOnly,
    documents,
    activeDocId,
    recentFiles,
    scannedEntries,
    scannedFolders,
    commands,
    searchQuery,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [rawQuery]);

  if (!open) return null;

  const executeItem = (item: PaletteItem) => {
    onClose();
    if (item.kind === 'doc') {
      onSelectDoc(item.docId);
    } else if (item.kind === 'recent') {
      onSelectRecent(item.entry);
    } else if (item.kind === 'scanned') {
      onSelectScannedEntry(item.entry);
    } else {
      item.command.run();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev + 1) % items.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      }
    } else if (e.key === 'Enter') {
      const selected = items[activeIndex];
      if (selected) {
        e.preventDefault();
        executeItem(selected);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      data-testid="command-palette-modal"
      className="no-print fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-xl max-h-[72vh] flex flex-col rounded-xl border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#111620] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#FAFAF9] dark:bg-[#141820]">
          {commandOnly ? (
            <Terminal className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-[#63635E] dark:text-[#94A3B8] shrink-0" />
          )}
          <label htmlFor="command-palette-input" className="sr-only">
            Quick open files or run commands
          </label>
          <input
            id="command-palette-input"
            ref={inputRef}
            type="text"
            value={rawQuery}
            onChange={(e) => setRawQuery(e.target.value)}
            placeholder="Jump to open doc, recent file, or type > for commands…"
            className="flex-1 bg-transparent text-sm text-[#141413] dark:text-[#F8FAFC] placeholder:text-[#8A8A84] dark:placeholder:text-[#64748B] focus:outline-none"
          />
          {rawQuery && (
            <button
              type="button"
              onClick={() => setRawQuery('')}
              aria-label="Clear palette query"
              className="p-1 rounded text-[#8A8A84] hover:text-[#141413] dark:hover:text-[#F8FAFC]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Results */}
        <div
          role="listbox"
          aria-label="Command palette results"
          className="flex-1 overflow-y-auto py-1.5"
        >
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[#787872] dark:text-[#7D8590]">
              No matching files or commands for &ldquo;{rawQuery}&rdquo;.
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-3 transition-colors ${
                    selected
                      ? 'bg-[#EEF4FF] dark:bg-[#1B2840] text-[#141413] dark:text-[#F8FAFC]'
                      : 'text-[#2B2B28] dark:text-[#CBD5E1] hover:bg-[#F4F4F2] dark:hover:bg-[#161C27]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0 text-[#63635E] dark:text-[#94A3B8]">
                      {item.kind === 'doc' && <FileText className="w-4 h-4" />}
                      {item.kind === 'recent' && <Clock className="w-4 h-4" />}
                      {item.kind === 'scanned' && <FolderSearch className="w-4 h-4" />}
                      {item.kind === 'command' && (
                        <Command className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA]" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13px] font-medium truncate">{item.title}</span>
                        {item.kind === 'doc' && item.isActive && (
                          <span className="text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#787872] dark:text-[#7D8590] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10.5px] font-medium text-[#787872] dark:text-[#94A3B8] max-w-[140px] truncate">
                      {item.badge}
                    </span>
                    {item.kind === 'command' && item.shortcut && (
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-[#DCDCD7] dark:border-[#2A3346] bg-[#F7F7F5] dark:bg-[#0E1116] text-[#63635E] dark:text-[#94A3B8]">
                        {item.shortcut}
                      </kbd>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-3.5 py-2 border-t border-[#E5E5E1] dark:border-[#232936] bg-[#FAFAF9] dark:bg-[#141820] flex items-center justify-between text-[11px] text-[#787872] dark:text-[#7D8590]">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>Enter Open</span>
            <span>&gt; Commands</span>
          </div>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
};
