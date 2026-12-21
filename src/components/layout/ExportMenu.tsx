import React, { useCallback, useState } from 'react';
import { ChevronDown, Download, FileCode2, FileText, Printer } from 'lucide-react';
import { useEscapeKey } from '../../hooks/useEscapeKey';

interface ExportMenuProps {
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onPrint: () => void;
}

export const ExportMenu: React.FC<ExportMenuProps> = ({
  onExportMarkdown,
  onExportHtml,
  onPrint,
}) => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useEscapeKey(open, close);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Export document"
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#141413] text-white dark:bg-[#ECEFF4] dark:text-[#0E1116] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Export</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-75" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={close} aria-hidden="true" />
          <div
            role="menu"
            className="absolute right-0 top-full mt-1.5 z-30 w-48 rounded-lg border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] shadow-lg py-1"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onExportMarkdown();
                close();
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
                close();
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
                close();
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
  );
};
