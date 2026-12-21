import React, { useMemo, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Code,
  Link2,
  Heading2,
  List,
  CheckSquare,
  Table,
  GitBranch,
  Search,
  ChevronDown,
  ChevronUp,
  X,
  Upload,
  WrapText,
} from 'lucide-react';
import {
  MERMAID_TEMPLATES,
  findMatchesInSource,
  indentSelection,
  insertBlockSnippet,
  insertLinePrefix,
  replaceAllInSource,
  wrapSelection,
  type TextEditResult,
} from '../engine/editorHelpers';

interface MarkdownEditorProps {
  content: string;
  onChange: (nextContent: string) => void;
  onImportFile: (filename: string, text: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onScroll?: () => void;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  content,
  onChange,
  onImportFile,
  textareaRef,
  onScroll,
}) => {
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const [mermaidMenuOpen, setMermaidMenuOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [wordWrap, setWordWrap] = useState(true);

  const lineCount = useMemo(() => Math.max(1, content.split('\n').length), [content]);
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, i) => i + 1),
    [lineCount],
  );

  const matches = useMemo(
    () => (findOpen ? findMatchesInSource(content, findQuery, false) : []),
    [content, findOpen, findQuery],
  );

  const applyEdit = (edit: TextEditResult) => {
    onChange(edit.content);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
  };

  const withSelection = (
    fn: (start: number, end: number) => TextEditResult,
  ) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : content.length;
    const end = el ? el.selectionEnd : content.length;
    applyEdit(fn(start, end));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      withSelection((s, end) => wrapSelection(content, s, end, '**', '**', 'bold text'));
    } else if (mod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      withSelection((s, end) => wrapSelection(content, s, end, '*', '*', 'italic text'));
    } else if (mod && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      withSelection((s, end) => wrapSelection(content, s, end, '[', '](https://)', 'link text'));
    } else if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen(true);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      withSelection((s, end) => indentSelection(content, s, end, e.shiftKey));
    }
  };

  const handleTextareaScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
    onScroll?.();
  };

  const jumpToMatch = (index: number) => {
    if (matches.length === 0) return;
    const wrapped = ((index % matches.length) + matches.length) % matches.length;
    setActiveMatchIdx(wrapped);
    const pos = matches[wrapped];
    const el = textareaRef.current;
    if (el) {
      el.focus();
      el.setSelectionRange(pos, pos + findQuery.length);
      // Approximate scroll position based on line number
      const lineNum = content.slice(0, pos).split('\n').length;
      el.scrollTop = Math.max(0, (lineNum - 5) * 24);
    }
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const result = replaceAllInSource(content, findQuery, replaceQuery, false);
    if (result.count > 0) {
      onChange(result.content);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportFile(file.name, text);
  };

  return (
    <div
      className="relative flex flex-col h-full bg-[#FAFAF9] dark:bg-[#0B0E14]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Editor Formatting Toolbar */}
      <div className="h-[44px] shrink-0 flex items-center justify-between gap-2 px-3 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F4F4F2] dark:bg-[#12161F] overflow-x-auto">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => withSelection((s, e) => insertLinePrefix(content, s, e, '## '))}
            aria-label="Insert heading"
            title="Heading (H2)"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => withSelection((s, e) => wrapSelection(content, s, e, '**', '**', 'bold text'))}
            aria-label="Bold"
            title="Bold (Ctrl/Cmd + B)"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => withSelection((s, e) => wrapSelection(content, s, e, '*', '*', 'italic text'))}
            aria-label="Italic"
            title="Italic (Ctrl/Cmd + I)"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => withSelection((s, e) => wrapSelection(content, s, e, '`', '`', 'code'))}
            aria-label="Inline code"
            title="Inline code"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <Code className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => withSelection((s, e) => wrapSelection(content, s, e, '[', '](https://)', 'link text'))}
            aria-label="Insert link"
            title="Link (Ctrl/Cmd + K)"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <Link2 className="w-4 h-4" />
          </button>

          <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-[#DFDFDA] dark:bg-[#2A3140]" />

          <button
            type="button"
            onClick={() => withSelection((s, e) => insertLinePrefix(content, s, e, '- '))}
            aria-label="Bullet list"
            title="Bullet list"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => withSelection((s, e) => insertLinePrefix(content, s, e, '- [ ] '))}
            aria-label="Task checklist"
            title="Task list"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <CheckSquare className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              withSelection((s) =>
                insertBlockSnippet(
                  content,
                  s,
                  '| Column A | Column B | Column C |\n| :--- | :---: | ---: |\n| Value 1 | Centered | 100 |\n| Value 2 | Centered | 200 |',
                ),
              )
            }
            aria-label="Insert table"
            title="Insert table"
            className="p-1.5 rounded-md text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors"
          >
            <Table className="w-4 h-4" />
          </button>

          <span aria-hidden="true" className="mx-1.5 h-4 w-px bg-[#DFDFDA] dark:bg-[#2A3140]" />

          {/* Mermaid Diagram Insert Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMermaidMenuOpen((open) => !open)}
              aria-expanded={mermaidMenuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-[#141413] dark:text-[#ECEFF4] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
            >
              <GitBranch className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>Insert diagram</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>

            {mermaidMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full mt-1 z-30 w-48 rounded-lg border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] shadow-lg py-1"
              >
                {MERMAID_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      withSelection((s) => insertBlockSnippet(content, s, tpl.snippet));
                      setMermaidMenuOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setWordWrap((v) => !v)}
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
            onClick={() => setFindOpen((v) => !v)}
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

      {/* Collapsible Find & Replace Bar */}
      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] text-xs">
          <div className="flex items-center gap-1.5">
            <label htmlFor="editor-find-input" className="sr-only">
              Find text
            </label>
            <input
              id="editor-find-input"
              type="text"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setActiveMatchIdx(0);
              }}
              placeholder="Find…"
              className="w-36 sm:w-44 px-2.5 py-1 rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
            />
            <span className="font-mono tabular-nums text-[11px] text-[#63635E] dark:text-[#94A3B8] min-w-[54px] text-center">
              {findQuery
                ? matches.length > 0
                  ? `${Math.min(activeMatchIdx + 1, matches.length)} / ${matches.length}`
                  : '0 / 0'
                : '—'}
            </span>
            <button
              type="button"
              onClick={() => jumpToMatch(activeMatchIdx - 1)}
              aria-label="Previous match"
              disabled={matches.length === 0}
              className="p-1 rounded hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] disabled:opacity-40"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => jumpToMatch(activeMatchIdx + 1)}
              aria-label="Next match"
              disabled={matches.length === 0}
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
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Replace with…"
              className="w-32 sm:w-40 px-2.5 py-1 rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40"
            />
            <button
              type="button"
              onClick={handleReplaceAll}
              disabled={!findQuery || matches.length === 0}
              className="px-2.5 py-1 rounded-md bg-[#141413] text-white dark:bg-[#ECEFF4] dark:text-[#0E1116] font-medium hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Replace all
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFindOpen(false)}
            aria-label="Close find and replace"
            className="ml-auto p-1 rounded hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532] text-[#63635E] dark:text-[#94A3B8]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Line Gutter (shown in strict no-wrap mode for 1:1 alignment) + Source Textarea */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {!wordWrap && (
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="hidden sm:block w-12 shrink-0 py-6 pr-3 text-right font-mono tabular-nums text-[12px] leading-[24px] text-[#9B9B94] dark:text-[#556075] bg-[#F4F4F2]/60 dark:bg-[#0E1219] border-r border-[#EAEAE6] dark:border-[#1D2330] overflow-hidden select-none"
          >
            {lineNumbers.map((num) => (
              <div key={num}>{num}</div>
            ))}
          </div>
        )}

        <label htmlFor="markdown-source-editor" className="sr-only">
          Markdown source editor
        </label>
        <textarea
          id="markdown-source-editor"
          ref={textareaRef}
          value={content}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={handleTextareaScroll}
          wrap={wordWrap ? 'soft' : 'off'}
          spellCheck={false}
          placeholder="Write Markdown here… Use ```mermaid fences for diagrams."
          className={`flex-1 h-full w-full resize-none px-6 py-6 font-mono text-[13.5px] leading-[24px] bg-transparent text-[#141413] dark:text-[#E6EDF3] placeholder:text-[#9B9B94] dark:placeholder:text-[#556075] focus:outline-none overflow-y-auto ${
            wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre overflow-x-auto'
          }`}
        />

        {/* Drag-and-drop overlay */}
        {isDragging && (
          <div className="absolute inset-3 z-20 rounded-xl border-2 border-dashed border-[#2563EB] bg-[#2563EB]/10 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-[#1D4ED8] dark:text-[#93C5FD] pointer-events-none">
            <Upload className="w-7 h-7" />
            <p className="text-sm font-semibold">Drop Markdown file to open in MD Perfect</p>
          </div>
        )}
      </div>
    </div>
  );
};
