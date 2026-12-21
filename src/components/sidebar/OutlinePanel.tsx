import React from 'react';
import type { OutlineItem } from '../../engine/types';

interface OutlinePanelProps {
  outline: OutlineItem[];
  onJumpToHeading: (item: OutlineItem) => void;
  onCloseMobile?: () => void;
}

export const OutlinePanel: React.FC<OutlinePanelProps> = ({
  outline,
  onJumpToHeading,
  onCloseMobile,
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-3">
      {outline.length === 0 ? (
        <div className="px-2 py-10 text-center text-xs text-[#63635E] dark:text-[#94A3B8]">
          Add Markdown headings (<code className="font-mono">#</code>,{' '}
          <code className="font-mono">##</code>) to populate the document outline.
        </div>
      ) : (
        <nav aria-label="Document outline" className="space-y-0.5">
          {outline.map((item) => {
            const indent = Math.max(0, item.level - 1) * 12;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onJumpToHeading(item);
                  onCloseMobile?.();
                }}
                style={{ paddingLeft: `${8 + indent}px` }}
                className="w-full text-left pr-2 py-1.5 rounded-md text-xs text-[#3F3F3C] dark:text-[#CBD5E1] hover:text-[#141413] dark:hover:text-[#F8FAFC] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E] transition-colors flex items-baseline justify-between gap-2"
              >
                <span className={`truncate ${item.level === 1 ? 'font-semibold' : 'font-normal'}`}>
                  {item.text}
                </span>
                <span className="font-mono tabular-nums text-[10px] text-[#9B9B94] dark:text-[#556075] shrink-0">
                  L{item.line}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
};
