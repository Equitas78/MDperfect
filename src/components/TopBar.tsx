import React, { useState } from 'react';
import {
  PanelLeft,
  Columns2,
  BookOpen,
  PenLine,
  Sun,
  Moon,
  Download,
  ChevronDown,
  Printer,
  FileCode2,
  FileText,
} from 'lucide-react';
import type { ThemeMode, ViewMode } from '../engine/types';

interface TopBarProps {
  filename: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onPrint: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  filename,
  sidebarOpen,
  onToggleSidebar,
  viewMode,
  onChangeViewMode,
  theme,
  onToggleTheme,
  onExportMarkdown,
  onExportHtml,
  onPrint,
}) => {
  const [exportOpen, setExportOpen] = useState(false);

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

        <span aria-hidden="true" className="text-[#C8C8C2] dark:text-[#334155] hidden md:inline">
          /
        </span>
        <span className="hidden md:inline text-xs font-mono text-[#63635E] dark:text-[#94A3B8] truncate max-w-[180px] lg:max-w-[280px]">
          {filename}
        </span>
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
      </nav>

      {/* Zone 3: Theme Toggle + Primary Export Action */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          className="p-2 rounded-lg text-[#474744] dark:text-[#CBD5E1] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E] transition-colors shrink-0"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setExportOpen((v) => !v)}
            aria-expanded={exportOpen}
            aria-haspopup="menu"
            aria-label="Export document"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#141413] text-white dark:bg-[#ECEFF4] dark:text-[#0E1116] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-75" />
          </button>

          {exportOpen && (
            <>
              <div
                className="fixed inset-0 z-20"
                onClick={() => setExportOpen(false)}
                aria-hidden="true"
              />
              <div
                role="menu"
                className="absolute right-0 top-full mt-1.5 z-30 w-48 rounded-lg border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] shadow-lg py-1"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportMarkdown();
                    setExportOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-[#63635E] dark:text-[#94A3B8]" />
                  <span>Download Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportHtml();
                    setExportOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-[#63635E] dark:text-[#94A3B8]" />
                  <span>Export HTML (.html)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onPrint();
                    setExportOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
                >
                  <Printer className="w-3.5 h-3.5 text-[#63635E] dark:text-[#94A3B8]" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
