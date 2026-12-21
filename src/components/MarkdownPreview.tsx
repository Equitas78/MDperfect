import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Info,
  Lightbulb,
  OctagonAlert,
  ImageOff,
  FileText,
} from 'lucide-react';
import type {
  BlockNode,
  CalloutVariant,
  DocumentAst,
  InlineNode,
  ReaderFont,
  ReadingWidth,
  ThemeMode,
} from '../engine/types';
import { CodeBlock } from './CodeBlock';
import { MermaidDiagram } from './MermaidDiagram';

interface MarkdownPreviewProps {
  ast: DocumentAst;
  readingWidth: ReadingWidth;
  readerFont: ReaderFont;
  theme: ThemeMode;
  onToggleTask: (line: number) => void;
  onInsertStarter?: () => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
}

const CALLOUT_STYLES: Record<
  CalloutVariant,
  { container: string; title: string; Icon: React.FC<{ className?: string }> }
> = {
  note: {
    container:
      'border-blue-200/90 bg-blue-50/55 dark:border-blue-500/25 dark:bg-blue-950/25',
    title: 'text-blue-800 dark:text-blue-300',
    Icon: Info,
  },
  tip: {
    container:
      'border-emerald-200/90 bg-emerald-50/55 dark:border-emerald-500/25 dark:bg-emerald-950/25',
    title: 'text-emerald-800 dark:text-emerald-300',
    Icon: Lightbulb,
  },
  important: {
    container:
      'border-indigo-200/90 bg-indigo-50/55 dark:border-indigo-500/25 dark:bg-indigo-950/25',
    title: 'text-indigo-800 dark:text-indigo-300',
    Icon: AlertCircle,
  },
  warning: {
    container:
      'border-amber-200/90 bg-amber-50/60 dark:border-amber-500/25 dark:bg-amber-950/25',
    title: 'text-amber-900 dark:text-amber-300',
    Icon: AlertTriangle,
  },
  caution: {
    container:
      'border-rose-200/90 bg-rose-50/60 dark:border-rose-500/25 dark:bg-rose-950/25',
    title: 'text-rose-900 dark:text-rose-300',
    Icon: OctagonAlert,
  },
};

