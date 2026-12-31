import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

interface PreviewFindBarProps {
  query: string;
  matchCount: number;
  activeIndex: number;
  onChangeQuery: (value: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export const PreviewFindBar: React.FC<PreviewFindBarProps> = ({
  query,
  matchCount,
  activeIndex,
  onChangeQuery,
  onPrev,
  onNext,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) onPrev();
      else onNext();
    }
  };

  return (
    <div
      role="search"
      aria-label="Find in preview"
      data-testid="preview-find-bar"
      className="no-print absolute top-3 right-5 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#DCDCD7] dark:border-[#2A3346] bg-white/95 dark:bg-[#141923]/95 shadow-lg backdrop-blur-xs"
    >
      <Search className="w-3.5 h-3.5 text-[#787872] dark:text-[#94A3B8] shrink-0" />
      <label htmlFor="preview-find-input" className="sr-only">
        Find in document preview
      </label>
      <input
        id="preview-find-input"
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onChangeQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Find in preview…"
        className="w-44 sm:w-52 bg-transparent text-xs text-[#141413] dark:text-[#F8FAFC] placeholder:text-[#8A8A84] dark:placeholder:text-[#64748B] focus:outline-none"
      />
      <span
        data-testid="preview-find-count"
        className="min-w-[42px] text-right font-mono text-[11px] tabular-nums text-[#63635E] dark:text-[#94A3B8]"
      >
        {query.trim()
          ? matchCount > 0
            ? `${activeIndex + 1} / ${matchCount}`
            : '0 / 0'
          : ''}
      </span>
      <button
        type="button"
        onClick={onPrev}
        disabled={matchCount === 0}
        aria-label="Previous match"
        title="Previous match (Shift+Enter)"
        className="p-1 rounded text-[#474744] dark:text-[#CBD5E1] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] disabled:opacity-35 transition-colors"
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={matchCount === 0}
        aria-label="Next match"
        title="Next match (Enter)"
        className="p-1 rounded text-[#474744] dark:text-[#CBD5E1] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] disabled:opacity-35 transition-colors"
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close preview find"
        title="Close (Esc)"
        className="p-1 rounded text-[#474744] dark:text-[#CBD5E1] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
