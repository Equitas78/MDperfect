import React from 'react';
import { FileText } from 'lucide-react';
import type {
  DocumentAst,
  MermaidPalette,
  ReaderFont,
  ReadingWidth,
  ThemeMode,
} from '../../engine/types';
import { renderBlock } from './BlockRenderer';
import { FrontmatterCard } from './FrontmatterCard';

const READING_WIDTH_CLASSES: Record<ReadingWidth, string> = {
  standard: 'max-w-[74ch]',
  wide: 'max-w-[1160px]',
  full: 'max-w-none',
};

interface MarkdownPreviewProps {
  ast: DocumentAst;
  readingWidth: ReadingWidth;
  readerFont: ReaderFont;
  theme: ThemeMode;
  mermaidPalette: MermaidPalette;
  onToggleTask: (line: number) => void;
  onInsertStarter?: () => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  ast,
  readingWidth,
  readerFont,
  theme,
  mermaidPalette,
  onToggleTask,
  onInsertStarter,
  scrollRef,
  onScroll,
}) => {
  const widthClass = READING_WIDTH_CLASSES[readingWidth];
  const bodyFontClass =
    readerFont === 'serif' ? 'font-serif text-[17px]' : 'font-sans text-[15.5px]';

  const blockCtx = {
    theme,
    mermaidPalette,
    wideBreakout: readingWidth === 'standard',
    onToggleTask,
  };

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      data-testid="markdown-preview"
      data-reading-width={readingWidth}
      className="h-full overflow-y-auto bg-white dark:bg-[#0E1116]"
    >
      <article
        className={`mx-auto w-full px-6 sm:px-10 lg:px-14 py-9 sm:py-12 transition-[max-width] duration-200 ${widthClass} ${bodyFontClass}`}
      >
        {ast.frontmatter.length === 0 && ast.blocks.length === 0 ? (
          <div className="py-20 text-center max-w-md mx-auto">
            <div className="mx-auto mb-4 w-11 h-11 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] flex items-center justify-center text-[#63635E] dark:text-[#94A3B8]">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="font-sans text-base font-semibold text-[#141413] dark:text-[#ECEFF4]">
              Empty document
            </h2>
            <p className="mt-1.5 text-sm text-[#63635E] dark:text-[#94A3B8]">
              Start writing Markdown in the editor or insert a structured starter template with
              headings, tables, and a Mermaid diagram.
            </p>
            {onInsertStarter && (
              <button
                type="button"
                onClick={onInsertStarter}
                className="mt-5 px-4 py-2 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
              >
                Insert starter template
              </button>
            )}
          </div>
        ) : (
          <>
            <FrontmatterCard entries={ast.frontmatter} />
            {ast.blocks.map((block, idx) => renderBlock(block, `blk-${idx}-${block.line}`, blockCtx))}
          </>
        )}
      </article>
    </div>
  );
};
