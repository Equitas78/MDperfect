import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, FileText } from 'lucide-react';
import type {
  DocumentAst,
  MermaidPalette,
  ReaderFont,
  ReadingWidth,
  ThemeMode,
} from '../../engine/types';
import { isBlockLineRangeChanged } from '../../utils/lineDiff';
import { computeVisibleBlocks } from '../../utils/sectionCollapse';
import { renderBlock } from './BlockRenderer';
import { FrontmatterCard } from './FrontmatterCard';
import { PreviewFindBar } from './PreviewFindBar';

const READING_WIDTH_CLASSES: Record<ReadingWidth, string> = {
  standard: 'max-w-[74ch]',
  wide: 'max-w-[1160px]',
  full: 'max-w-none',
};

const BACK_TO_TOP_THRESHOLD_PX = 420;
const LARGE_DOC_BLOCK_THRESHOLD = 40;
const SKIP_FIND_SELECTOR = 'svg, .mermaid, button, input, textarea, select, .no-print, script, style';

function unwrapPreviewFindMarks(root: HTMLElement | null) {
  if (!root) return;
  const marks = root.querySelectorAll('mark[data-preview-find="true"]');
  if (marks.length === 0) return;
  const parents = new Set<Node>();
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parents.add(parent);
    const textNode = document.createTextNode(mark.textContent ?? '');
    parent.replaceChild(textNode, mark);
  });
  parents.forEach((parent) => {
    if (parent instanceof Element || parent instanceof DocumentFragment) {
      parent.normalize();
    }
  });
}

function applyPreviewFindMarks(root: HTMLElement, query: string): HTMLElement[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    const parentEl = textNode.parentElement;
    if (
      parentEl &&
      textNode.nodeValue &&
      textNode.nodeValue.trim().length > 0 &&
      !parentEl.closest(SKIP_FIND_SELECTOR)
    ) {
      textNodes.push(textNode);
    }
    node = walker.nextNode();
  }

  const createdMarks: HTMLElement[] = [];
  const needleLen = needle.length;

  for (const textNode of textNodes) {
    const value = textNode.nodeValue ?? '';
    const lower = value.toLowerCase();
    let startIdx = lower.indexOf(needle);
    if (startIdx === -1) continue;

    const fragment = document.createDocumentFragment();
    let cursor = 0;

    while (startIdx !== -1) {
      if (startIdx > cursor) {
        fragment.appendChild(document.createTextNode(value.slice(cursor, startIdx)));
      }
      const mark = document.createElement('mark');
      mark.setAttribute('data-preview-find', 'true');
      mark.className =
        'rounded-[3px] px-[1px] bg-amber-200/90 dark:bg-amber-400/35 text-[#141413] dark:text-[#FEF3C7] transition-colors';
      mark.textContent = value.slice(startIdx, startIdx + needleLen);
      fragment.appendChild(mark);
      createdMarks.push(mark);

      cursor = startIdx + needleLen;
      startIdx = lower.indexOf(needle, cursor);
    }

    if (cursor < value.length) {
      fragment.appendChild(document.createTextNode(value.slice(cursor)));
    }
    textNode.parentNode?.replaceChild(fragment, textNode);
  }

  return createdMarks;
}

