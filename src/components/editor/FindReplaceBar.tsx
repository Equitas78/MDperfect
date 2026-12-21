import React from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

interface FindReplaceBarProps {
  findQuery: string;
  replaceQuery: string;
  matchCount: number;
  activeMatchIdx: number;
  onChangeFind: (value: string) => void;
  onChangeReplace: (value: string) => void;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}

export const FindReplaceBar: React.FC<FindReplaceBarProps> = ({
  findQuery,
  replaceQuery,
  matchCount,
  activeMatchIdx,
  onChangeFind,
  onChangeReplace,
  onPrevMatch,
  onNextMatch,
  onReplaceAll,
  onClose,
}) => {
  return (
    <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] text-xs">
      <div className="flex items-center gap-1.5">
        <label htmlFor="editor-find-input" className="sr-only">
          Find text
        </label>
        <input
          id="editor-find-input"
          type="text"
          value={findQuery}
          onChange={(e) => onChangeFind(e.target.value)}
          placeholder="Find…"
          className="w-36 sm:w-44 px-2.5 py-1 rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
        />
        <span className="font-mono tabular-nums text-[11px] text-[#63635E] dark:text-[#94A3B8] min-w-[54px] text-center">
          {findQuery
            ? matchCount > 0
              ? `${Math.min(activeMatchIdx + 1, matchCount)} / ${matchCount}`
              : '0 / 0'
            : '—'}
        </span>
        <button
          type="button"
          onClick={onPrevMatch}
          aria-label="Previous match"
          disabled={matchCount === 0}
          className="p-1 rounded hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] disabled:opacity-40"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onNextMatch}
          aria-label="Next match"
          disabled={matchCount === 0}
          className="p-1 rounded hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] disabled:opacity-40"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <label htmlFor="editor-replace-input" className="sr-only">
          Replace with
        </label>
        <input
          id="editor-replace-input"
          type="text"
          value={replaceQuery}
          onChange={(e) => onChangeReplace(e.target.value)}
          placeholder="Replace with…"
          className="w-32 sm:w-40 px-2.5 py-1 rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
        />
        <button
          type="button"
          onClick={onReplaceAll}
          disabled={!findQuery || matchCount === 0}
          className="px-2.5 py-1 rounded-md bg-[#141413] text-white dark:bg-[#ECEFF4] dark:text-[#0E1116] font-medium hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          Replace all
        </button>
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Close find and replace"
        className="ml-auto p-1 rounded hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] text-[#63635E] dark:text-[#94A3B8]"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
