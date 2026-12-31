import React from 'react';
import {
  BookOpen,
  Check,
  Columns2,
  Layers,
  Moon,
  PanelLeft,
  PenLine,
  Save,
  Search,
  Sun,
} from 'lucide-react';
import type { ThemeMode, ViewMode } from '../../engine/types';
import type { DiskSyncStatus } from '../../utils/localFileBridge';
import { ExportMenu } from './ExportMenu';

interface TopBarProps {
  filename: string;
  diskStatus: DiskSyncStatus;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenCommandPalette: () => void;
  onSaveToDisk: () => void;
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onPrint: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  filename,
  diskStatus,
  sidebarOpen,
  onToggleSidebar,
  viewMode,
  onChangeViewMode,
  theme,
  onToggleTheme,
  onOpenCommandPalette,
  onSaveToDisk,
  onExportMarkdown,
  onExportHtml,
  onPrint,
}) => {
  const saveLabel =
    diskStatus === 'saving'
      ? 'Saving…'
      : diskStatus === 'saved'
        ? 'Saved'
        : diskStatus === 'error'
          ? 'Retry save'
          : 'Save';

  const saveTitle =
    diskStatus === 'saved'
      ? 'Auto-saving to local file on disk (Ctrl/Cmd + S to save now)'
      : diskStatus === 'saving'
        ? 'Writing changes to local disk file…'
        : 'Save & link to local .md file for auto-save (Ctrl/Cmd + S)';

  return (
    <header className="no-print h-[52px] shrink-0 flex items-center justify-between gap-2 sm:gap-6 px-2.5 sm:px-4 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#FAFAF9] dark:bg-[#0E1116]">
      {/* Zone 1: Sidebar Toggle + Wordmark + Active File Breadcrumb */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0 sm:shrink">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-expanded={sidebarOpen}
          title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          className={`p-2 rounded-lg transition-colors shrink-0 ${
            sidebarOpen
              ? 'bg-[#EAEAE6] dark:bg-[#1A212E] text-[#141413] dark:text-[#F8FAFC]'
              : 'text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E]'
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <span className="font-sans text-[15px] font-bold tracking-tight text-[#141413] dark:text-[#F8FAFC] whitespace-nowrap shrink-0">
          MD Perfect
        </span>

        {filename && (
          <>
            <span aria-hidden="true" className="text-[#C8C8C2] dark:text-[#334155] hidden md:inline">
              /
            </span>
            <span className="hidden md:inline text-xs font-mono text-[#63635E] dark:text-[#94A3B8] truncate max-w-[180px] lg:max-w-[280px]">
              {filename}
            </span>
          </>
        )}
      </div>

      {/* Zone 2: View Mode Switcher */}
      <nav
        aria-label="Editor view mode"
        className="flex items-center gap-0.5 sm:gap-1 p-1 rounded-lg bg-[#EFEFEB] dark:bg-[#141820] border border-[#E5E5E1]/80 dark:border-[#232936] shrink-0"
      >
        <button
          type="button"
          onClick={() => onChangeViewMode('split')}
          aria-pressed={viewMode === 'split'}
          className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            viewMode === 'split'
              ? 'bg-white dark:bg-[#212A3A] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
              : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
          }`}
        >
          <Columns2 className="w-3.5 h-3.5" />
          <span>Split</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeViewMode('read')}
          aria-pressed={viewMode === 'read'}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            viewMode === 'read'
              ? 'bg-white dark:bg-[#212A3A] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
              : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Read</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeViewMode('write')}
          aria-pressed={viewMode === 'write'}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            viewMode === 'write'
              ? 'bg-white dark:bg-[#212A3A] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
              : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
          }`}
        >
          <PenLine className="w-3.5 h-3.5" />
          <span>Write</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeViewMode('harness')}
          aria-pressed={viewMode === 'harness'}
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            viewMode === 'harness'
              ? 'bg-white dark:bg-[#212A3A] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
              : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Harness</span>
        </button>
      </nav>

      {/* Zone 3: Quick Open + Save to Disk + Theme Toggle + Export */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open command palette"
          title="Quick open files & commands (Ctrl/Cmd + P)"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#474744] dark:text-[#CBD5E1] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
        >
          <Search className="w-3.5 h-3.5 text-[#787872] dark:text-[#94A3B8]" />
          <span className="hidden xl:inline">Quick open</span>
          <kbd className="hidden xl:inline px-1 py-0.25 text-[10px] font-mono rounded border border-[#E5E5E1] dark:border-[#2A3346] bg-[#F7F7F5] dark:bg-[#0E1116] text-[#787872] dark:text-[#94A3B8]">
            Ctrl+P
          </kbd>
        </button>

        <button
          type="button"
          onClick={onSaveToDisk}
          aria-label="Save to local file"
          title={saveTitle}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            diskStatus === 'saved'
              ? 'border-emerald-300/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
              : diskStatus === 'error'
                ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                : 'border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#3F3F3C] dark:text-[#CBD5E1] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532]'
          }`}
        >
          {diskStatus === 'saved' ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          <span className="hidden lg:inline">{saveLabel}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="p-2 rounded-lg text-[#474744] dark:text-[#CBD5E1] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E] transition-colors shrink-0"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <ExportMenu
          onExportMarkdown={onExportMarkdown}
          onExportHtml={onExportHtml}
          onPrint={onPrint}
        />
      </div>
    </header>
  );
};
