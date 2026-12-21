import React from 'react';
import { ChevronDown, GitBranch } from 'lucide-react';
import { MERMAID_TEMPLATES } from '../../engine/editor/mermaidTemplates';

interface MermaidInsertMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onInsertSnippet: (snippet: string) => void;
}

export const MermaidInsertMenu: React.FC<MermaidInsertMenuProps> = ({
  open,
  onToggle,
  onClose,
  onInsertSnippet,
}) => {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-[#141413] dark:text-[#ECEFF4] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
      >
        <GitBranch className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
        <span>Insert diagram</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-70" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={onClose} aria-hidden="true" />
          <div
            role="menu"
            className="absolute left-0 top-full mt-1 z-30 w-64 rounded-lg border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] shadow-lg py-1"
          >
            {MERMAID_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onInsertSnippet(tpl.snippet);
                  onClose();
                }}
                className="w-full text-left px-3 py-2 text-xs text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
