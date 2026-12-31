import React from 'react';
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Link2,
  ListTree,
  Palette,
  Search,
  Unlink2,
} from 'lucide-react';
import type { DocumentStats, MermaidPalette, ReaderFont, ReadingWidth } from '../../engine/types';

interface ReaderControlBarProps {
  readingWidth: ReadingWidth;
  onChangeReadingWidth: (width: ReadingWidth) => void;
  readerFont: ReaderFont;
  onChangeReaderFont: (font: ReaderFont) => void;
  mermaidPalette: MermaidPalette;
  onChangeMermaidPalette: (palette: MermaidPalette) => void;
  showSyncToggle: boolean;
  syncScroll: boolean;
  onToggleSyncScroll: () => void;
  showTocToggle: boolean;
  pinnedToc: boolean;
  onTogglePinnedToc: () => void;
  hasCollapsibleSections?: boolean;
  allSectionsCollapsed?: boolean;
  onToggleAllSections?: () => void;
  findOpen?: boolean;
  onToggleFind?: () => void;
  stats: DocumentStats;
}

const WIDTH_OPTIONS: Array<{ id: ReadingWidth; label: string }> = [
  { id: 'standard', label: 'Standard' },
  { id: 'wide', label: 'Wide' },
  { id: 'full', label: 'Full' },
];

const PALETTE_OPTIONS: Array<{ id: MermaidPalette; label: string }> = [
  { id: 'cobalt', label: 'Cobalt' },
  { id: 'forest', label: 'Forest' },
  { id: 'warm', label: 'Warm' },
  { id: 'vivid', label: 'Vivid' },
];

export const ReaderControlBar: React.FC<ReaderControlBarProps> = ({
  readingWidth,
  onChangeReadingWidth,
  readerFont,
  onChangeReaderFont,
  mermaidPalette,
  onChangeMermaidPalette,
  showSyncToggle,
  syncScroll,
  onToggleSyncScroll,
  showTocToggle,
  pinnedToc,
  onTogglePinnedToc,
  hasCollapsibleSections,
  allSectionsCollapsed,
  onToggleAllSections,
  findOpen = false,
  onToggleFind,
  stats,
}) => {
  const actionLabelClass = showSyncToggle ? 'hidden 2xl:inline' : 'hidden xl:inline';

  return (
    <div className="no-print h-[44px] shrink-0 flex items-center justify-between gap-2 px-3 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#12161F] text-xs overflow-x-auto">
      {/* Left: Wide-Screen Measure, Font, Palette, Sync, Find, Fold & TOC Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          role="group"
          aria-label="Reading width"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EAEAE6] dark:bg-[#0E1116]"
        >
          {WIDTH_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeReadingWidth(opt.id)}
              aria-pressed={readingWidth === opt.id}
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                readingWidth === opt.id
                  ? 'bg-white dark:bg-[#1E2635] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                  : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="Reading typography"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EAEAE6] dark:bg-[#0E1116]"
        >
          <button
            type="button"
            onClick={() => onChangeReaderFont('sans')}
            aria-pressed={readerFont === 'sans'}
            className={`px-2 py-1 text-[11px] font-sans font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              readerFont === 'sans'
                ? 'bg-white dark:bg-[#1E2635] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
            }`}
          >
            Sans
          </button>
          <button
            type="button"
            onClick={() => onChangeReaderFont('serif')}
            aria-pressed={readerFont === 'serif'}
            className={`px-2 py-1 text-[11px] font-serif font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              readerFont === 'serif'
                ? 'bg-white dark:bg-[#1E2635] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
            }`}
          >
            Serif
          </button>
        </div>

        {/* Diagram Color Palette */}
        <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EAEAE6] dark:bg-[#0E1116] text-[#474744] dark:text-[#CBD5E1] shrink-0">
          <Palette
            className="w-3.5 h-3.5 text-[#63635E] dark:text-[#94A3B8] shrink-0"
            aria-hidden="true"
          />
          <span className="sr-only">Diagram color palette</span>
          <select
            aria-label="Diagram color palette"
            value={mermaidPalette}
            onChange={(e) => onChangeMermaidPalette(e.target.value as MermaidPalette)}
            className="bg-transparent text-[11px] font-medium text-[#141413] dark:text-[#F8FAFC] focus:outline-none cursor-pointer pr-0.5"
          >
            {PALETTE_OPTIONS.map((opt) => (
              <option
                key={opt.id}
                value={opt.id}
                className="bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4]"
              >
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {showSyncToggle && (
          <button
            type="button"
            onClick={onToggleSyncScroll}
            aria-pressed={syncScroll}
            aria-label={syncScroll ? 'Scroll sync enabled' : 'Scroll sync paused'}
            title={syncScroll ? 'Scroll sync enabled' : 'Scroll sync paused'}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              syncScroll
                ? 'text-[#2563EB] dark:text-[#60A5FA] bg-blue-500/10'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532]'
            }`}
          >
            {syncScroll ? <Link2 className="w-3.5 h-3.5" /> : <Unlink2 className="w-3.5 h-3.5" />}
            <span className={actionLabelClass}>Sync</span>
          </button>
        )}

        {onToggleFind && (
          <button
            type="button"
            onClick={onToggleFind}
            aria-pressed={findOpen}
            aria-label="Find in preview"
            title="Find in preview (Ctrl/Cmd + F)"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              findOpen
                ? 'text-[#2563EB] dark:text-[#60A5FA] bg-blue-500/10'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span className={actionLabelClass}>Find</span>
          </button>
        )}

        {hasCollapsibleSections && onToggleAllSections && (
          <button
            type="button"
            onClick={onToggleAllSections}
            aria-label={allSectionsCollapsed ? 'Expand all sections' : 'Collapse all sections'}
            title={allSectionsCollapsed ? 'Expand all sections' : 'Collapse all sections'}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              allSectionsCollapsed
                ? 'text-[#2563EB] dark:text-[#60A5FA] bg-blue-500/10'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532]'
            }`}
          >
            {allSectionsCollapsed ? (
              <ChevronsUpDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronsDownUp className="w-3.5 h-3.5" />
            )}
            <span className={actionLabelClass}>
              {allSectionsCollapsed ? 'Expand' : 'Fold'}
            </span>
          </button>
        )}

        {showTocToggle && (
          <button
            type="button"
            onClick={onTogglePinnedToc}
            aria-pressed={pinnedToc}
            aria-label="Toggle right table of contents"
            title={pinnedToc ? 'Hide right table of contents' : 'Show right table of contents'}
            className={`hidden lg:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              pinnedToc
                ? 'text-[#2563EB] dark:text-[#60A5FA] bg-blue-500/10'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532]'
            }`}
          >
            <ListTree className="w-3.5 h-3.5" />
            <span className={actionLabelClass}>TOC</span>
          </button>
        )}
      </div>

      {/* Right: Quiet Unboxed Document Metadata */}
      <div
        className={`items-center gap-2 text-[11px] text-[#63635E] dark:text-[#94A3B8] tabular-nums whitespace-nowrap shrink-0 ${
          showSyncToggle ? 'hidden 2xl:flex' : 'hidden md:flex'
        }`}
      >
        <span>{stats.words.toLocaleString()} words</span>
        <span aria-hidden="true">·</span>
        <span>{stats.readingMinutes} min read</span>
        {stats.diagrams > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {stats.diagrams} {stats.diagrams === 1 ? 'diagram' : 'diagrams'}
            </span>
          </>
        )}
        {stats.tasksTotal > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {stats.tasksDone}/{stats.tasksTotal} tasks
            </span>
          </>
        )}
      </div>
    </div>
  );
};
