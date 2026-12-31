import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  applySlashCommand,
  detectSlashTrigger,
  filterSlashCommands,
  type SlashCommandItem,
  type SlashTriggerMatch,
} from '../../utils/slashCommands';
import { EditorToolbar } from './EditorToolbar';
import { FindReplaceBar } from './FindReplaceBar';
import { SlashCommandMenu } from './SlashCommandMenu';
import { SyntaxOverlay } from './SyntaxOverlay';

const EDITOR_LINE_HEIGHT_PX = 24;
const FIND_SCROLL_CONTEXT_LINES = 5;
const TABLE_SNIPPET =
  '| Column A | Column B | Column C |\n| :--- | :---: | ---: |\n| Value 1 | Centered | 100 |\n| Value 2 | Centered | 200 |';

interface MarkdownEditorProps {
  content: string;
  onChange: (nextContent: string) => void;
  onImportFile: (filename: string, text: string) => void;
  onSaveToDisk?: () => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onScroll?: () => void;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  content,
  onChange,
  onImportFile,
  onSaveToDisk,
  textareaRef,
  onScroll,
}) => {
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLPreElement | null>(null);
  const [mermaidMenuOpen, setMermaidMenuOpen] = useState(false);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [wordWrap, setWordWrap] = useState(true);
  const [slashTrigger, setSlashTrigger] = useState<SlashTriggerMatch | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashPosition, setSlashPosition] = useState<{ top: number; left: number }>({
    top: 48,
    left: 28,
  });

  const slashItems = useMemo(
    () => (slashTrigger ? filterSlashCommands(slashTrigger.query) : []),
    [slashTrigger],
  );
  const slashMenuOpen = Boolean(slashTrigger && slashItems.length > 0);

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

  const syncOverlayScroll = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
    if (overlayRef.current) {
      overlayRef.current.scrollTop = ta.scrollTop;
      overlayRef.current.scrollLeft = ta.scrollLeft;
    }
  }, [textareaRef]);

  useEffect(() => {
    syncOverlayScroll();
  }, [wordWrap, content, syncOverlayScroll]);

  const updateSlashState = useCallback(
    (nextText: string, caretPos: number, el: HTMLTextAreaElement | null) => {
      const detected = detectSlashTrigger(nextText, caretPos);
      setSlashTrigger(detected);
      setSlashIndex(0);
      if (detected && el) {
        const beforeCaret = nextText.slice(0, caretPos);
        const lineCount = beforeCaret.split('\n').length;
        const lastNewline = beforeCaret.lastIndexOf('\n');
        const col = caretPos - (lastNewline + 1);
        const rawTop = 24 + lineCount * EDITOR_LINE_HEIGHT_PX - el.scrollTop + 4;
        const maxTop = Math.max(36, el.clientHeight - 256);
        const clampedTop = Math.min(maxTop, Math.max(28, rawTop));
        const clampedLeft = Math.min(
          Math.max(24, el.clientWidth - 300),
          Math.max(24, 24 + Math.min(col, 24) * 7.5),
        );
        setSlashPosition({ top: clampedTop, left: clampedLeft });
      }
    },
    [],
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

  const handleSelectSlashItem = (item: SlashCommandItem) => {
    if (!slashTrigger) return;
    const el = textareaRef.current;
    const cursorPos = el ? el.selectionStart : slashTrigger.start + slashTrigger.query.length + 1;
    const edit = applySlashCommand(content, slashTrigger.start, cursorPos, item);
    setSlashTrigger(null);
    setSlashIndex(0);
    applyEdit(edit);
  };

  const withSelection = (fn: (start: number, end: number) => TextEditResult) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : content.length;
    const end = el ? el.selectionEnd : content.length;
    applyEdit(fn(start, end));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashMenuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % slashItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((prev) => (prev - 1 + slashItems.length) % slashItems.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        const chosen = slashItems[slashIndex] ?? slashItems[0];
        if (chosen) {
          e.preventDefault();
          handleSelectSlashItem(chosen);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashTrigger(null);
        return;
      }
    }

    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'b') {
      e.preventDefault();
      withSelection((s, end) => wrapSelection(content, s, end, '**', '**', 'bold text'));
    } else if (mod && key === 'i') {
      e.preventDefault();
      withSelection((s, end) => wrapSelection(content, s, end, '*', '*', 'italic text'));
    } else if (mod && key === 'k') {
      e.preventDefault();
      withSelection((s, end) => wrapSelection(content, s, end, '[', '](https://)', 'link text'));
    } else if (mod && key === 'f') {
      e.preventDefault();
      setFindOpen(true);
    } else if (mod && key === 's') {
      e.preventDefault();
      onSaveToDisk?.();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      withSelection((s, end) => indentSelection(content, s, end, e.shiftKey));
    }
  };

  const handleTextareaScroll = () => {
    syncOverlayScroll();
    if (slashTrigger) {
      setSlashTrigger(null);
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
      syncOverlayScroll();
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

      {/* Line Gutter + Syntax-Highlighted Overlay + Native Textarea */}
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

        <div className="relative flex-1 min-w-0 h-full overflow-hidden">
          <SyntaxOverlay content={content} wordWrap={wordWrap} overlayRef={overlayRef} />

          <label htmlFor="markdown-source-editor" className="sr-only">
            Markdown source editor
          </label>
          <textarea
            id="markdown-source-editor"
            ref={textareaRef}
            value={content}
            onChange={(e) => {
              const nextValue = e.target.value;
              onChange(nextValue);
              updateSlashState(nextValue, e.target.selectionStart, e.target);
            }}
            onClick={(e) => {
              const el = e.currentTarget;
              updateSlashState(el.value, el.selectionStart, el);
            }}
            onBlur={() => {
              setSlashTrigger(null);
            }}
            onKeyDown={handleKeyDown}
            onScroll={handleTextareaScroll}
            wrap={wordWrap ? 'soft' : 'off'}
            spellCheck={false}
            placeholder="Write Markdown here… Type / for blocks or use ```mermaid fences."
            className={`relative z-10 block h-full w-full resize-none px-6 py-6 font-mono text-[13.5px] leading-[24px] bg-transparent text-transparent caret-[#2563EB] dark:caret-[#60A5FA] selection:bg-[#2563EB]/25 dark:selection:bg-[#60A5FA]/30 placeholder:text-[#9B9B94] dark:placeholder:text-[#556075] focus:outline-none overflow-y-auto ${
              wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre overflow-x-auto'
            }`}
          />

          {slashMenuOpen && slashTrigger && (
            <SlashCommandMenu
              items={slashItems}
              activeIndex={slashIndex}
              query={slashTrigger.query}
              position={slashPosition}
              onHover={setSlashIndex}
              onSelect={handleSelectSlashItem}
            />
          )}
        </div>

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