const ResilientImage: React.FC<{ src: string; alt: string; title?: string }> = ({
  src,
  alt,
  title,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src || src === '#') {
    return (
      <span className="my-4 inline-flex items-center gap-2.5 rounded-lg border border-[#E5E5E1] dark:border-[#232936] bg-[#F4F4F2] dark:bg-[#141820] px-4 py-3 text-xs text-[#63635E] dark:text-[#94A3B8]">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>{alt || 'Image unavailable'}</span>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      title={title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="my-5 max-w-full rounded-xl border border-[#E5E5E1] dark:border-[#232936]"
    />
  );
};

function renderInlines(nodes: InlineNode[], keyPrefix: string): React.ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'strong':
        return (
          <strong key={key} className="font-semibold text-[#141413] dark:text-[#F8FAFC]">
            {renderInlines(node.children, key)}
          </strong>
        );
      case 'emphasis':
        return (
          <em key={key} className="italic">
            {renderInlines(node.children, key)}
          </em>
        );
      case 'strikethrough':
        return (
          <del key={key} className="line-through opacity-70">
            {renderInlines(node.children, key)}
          </del>
        );
      case 'code':
        return (
          <code
            key={key}
            className="font-mono text-[0.86em] px-1.5 py-0.5 rounded-md bg-[#F0F0EC] dark:bg-[#1B2230] text-[#141413] dark:text-[#E2E8F0] border border-[#E5E5E1]/80 dark:border-[#2A3346]"
          >
            {node.value}
          </code>
        );
      case 'link': {
        const external = node.href.startsWith('http://') || node.href.startsWith('https://');
        return (
          <a
            key={key}
            href={node.href}
            title={node.title}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            className="text-[#2563EB] dark:text-[#60A5FA] underline decoration-[#2563EB]/35 dark:decoration-[#60A5FA]/40 underline-offset-3 hover:decoration-[#2563EB] dark:hover:decoration-[#60A5FA] transition-colors"
          >
            {renderInlines(node.children, key)}
          </a>
        );
      }
      case 'image':
        return <ResilientImage key={key} src={node.src} alt={node.alt} title={node.title} />;
      case 'footnoteRef':
        return (
          <sup key={key} className="ml-0.5 font-mono text-[11px]">
            <a
              href={`#fn-${node.label}`}
              className="text-[#2563EB] dark:text-[#60A5FA] hover:underline"
            >
              [{node.label}]
            </a>
          </sup>
        );
      case 'lineBreak':
        return <br key={key} />;
    }
  });
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  ast,
  readingWidth,
  readerFont,
  theme,
  onToggleTask,
  onInsertStarter,
  scrollRef,
  onScroll,
}) => {
  const widthClass =
    readingWidth === 'standard'
      ? 'max-w-[74ch]'
      : readingWidth === 'wide'
        ? 'max-w-[1160px]'
        : 'max-w-none';

  const wideBreakout = readingWidth === 'standard';
  const bodyFontClass = readerFont === 'serif' ? 'font-serif text-[17px]' : 'font-sans text-[15.5px]';

  const renderBlock = (block: BlockNode, key: string): React.ReactNode => {
    switch (block.type) {
      case 'heading': {
        const headingClasses: Record<number, string> = {
          1: 'font-sans text-3xl sm:text-[2.15rem] font-bold tracking-tight text-[#141413] dark:text-[#F8FAFC] leading-[1.2] mt-2 mb-5 pb-3 border-b border-[#E5E5E1] dark:border-[#232936] text-balance',
          2: 'font-sans text-xl sm:text-[1.45rem] font-semibold tracking-tight text-[#141413] dark:text-[#F8FAFC] leading-[1.3] mt-10 mb-3.5 text-balance',
          3: 'font-sans text-lg sm:text-[1.15rem] font-semibold tracking-tight text-[#141413] dark:text-[#F1F5F9] leading-[1.35] mt-8 mb-2.5',
          4: 'font-sans text-base font-semibold text-[#141413] dark:text-[#F1F5F9] mt-6 mb-2',
          5: 'font-sans text-sm font-semibold text-[#3F3F3C] dark:text-[#CBD5E1] mt-5 mb-1.5',
          6: 'font-sans text-sm font-medium text-[#63635E] dark:text-[#94A3B8] mt-4 mb-1.5',
        };
        const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
        return (
          <Tag
            key={key}
            id={block.id}
            data-source-line={block.line}
            className={`${headingClasses[block.level]} scroll-mt-6 group`}
          >
            {renderInlines(block.children, key)}
          </Tag>
        );
      }

      case 'paragraph':
        return (
          <p
            key={key}
            data-source-line={block.line}
            className="my-4 leading-[1.72] text-[#2A2A28] dark:text-[#D5DCE6]"
          >
            {renderInlines(block.children, key)}
          </p>
        );

      case 'codeBlock':
        return (
          <CodeBlock key={key} language={block.language} code={block.code} line={block.line} />
        );

      case 'mermaidDiagram':
        return (
          <MermaidDiagram
            key={block.id}
            diagramId={block.id}
            code={block.code}
            theme={theme}
            line={block.line}
            wideBreakout={wideBreakout}
          />
        );

      case 'blockquote':
        return (
          <blockquote
            key={key}
            data-source-line={block.line}
            className="my-6 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] px-5 py-4 text-[#3F3F3C] dark:text-[#CBD5E1] [&>p:first-child]:mt-0 [&>p:last-child]:mb-0"
          >
            {block.children.map((child, idx) => renderBlock(child, `${key}-bq-${idx}`))}
          </blockquote>
        );

      case 'callout': {
        const style = CALLOUT_STYLES[block.variant];
        const Icon = style.Icon;
        return (
          <aside
            key={key}
            data-source-line={block.line}
            aria-label={block.title}
            className={`my-6 rounded-xl border px-5 py-4 ${style.container}`}
          >
            <div className={`flex items-center gap-2 text-xs font-semibold mb-1.5 ${style.title}`}>
              <Icon className="w-4 h-4 shrink-0" />
              <span>{block.title}</span>
            </div>
            <div className="text-[14.5px] leading-[1.65] text-[#2A2A28] dark:text-[#E2E8F0] [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
              {block.children.map((child, idx) => renderBlock(child, `${key}-co-${idx}`))}
            </div>
          </aside>
        );
      }

      case 'list': {
        const hasTasks = block.items.some((item) => item.checked !== undefined);
        const ListTag = block.ordered ? 'ol' : 'ul';
        return (
          <ListTag
            key={key}
            start={block.ordered ? block.start : undefined}
            data-source-line={block.line}
            className={`my-4 space-y-2 leading-[1.68] text-[#2A2A28] dark:text-[#D5DCE6] ${
              hasTasks
                ? 'list-none pl-0'
                : block.ordered
                  ? 'list-decimal pl-6 marker:text-[#63635E] dark:marker:text-[#94A3B8] marker:font-mono marker:text-[0.88em]'
                  : 'list-disc pl-6 marker:text-[#8A8A84] dark:marker:text-[#64748B]'
            }`}
          >
            {block.items.map((item, idx) => (
              <li key={`${key}-li-${idx}`} data-source-line={item.line} className="pl-0.5">
                {item.checked !== undefined ? (
                  <label className="inline-flex items-start gap-2.5 cursor-pointer select-none group">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={() => onToggleTask(item.line)}
                      className="mt-1.5 h-4 w-4 rounded border-[#C8C8C2] dark:border-[#3B485E] accent-[#2563EB] cursor-pointer shrink-0"
                    />
                    <span
                      className={
                        item.checked
                          ? 'line-through text-[#787872] dark:text-[#7D8590]'
                          : 'text-[#1F1F1D] dark:text-[#E6EDF3]'
                      }
                    >
                      {renderInlines(item.children, `${key}-li-${idx}`)}
                    </span>
                  </label>
                ) : (
                  <span>{renderInlines(item.children, `${key}-li-${idx}`)}</span>
                )}
                {item.nested.length > 0 && (
                  <div className="mt-1.5 ml-4">
                    {item.nested.map((sub, sIdx) => renderBlock(sub, `${key}-li-${idx}-sub-${sIdx}`))}
                  </div>
                )}
              </li>
            ))}
          </ListTag>
        );
      }

      case 'table':
        return (
          <div
            key={key}
            data-source-line={block.line}
            className={`my-7 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-x-auto ${
              wideBreakout ? 'xl:-mx-12' : ''
            }`}
          >
            <table className="w-full border-collapse text-sm font-sans">
              <thead>
                <tr className="border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#10141C]">
                  {block.headers.map((cell, cIdx) => {
                    const align = block.alignments[cIdx] ?? 'left';
                    const alignClass =
                      align === 'center'
                        ? 'text-center'
                        : align === 'right'
                          ? 'text-right'
                          : 'text-left';
                    return (
                      <th
                        key={`${key}-th-${cIdx}`}
                        className={`px-4 py-3 font-semibold text-xs text-[#3F3F3C] dark:text-[#CBD5E1] whitespace-nowrap ${alignClass}`}
                      >
                        {renderInlines(cell, `${key}-th-${cIdx}`)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECE8] dark:divide-[#1F2633]">
                {block.rows.map((row, rIdx) => (
                  <tr
                    key={`${key}-tr-${rIdx}`}
                    className="hover:bg-[#FAFAF8] dark:hover:bg-[#19202C] transition-colors"
                  >
                    {row.map((cell, cIdx) => {
                      const align = block.alignments[cIdx] ?? 'left';
                      const alignClass =
                        align === 'center'
                          ? 'text-center'
                          : align === 'right'
                            ? 'text-right tabular-nums'
                            : 'text-left';
                      return (
                        <td
                          key={`${key}-td-${rIdx}-${cIdx}`}
                          className={`px-4 py-3 text-[#2A2A28] dark:text-[#D5DCE6] align-top ${alignClass}`}
                        >
                          {renderInlines(cell, `${key}-td-${rIdx}-${cIdx}`)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'thematicBreak':
        return (
          <hr
            key={key}
            data-source-line={block.line}
            className="my-9 border-0 border-t border-[#E5E5E1] dark:border-[#232936]"
          />
        );

      case 'footnotes':
        return (
          <section
            key={key}
            aria-label="Footnotes"
            data-source-line={block.line}
            className="mt-12 pt-6 border-t border-[#E5E5E1] dark:border-[#232936] text-xs text-[#63635E] dark:text-[#94A3B8]"
          >
            <h2 className="font-sans text-xs font-semibold text-[#3F3F3C] dark:text-[#CBD5E1] mb-3">
              Footnotes
            </h2>
            <ol className="space-y-2 list-decimal pl-5">
              {block.items.map((fn) => (
                <li key={fn.label} id={`fn-${fn.label}`} className="leading-relaxed">
                  <span className="font-mono text-[11px] mr-1.5 text-[#3F3F3C] dark:text-[#CBD5E1]">
                    [{fn.label}]
                  </span>
                  {renderInlines(fn.content, `fn-${fn.label}`)}
                </li>
              ))}
            </ol>
          </section>
        );
    }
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
        {ast.blocks.length === 0 ? (
          <div className="py-20 text-center max-w-md mx-auto">
            <div className="mx-auto mb-4 w-11 h-11 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] flex items-center justify-center text-[#63635E] dark:text-[#94A3B8]">
              <FileText className="w-5 h-5" />
            </div>
            <h2 className="font-sans text-base font-semibold text-[#141413] dark:text-[#ECEFF4]">
              Empty document
            </h2>
            <p className="mt-1.5 text-sm text-[#63635E] dark:text-[#94A3B8]">
              Start writing Markdown in the editor or insert a structured starter template with headings, tables, and a Mermaid diagram.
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
          ast.blocks.map((block, idx) => renderBlock(block, `blk-${idx}-${block.line}`))
        )}
      </article>
    </div>
  );
};
