import React from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Heading2,
  Italic,
  Link2,
  List,
  Search,
  Table,
  WrapText,
} from 'lucide-react';
import { ColorPickerMenu } from './ColorPickerMenu';
import { MermaidInsertMenu } from './MermaidInsertMenu';

interface EditorToolbarProps {
  colorMenuOpen: boolean;
  mermaidMenuOpen: boolean;
  wordWrap: boolean;
  findOpen: boolean;
  onToggleColorMenu: () => void;
  onCloseColorMenu: () => void;
  onToggleMermaidMenu: () => void;
  onCloseMermaidMenu: () => void;
  onToggleWordWrap: () => void;
  onToggleFind: () => void;
  onInsertHeading: () => void;
  onBold: () => void;
  onItalic: () => void;
  onInlineCode: () => void;
  onLink: () => void;
  onApplyTextColor: (hex: string) => void;
  onApplyHighlight: (swatch: { bg: string; fg: string; isDefaultMarkdown?: boolean }) => void;
  onBulletList: () => void;
  onTaskList: () => void;
  onInsertTable: () => void;
  onInsertMermaid: (snippet: string) => void;
}

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  colorMenuOpen,
  mermaidMenuOpen,
  wordWrap,
  findOpen,
  onToggleColorMenu,
  onCloseColorMenu,
  onToggleMermaidMenu,
  onCloseMermaidMenu,
  onToggleWordWrap,
  onToggleFind,
  onInsertHeading,
  onBold,
  onItalic,
  onInlineCode,
  onLink,
  onApplyTextColor,
  onApplyHighlight,
  onBulletList,
  onTaskList,
  onInsertTable,
  onInsertMermaid,
}) => {
  return (
    <div className="h-[44px] shrink-0 flex items-center justify-between gap-2 px-3 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F4F4F2] dark:bg-[#12161F] overflow-visible">
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onInsertHeading}
          aria-label="Insert heading"
          title="Heading (H2)"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onBold}
          aria-label="Bold"
          title="Bold (Ctrl/Cmd + B)"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onItalic}
          aria-label="Italic"
          title="Italic (Ctrl/Cmd + I)"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onInlineCode}
          aria-label="Inline code"
          title="Inline code"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <Code className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onLink}
          aria-label="Insert link"
          title="Link (Ctrl/Cmd + K)"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <Link2 className="w-4 h-4" />
        </button>

        <ColorPickerMenu
          open={colorMenuOpen}
          onToggle={onToggleColorMenu}
          onClose={onCloseColorMenu}
          onApplyTextColor={onApplyTextColor}
          onApplyHighlight={onApplyHighlight}
        />

        <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-[#DFDFDA] dark:bg-[#2A3140]" />

        <button
          type="button"
          onClick={onBulletList}
          aria-label="Bullet list"
          title="Bullet list"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onTaskList}
          aria-label="Task checklist"
          title="Task list"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <CheckSquare className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onInsertTable}
          aria-label="Insert table"
          title="Insert table"
          className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
        >
          <Table className="w-4 h-4" />
        </button>

        <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-[#DFDFDA] dark:bg-[#2A3140]" />

        <MermaidInsertMenu
          open={mermaidMenuOpen}
          onToggle={onToggleMermaidMenu}
          onClose={onCloseMermaidMenu}
          onInsertSnippet={onInsertMermaid}
        />
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleWordWrap}
          aria-label={wordWrap ? 'Disable word wrap and show line numbers' : 'Enable word wrap'}
          aria-pressed={!wordWrap}
          title={wordWrap ? 'Switch to No-Wrap + Line Numbers' : 'Switch to Word Wrap'}
          className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            !wordWrap
              ? 'bg-[#E5E5E0] dark:bg-[#1E2532] text-[#141413] dark:text-[#F8FAFC]'
              : 'text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532]'
          }`}
        >
          <WrapText className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">{wordWrap ? 'Wrap' : 'Lines'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleFind}
          aria-label="Toggle find and replace"
          aria-expanded={findOpen}
          title="Find & Replace (Ctrl/Cmd + F)"
          className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            findOpen
              ? 'bg-[#2563EB] text-white'
              : 'text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532]'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Find</span>
        </button>
      </div>
    </div>
  );
};
