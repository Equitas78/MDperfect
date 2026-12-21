import React, { useMemo } from 'react';
import {
  tokenizeMarkdownForEditor,
  type HighlightTokenKind,
} from '../../engine/editor/markdownHighlighter';

/**
 * Pure color and zero-padding background classes so glyph advance widths
 * match the transparent-text textarea pixel-for-pixel across all platforms.
 */
const TOKEN_CLASS: Record<HighlightTokenKind, string> = {
  plain: 'text-[#141413] dark:text-[#E6EDF3]',
  frontmatterDelim: 'text-[#9B9B94] dark:text-[#64748B]',
  frontmatterKey: 'text-[#7C3AED] dark:text-[#C4B5FD]',
  frontmatterVal: 'text-[#0F766E] dark:text-[#5EEAD4]',
  headingMarker: 'text-[#2563EB]/65 dark:text-[#60A5FA]/70',
  headingText: 'text-[#1D4ED8] dark:text-[#93C5FD]',
  fence: 'text-[#9333EA] dark:text-[#C084FC]',
  codeBlock: 'text-[#374151] dark:text-[#94A3B8]',
  mermaidBlock: 'text-[#0F766E] dark:text-[#67E8F9]',
  blockquote: 'text-[#63635E] dark:text-[#94A3B8]',
  callout: 'text-[#2563EB] dark:text-[#60A5FA]',
  listMarker: 'text-[#D97706] dark:text-[#FBBF24]',
  taskChecked: 'text-[#059669] dark:text-[#34D399]',
  taskUnchecked: 'text-[#D97706] dark:text-[#FBBF24]',
  tablePipe: 'text-[#9B9B94] dark:text-[#64748B]',
  strong: 'text-[#111827] dark:text-[#FFFFFF] bg-[#EAEAE4]/65 dark:bg-[#1E293B]/75',
  emphasis: 'text-[#4F46E5] dark:text-[#A5B4FC]',
  strike: 'text-[#787872] dark:text-[#64748B] line-through',
  highlight: 'text-[#713F12] dark:text-[#FEF08A] bg-amber-200/55 dark:bg-amber-400/20',
  inlineCode: 'text-[#B45309] dark:text-[#FDBA74] bg-[#EFEFEA] dark:bg-[#1B2230]',
  linkLabel: 'text-[#2563EB] dark:text-[#60A5FA]',
  linkUrl: 'text-[#64748B] dark:text-[#7D8590]',
  htmlTag: 'text-[#BE185D] dark:text-[#F472B6]',
  hr: 'text-[#9B9B94] dark:text-[#475569]',
};

interface SyntaxOverlayProps {
  content: string;
  wordWrap: boolean;
  overlayRef: React.RefObject<HTMLPreElement | null>;
}

export const SyntaxOverlay: React.FC<SyntaxOverlayProps> = ({
  content,
  wordWrap,
  overlayRef,
}) => {
  const tokenizedLines = useMemo(() => tokenizeMarkdownForEditor(content), [content]);

  return (
    <pre
      ref={overlayRef}
      aria-hidden="true"
      data-testid="editor-syntax-overlay"
      className={`pointer-events-none select-none absolute inset-0 m-0 px-6 py-6 font-mono text-[13.5px] leading-[24px] overflow-hidden ${
        wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
      }`}
    >
      {tokenizedLines.map((segments, lineIdx) => (
        <React.Fragment key={lineIdx}>
          {segments.map((seg, segIdx) => (
            <span key={segIdx} className={TOKEN_CLASS[seg.kind]}>
              {seg.text}
            </span>
          ))}
          {lineIdx < tokenizedLines.length - 1 ? '\n' : ' '}
        </React.Fragment>
      ))}
    </pre>
  );
};
