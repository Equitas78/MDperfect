import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, RotateCcw, Search, X } from 'lucide-react';
import type { InlineNode, TableAlignment } from '../../engine/types';
import {
  cycleTableSort,
  extractInlinePlainText,
  filterAndSortTableRows,
  type TableSortState,
} from '../../utils/tableTransform';
import { renderInlines } from './InlineRenderer';

interface TableBlockProps {
  blockKey: string;
  line: number;
  alignments: TableAlignment[];
  headers: InlineNode[][];
  rows: InlineNode[][][];
  wideBreakout: boolean;
}

export const TableBlock: React.FC<TableBlockProps> = ({
  blockKey,
  line,
  alignments,
  headers,
  rows,
  wideBreakout,
}) => {
  const [sort, setSort] = useState<TableSortState | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [filterColumn, setFilterColumn] = useState<number | 'all'>('all');

  const headerLabels = useMemo(
    () =>
      headers.map((cell, idx) => {
        const text = extractInlinePlainText(cell);
        return text || `Column ${idx + 1}`;
      }),
    [headers],
  );

  // Clamp selected filter column if the table shrinks while editing
  const safeFilterColumn: number | 'all' =
    filterColumn === 'all' || filterColumn < headers.length ? filterColumn : 'all';

  const safeSort: TableSortState | null =
    sort && sort.columnIndex < headers.length ? sort : null;

  const visibleRows = useMemo(
    () => filterAndSortTableRows(rows, filterQuery, safeFilterColumn, safeSort),
    [rows, filterQuery, safeFilterColumn, safeSort],
  );

  const isFiltered = filterQuery.trim().length > 0;
  const isModified = isFiltered || safeSort !== null;
  const showInteractiveControls = rows.length >= 2;

  const handleReset = () => {
    setSort(null);
    setFilterQuery('');
    setFilterColumn('all');
  };

  return (
    <div
      data-source-line={line}
      data-testid="markdown-table-card"
      className={`my-7 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden ${
        wideBreakout ? 'xl:-mx-12' : ''
      }`}
    >
      {/* Interactive Filter & Sort Status Bar (anchored outside horizontal scroll) */}
      {showInteractiveControls && (
        <div className="no-print px-3 py-2 border-b border-[#ECECE8] dark:border-[#1F2633] bg-[#FAFAF8] dark:bg-[#11151E] flex flex-wrap items-center justify-between gap-2 text-xs font-sans">
          <div className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-md">
            <div className="relative flex-1 min-w-[140px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8A8A84] dark:text-[#64748B] pointer-events-none" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                aria-label="Filter table rows"
                placeholder="Filter rows…"
                className="w-full pl-7 pr-6 py-1 text-xs rounded-md border border-[#E2E2DC] dark:border-[#262E3E] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] placeholder:text-[#8A8A84] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => setFilterQuery('')}
                  aria-label="Clear table filter"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#8A8A84] hover:text-[#141413] dark:hover:text-[#F8FAFC]"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {headers.length >= 2 && (
              <select
                aria-label="Filter column"
                value={safeFilterColumn === 'all' ? 'all' : String(safeFilterColumn)}
                onChange={(e) =>
                  setFilterColumn(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="max-w-[145px] truncate py-1 px-2 text-[11px] font-medium rounded-md border border-[#E2E2DC] dark:border-[#262E3E] bg-white dark:bg-[#0E1116] text-[#474744] dark:text-[#CBD5E1] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 cursor-pointer"
              >
                <option value="all">All columns</option>
                {headerLabels.map((label, idx) => (
                  <option key={`${blockKey}-opt-${idx}`} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#787872] dark:text-[#7D8590] shrink-0">
            <span data-testid="table-row-count" className="tabular-nums">
              {isFiltered
                ? `${visibleRows.length} of ${rows.length} rows`
                : `${rows.length} rows`}
            </span>
            {safeSort && (
              <span className="hidden sm:inline text-[#2563EB] dark:text-[#60A5FA] font-medium">
                · {headerLabels[safeSort.columnIndex]} {safeSort.direction === 'asc' ? 'A–Z' : 'Z–A'}
              </span>
            )}
            {isModified && (
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset table sort and filter"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[#474744] dark:text-[#CBD5E1] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Horizontally Scrollable Table Body */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm font-sans">
          <thead>
            <tr className="border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#10141C]">
              {headers.map((cell, cIdx) => {
                const align = alignments[cIdx] ?? 'left';
                const alignClass =
                  align === 'center'
                    ? 'text-center'
                    : align === 'right'
                      ? 'text-right'
                      : 'text-left';
                const justifyClass =
                  align === 'center'
                    ? 'justify-center'
                    : align === 'right'
                      ? 'justify-end'
                      : 'justify-start';
                const isSorted = safeSort?.columnIndex === cIdx;
                const ariaSort: 'ascending' | 'descending' | 'none' = isSorted
                  ? safeSort.direction === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none';
                const colLabel = headerLabels[cIdx];

                return (
                  <th
                    key={`${blockKey}-th-${cIdx}`}
                    aria-sort={showInteractiveControls ? ariaSort : undefined}
                    className={`p-0 font-semibold text-xs text-[#3F3F3C] dark:text-[#CBD5E1] whitespace-nowrap ${alignClass}`}
                  >
                    {showInteractiveControls ? (
                      <button
                        type="button"
                        onClick={() => setSort((prev) => cycleTableSort(prev, cIdx))}
                        aria-label={`Sort by ${colLabel}`}
                        title={
                          isSorted
                            ? safeSort.direction === 'asc'
                              ? `Sorted A–Z by ${colLabel}. Click for Z–A.`
                              : `Sorted Z–A by ${colLabel}. Click to restore original order.`
                            : `Sort alphabetically by ${colLabel} (A–Z)`
                        }
                        className={`group w-full px-4 py-3 inline-flex items-center gap-1.5 hover:bg-[#EFEFEB] dark:hover:bg-[#171D29] transition-colors cursor-pointer ${justifyClass}`}
                      >
                        <span>{renderInlines(cell, `${blockKey}-th-${cIdx}`)}</span>
                        {isSorted ? (
                          safeSort.direction === 'asc' ? (
                            <ArrowUp className="no-print w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                          ) : (
                            <ArrowDown className="no-print w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="no-print w-3 h-3 text-[#9B9B94] dark:text-[#556075] opacity-40 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </button>
                    ) : (
                      <div className="px-4 py-3">
                        {renderInlines(cell, `${blockKey}-th-${cIdx}`)}
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECECE8] dark:divide-[#1F2633]">
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, headers.length)}
                  className="px-4 py-7 text-center text-xs text-[#787872] dark:text-[#7D8590]"
                >
                  <span>No rows match &ldquo;{filterQuery}&rdquo;.</span>
                  <button
                    type="button"
                    onClick={() => setFilterQuery('')}
                    className="ml-2 font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                  >
                    Clear filter
                  </button>
                </td>
              </tr>
            ) : (
              visibleRows.map(({ row, originalIndex }) => (
                <tr
                  key={`${blockKey}-tr-${originalIndex}`}
                  className="hover:bg-[#FAFAF8] dark:hover:bg-[#19202C] transition-colors"
                >
                  {row.map((cell, cIdx) => {
                    const align = alignments[cIdx] ?? 'left';
                    const alignClass =
                      align === 'center'
                        ? 'text-center'
                        : align === 'right'
                          ? 'text-right tabular-nums'
                          : 'text-left';
                    return (
                      <td
                        key={`${blockKey}-td-${originalIndex}-${cIdx}`}
                        className={`px-4 py-3 text-[#2A2A28] dark:text-[#D5DCE6] align-top ${alignClass}`}
                      >
                        {renderInlines(cell, `${blockKey}-td-${originalIndex}-${cIdx}`)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
