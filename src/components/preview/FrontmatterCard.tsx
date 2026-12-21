import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileSliders } from 'lucide-react';
import type { FrontmatterEntry } from '../../engine/types';

interface FrontmatterCardProps {
  entries: FrontmatterEntry[];
}

function formatPropertyLabel(key: string): string {
  return key.replace(/[-_]+/g, ' ');
}

export const FrontmatterCard: React.FC<FrontmatterCardProps> = ({ entries }) => {
  const [expanded, setExpanded] = useState(true);

  if (entries.length === 0) return null;

  return (
    <section
      aria-label="Document properties"
      data-testid="frontmatter-card"
      className="mb-8 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] overflow-hidden font-sans"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-2.5 text-xs font-medium text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EFEFEB]/70 dark:hover:bg-[#1A212E]/70 transition-colors"
      >
        <span className="inline-flex items-center gap-2">
          <FileSliders className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
          <span className="text-[#141413] dark:text-[#ECEFF4] font-semibold">Properties</span>
          <span className="font-mono tabular-nums text-[11px] text-[#787872] dark:text-[#7D8590]">
            {entries.length}
          </span>
        </span>
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        )}
      </button>

      {expanded && (
        <dl className="px-4 pb-3.5 pt-2.5 border-t border-[#E5E5E1]/80 dark:border-[#232936] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-xs">
          {entries.map((entry) => {
            const items = Array.isArray(entry.value) ? entry.value : null;
            return (
              <div
                key={entry.key}
                className={items ? 'sm:col-span-2 lg:col-span-3' : 'min-w-0'}
              >
                <dt className="text-[11px] font-medium capitalize text-[#787872] dark:text-[#7D8590] mb-1">
                  {formatPropertyLabel(entry.key)}
                </dt>
                <dd className="text-[#141413] dark:text-[#ECEFF4] font-medium break-words">
                  {items ? (
                    <div className="flex flex-wrap gap-1.5">
                      {items.map((item) => (
                        <span
                          key={item}
                          className="inline-block px-2 py-0.5 rounded-md font-mono text-[11px] font-normal bg-[#EAEAE6] dark:bg-[#1D2534] text-[#3F3F3C] dark:text-[#CBD5E1]"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span>{entry.value || '—'}</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
};
