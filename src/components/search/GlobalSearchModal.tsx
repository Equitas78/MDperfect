import React, { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Search, X } from 'lucide-react';
import type { ContentSearchMatch } from '../../utils/folderSearch';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSearch: (query: string) => Promise<ContentSearchMatch[]>;
  onSelectMatch: (match: ContentSearchMatch) => Promise<void>;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  onSearch,
  onSelectMatch,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ContentSearchMatch[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 10);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setIsSearching(false);
      setSelectedIndex(0);
      return;
    }

    const reqId = ++requestIdRef.current;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      void onSearch(trimmed)
        .then((matches) => {
          if (requestIdRef.current !== reqId) return;
          setResults(matches);
          setSelectedIndex(0);
        })
        .finally(() => {
          if (requestIdRef.current === reqId) {
            setIsSearching(false);
          }
        });
    }, 150);

    return () => window.clearTimeout(timer);
  }, [open, query, onSearch]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown' && results.length > 0) {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % results.length);
      return;
    }
    if (e.key === 'ArrowUp' && results.length > 0) {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
      return;
    }
    if (e.key === 'Enter' && results[selectedIndex]) {
      e.preventDefault();
      void onSelectMatch(results[selectedIndex]).then(() => onClose());
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search across all documents and scanned folders"
      data-testid="global-search-modal"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[72vh] flex flex-col rounded-xl border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#111620] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E5E5E1] dark:border-[#232936]">
          {isSearching ? (
            <Loader2 className="w-4 h-4 text-[#2563EB] animate-spin shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-[#63635E] dark:text-[#94A3B8] shrink-0" />
          )}
          <label htmlFor="global-content-search-input" className="sr-only">
            Search text across all scanned folders and open documents
          </label>
          <input
            ref={inputRef}
            id="global-content-search-input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search text across all scanned folders and open docs…"
            className="flex-1 bg-transparent text-sm text-[#141413] dark:text-[#F8FAFC] placeholder:text-[#8A8A84] dark:placeholder:text-[#64748B] focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded border border-[#DCDCD7] dark:border-[#2A3346] text-[#63635E] dark:text-[#94A3B8]">
            Esc
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close global search"
            className="p-1 rounded-md text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2635] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#EFEFEB] dark:divide-[#1B2230]">
          {query.trim().length < 2 ? (
            <div className="px-5 py-10 text-center text-xs text-[#63635E] dark:text-[#94A3B8]">
              Type at least 2 characters to search file contents across your watched folders and open documents.
            </div>
          ) : results.length === 0 && !isSearching ? (
            <div className="px-5 py-10 text-center text-xs text-[#63635E] dark:text-[#94A3B8]">
              No content matches found for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            results.map((match, idx) => {
              const before = match.lineText.slice(0, match.matchStart);
              const hit = match.lineText.slice(match.matchStart, match.matchEnd);
              const after = match.lineText.slice(match.matchEnd);
              const isSelected = idx === selectedIndex;

              return (
                <button
                  key={`${match.path}:${match.lineNumber}:${idx}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    void onSelectMatch(match).then(() => onClose());
                  }}
                  className={`w-full px-4 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-[#EFF6FF] dark:bg-[#192438]'
                      : 'hover:bg-[#F7F7F5] dark:hover:bg-[#161C27]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-[#63635E] dark:text-[#94A3B8] shrink-0" />
                      <span className="font-medium text-[#141413] dark:text-[#F8FAFC] truncate">
                        {match.filename}
                      </span>
                      <span className="text-[11px] text-[#787872] dark:text-[#7D8590] truncate">
                        {match.rootName} / {match.relativePath}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[#2563EB] dark:text-[#60A5FA] shrink-0">
                      L{match.lineNumber}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11.5px] text-[#3F3F3C] dark:text-[#CBD5E1] truncate">
                    {before}
                    <mark className="bg-amber-200/90 dark:bg-amber-400/30 text-[#141413] dark:text-[#FEF08A] rounded-xs px-0.5">
                      {hit}
                    </mark>
                    {after}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] flex items-center justify-between text-[11px] text-[#63635E] dark:text-[#94A3B8]">
          <span className="tabular-nums">
            {results.length > 0 ? `${results.length} matches` : 'Full-text search'}
          </span>
          <span>↑↓ navigate · Enter jump to line</span>
        </div>
      </div>
    </div>
  );
};
