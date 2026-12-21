import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  indentSelection,
  insertBlockSnippet,
  insertLinePrefix,
  wrapSelection,
  type TextEditResult,
} from '../../engine/editor/textEditing';
import { findMatchesInSource, replaceAllInSource } from '../../engine/editor/textSearch';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { EditorToolbar } from './EditorToolbar';
import { FindReplaceBar } from './FindReplaceBar';

const EDITOR_LINE_HEIGHT_PX = 24;
const FIND_SCROLL_CONTEXT_LINES = 5;
const TABLE_SNIPPET =
  '| Column A | Column B | Column C |\n| :--- | :---: | ---: |\n| Value 1 | Centered | 100 |\n| Value 2 | Centered | 200 |';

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
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [wordWrap, setWordWrap] = useState(true);

  const closeDropdownMenus = useCallback(() => {
    setColorMenuOpen(false);
    setMermaidMenuOpen(false);
  }, []);
  useEscapeKey(colorMenuOpen || mermaidMenuOpen, closeDropdownMenus);

  const lineNumbers = useMemo(() => {
    const count = Math.max(1, content.split('\n').length);
    return Array.from({ length: count }, (_, i) => i + 1);
  }, [content]);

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

  const withSelection = (fn: (start: number, end: number) => TextEditResult) => {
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
      const lineNum = content.slice(0, pos).split('\n').length;
      el.scrollTop = Math.max(0, (lineNum - FIND_SCROLL_CONTEXT_LINES) * EDITOR_LINE_HEIGHT_PX);
    }
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    const result = replaceAllInSource(content, findQuery, replaceQuery, false);
    if (result.count > 0) onChange(result.content);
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
      <EditorToolbar
        colorMenuOpen={colorMenuOpen}
        mermaidMenuOpen={mermaidMenuOpen}
        wordWrap={wordWrap}
        findOpen={findOpen}
        onToggleColorMenu={() => {
          setColorMenuOpen((v) => !v);
          setMermaidMenuOpen(false);
        }}
        onCloseColorMenu={() => setColorMenuOpen(false)}
        onToggleMermaidMenu={() => {
          setMermaidMenuOpen((v) => !v);
          setColorMenuOpen(false);
        }}
        onCloseMermaidMenu={() => setMermaidMenuOpen(false)}
        onToggleWordWrap={() => setWordWrap((v) => !v)}
        onToggleFind={() => setFindOpen((v) => !v)}
        onInsertHeading={() => withSelection((s, e) => insertLinePrefix(content, s, e, '## '))}
        onBold={() => withSelection((s, e) => wrapSelection(content, s, e, '**', '**', 'bold text'))}
        onItalic={() => withSelection((s, e) => wrapSelection(content, s, e, '*', '*', 'italic text'))}
        onInlineCode={() => withSelection((s, e) => wrapSelection(content, s, e, '`', '`', 'code'))}
        onLink={() =>
          withSelection((s, e) => wrapSelection(content, s, e, '[', '](https://)', 'link text'))
        }
        onApplyTextColor={(hex) =>
          withSelection((s, e) =>
            wrapSelection(content, s, e, `<span style="color: ${hex}">`, '</span>', 'colored text'),
          )
        }
        onApplyHighlight={(swatch) =>
          withSelection((s, e) =>
            swatch.isDefaultMarkdown
              ? wrapSelection(content, s, e, '==', '==', 'highlighted text')
              : wrapSelection(
                  content,
                  s,
                  e,
                  `<mark style="background: ${swatch.bg}; color: ${swatch.fg}">`,
                  '</mark>',
                  'highlighted text',
                ),
          )
        }
        onBulletList={() => withSelection((s, e) => insertLinePrefix(content, s, e, '- '))}
        onTaskList={() => withSelection((s, e) => insertLinePrefix(content, s, e, '- [ ] '))}
        onInsertTable={() => withSelection((s) => insertBlockSnippet(content, s, TABLE_SNIPPET))}
        onInsertMermaid={(snippet) => withSelection((s) => insertBlockSnippet(content, s, snippet))}
      />

      {findOpen && (
        <FindReplaceBar
          findQuery={findQuery}
          replaceQuery={replaceQuery}
          matchCount={matches.length}
          activeMatchIdx={activeMatchIdx}
          onChangeFind={(val) => {
            setFindQuery(val);
            setActiveMatchIdx(0);
          }}
          onChangeReplace={setReplaceQuery}
          onPrevMatch={() => jumpToMatch(activeMatchIdx - 1)}
          onNextMatch={() => jumpToMatch(activeMatchIdx + 1)}
          onReplaceAll={handleReplaceAll}
          onClose={() => setFindOpen(false)}
        />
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