interface MarkdownPreviewProps {
  docId?: string;
  hasDocument?: boolean;
  ast: DocumentAst;
  readingWidth: ReadingWidth;
  readerFont: ReaderFont;
  theme: ThemeMode;
  mermaidPalette: MermaidPalette;
  collapsedHeadings?: ReadonlySet<string>;
  onToggleHeadingCollapse?: (headingId: string) => void;
  findOpen?: boolean;
  findQuery?: string;
  onChangeFindQuery?: (value: string) => void;
  onCloseFind?: () => void;
  changedLines?: ReadonlySet<number>;
  activeChangedIndex?: number;
  activeChangedTrigger?: number;
  onToggleTask: (line: number) => void;
  onInsertStarter?: () => void;
  onCreateDoc?: () => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  docId,
  hasDocument = true,
  ast,
  readingWidth,
  readerFont,
  theme,
  mermaidPalette,
  collapsedHeadings,
  onToggleHeadingCollapse,
  findOpen = false,
  findQuery = '',
  onChangeFindQuery,
  onCloseFind,
  changedLines,
  activeChangedIndex,
  activeChangedTrigger,
  onToggleTask,
  onInsertStarter,
  onCreateDoc,
  scrollRef,
  onScroll,
}) => {
  const articleRef = useRef<HTMLElement | null>(null);
  const findMarksRef = useRef<HTMLElement[]>([]);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [findMatchCount, setFindMatchCount] = useState(0);
  const [activeFindIdx, setActiveFindIdx] = useState(0);

  const widthClass = READING_WIDTH_CLASSES[readingWidth];
  const bodyFontClass =
    readerFont === 'serif' ? 'font-serif text-[17px]' : 'font-sans text-[15.5px]';

  const blockCtx = {
    theme,
    mermaidPalette,
    wideBreakout: readingWidth === 'standard',
    onToggleTask,
  };

  const visibleItems = useMemo(
    () => computeVisibleBlocks(ast.blocks, collapsedHeadings ?? new Set()),
    [ast.blocks, collapsedHeadings],
  );

  const isLargeDocument = ast.blocks.length >= LARGE_DOC_BLOCK_THRESHOLD;

  const updateScrollIndicators = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    const ratio = maxScroll > 8 ? Math.min(1, Math.max(0, el.scrollTop / maxScroll)) : 0;
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = `scaleX(${ratio})`;
    }
    const shouldShowTop = el.scrollTop > BACK_TO_TOP_THRESHOLD_PX;
    setShowBackToTop((prev) => (prev === shouldShowTop ? prev : shouldShowTop));
  };

  useEffect(() => {
    updateScrollIndicators();
  }, [docId, ast.blocks.length, collapsedHeadings]);

  const highlightActiveFindMark = useCallback((idx: number, shouldScroll: boolean) => {
    const marks = findMarksRef.current;
    marks.forEach((mark, i) => {
      if (i === idx) {
        mark.setAttribute('data-preview-find-active', 'true');
        mark.className =
          'rounded-[3px] px-[1px] bg-amber-300 dark:bg-amber-400/75 text-[#141413] ring-1 ring-amber-600/80 dark:ring-amber-300 transition-colors';
      } else {
        mark.removeAttribute('data-preview-find-active');
        mark.className =
          'rounded-[3px] px-[1px] bg-amber-200/90 dark:bg-amber-400/35 text-[#141413] dark:text-[#FEF3C7] transition-colors';
      }
    });
    if (shouldScroll && marks[idx]) {
      marks[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  // Apply/clear DOM highlights for in-document Preview Find
  useEffect(() => {
    const root = articleRef.current;
    unwrapPreviewFindMarks(root);
    findMarksRef.current = [];

    if (!findOpen || !findQuery.trim() || !root) {
      setFindMatchCount(0);
      setActiveFindIdx(0);
      return;
    }

    const marks = applyPreviewFindMarks(root, findQuery);
    findMarksRef.current = marks;
    setFindMatchCount(marks.length);
    setActiveFindIdx(0);
    if (marks.length > 0) {
      highlightActiveFindMark(0, true);
    }

    return () => {
      unwrapPreviewFindMarks(root);
      findMarksRef.current = [];
    };
  }, [findOpen, findQuery, docId, ast, collapsedHeadings, highlightActiveFindMark]);

  const handleStepFindMatch = useCallback(
    (delta: number) => {
      const count = findMarksRef.current.length;
      if (count === 0) return;
      setActiveFindIdx((prev) => {
        const next = ((prev + delta) % count + count) % count;
        highlightActiveFindMark(next, true);
        return next;
      });
    },
    [highlightActiveFindMark],
  );

  // Jump smoothly to active externally changed block when stepped via ExternalUpdateBanner
  useEffect(() => {
    if (activeChangedIndex === undefined || activeChangedIndex < 0) return;
    if (!activeChangedTrigger) return;
    const root = articleRef.current;
    if (!root) return;
    const nodes = root.querySelectorAll<HTMLElement>('[data-external-changed="true"]');
    const target = nodes[activeChangedIndex];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeChangedIndex, activeChangedTrigger]);

  const handleContainerScroll = () => {
    updateScrollIndicators();
    onScroll?.();
  };

  const handleScrollToTop = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  let changedBlockCursor = -1;

  return (
    <div className="relative h-full w-full overflow-hidden bg-white dark:bg-[#0E1116]">
      {/* Thin top reading progress bar (GPU transform only, zero re-renders on scroll) */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none absolute top-0 left-0 right-0 h-[2px] z-10 bg-transparent"
      >
        <div
          ref={progressBarRef}
          data-testid="reading-progress-bar"
          style={{ transform: 'scaleX(0)' }}
          className="h-full w-full origin-left bg-[#2563EB] dark:bg-[#60A5FA] transition-transform duration-75"
        />
      </div>

      {findOpen && onChangeFindQuery && onCloseFind && (
        <PreviewFindBar
          query={findQuery}
          matchCount={findMatchCount}
          activeIndex={activeFindIdx}
          onChangeQuery={onChangeFindQuery}
          onPrev={() => handleStepFindMatch(-1)}
          onNext={() => handleStepFindMatch(1)}
          onClose={onCloseFind}
        />
      )}

      <div
        ref={scrollRef}
        onScroll={handleContainerScroll}
        data-testid="markdown-preview"
        data-reading-width={readingWidth}
        className="h-full overflow-y-auto bg-white dark:bg-[#0E1116]"
      >
        <article
          ref={articleRef}
          className={`mx-auto w-full px-6 sm:px-10 lg:px-14 py-9 sm:py-12 transition-[max-width] duration-200 ${widthClass} ${bodyFontClass}`}
        >
          {ast.frontmatter.length === 0 && ast.blocks.length === 0 ? (
            <div className="py-20 text-center max-w-md mx-auto">
              <div className="mx-auto mb-4 w-11 h-11 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] flex items-center justify-center text-[#63635E] dark:text-[#94A3B8]">
                <FileText className="w-5 h-5" />
              </div>
              <h2 className="font-sans text-base font-semibold text-[#141413] dark:text-[#ECEFF4]">
                {hasDocument ? 'Empty document' : 'No document open'}
              </h2>
              <p className="mt-1.5 text-sm text-[#63635E] dark:text-[#94A3B8]">
                {hasDocument
                  ? 'Start writing Markdown in the editor or insert a structured starter template with headings, tables, and a Mermaid diagram.'
                  : 'Open a Markdown file from your computer, pick one from Folders, or create a new document to start writing.'}
              </p>
              {hasDocument ? (
                onInsertStarter && (
                  <button
                    type="button"
                    onClick={onInsertStarter}
                    className="mt-5 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
                  >
                    Insert starter template
                  </button>
                )
              ) : (
                onCreateDoc && (
                  <button
                    type="button"
                    onClick={onCreateDoc}
                    className="mt-5 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
                  >
                    New document
                  </button>
                )
              )}
            </div>
          ) : (
            <>
              <FrontmatterCard entries={ast.frontmatter} />
              {visibleItems.map((item) => {
                const key = `blk-${item.index}-${item.block.line}`;
                const nextBlockLine = ast.blocks[item.index + 1]?.line;
                const isExternallyChanged =
                  changedLines && changedLines.size > 0
                    ? isBlockLineRangeChanged(item.block.line, nextBlockLine, changedLines)
                    : false;

                if (isExternallyChanged) {
                  changedBlockCursor += 1;
                }
                const isActiveChangedBlock =
                  isExternallyChanged &&
                  activeChangedIndex !== undefined &&
                  changedBlockCursor === activeChangedIndex;

                const collapseOptions =
                  item.isCollapsibleHeading && onToggleHeadingCollapse
                    ? {
                        isCollapsed: item.isCollapsed,
                        hiddenBlockCount: item.hiddenBlockCount,
                        onToggle: onToggleHeadingCollapse,
                      }
                    : undefined;
                const rendered = renderBlock(item.block, key, blockCtx, collapseOptions);

                if (isExternallyChanged) {
                  return (
                    <div
                      key={key}
                      data-external-changed="true"
                      data-external-changed-active={isActiveChangedBlock ? 'true' : undefined}
                      className={`relative border-l-[3px] border-emerald-500 dark:border-emerald-400 pl-3.5 -ml-3.5 rounded-r-md transition-colors ${
                        isActiveChangedBlock
                          ? 'bg-emerald-100/70 dark:bg-emerald-900/35 ring-1 ring-emerald-400/50'
                          : 'bg-emerald-50/45 dark:bg-emerald-950/25'
                      }`}
                    >
                      {rendered}
                    </div>
                  );
                }

                if (isLargeDocument && item.block.type !== 'mermaidDiagram') {
                  return (
                    <div
                      key={key}
                      className="[content-visibility:auto] [contain-intrinsic-size:auto_120px]"
                    >
                      {rendered}
                    </div>
                  );
                }
                return rendered;
              })}
            </>
          )}
        </article>
      </div>

      {/* Floating Scroll to Top button */}
      {showBackToTop && (
        <button
          type="button"
          onClick={handleScrollToTop}
          aria-label="Scroll to top"
          title="Back to top"
          data-testid="back-to-top-button"
          className="no-print absolute bottom-5 right-5 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border border-[#DCDCD7] dark:border-[#2A3346] bg-white/95 dark:bg-[#161C27]/95 text-[#2B2B28] dark:text-[#E2E8F0] shadow-md hover:bg-[#F4F4F2] dark:hover:bg-[#1E2635] transition-colors"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          <span>Top</span>
        </button>
      )}
    </div>
  );
};
