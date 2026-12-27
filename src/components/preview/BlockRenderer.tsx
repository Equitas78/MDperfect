import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Info,
  Lightbulb,
  OctagonAlert,
} from 'lucide-react';
import type { BlockNode, CalloutVariant, MermaidPalette, ThemeMode } from '../../engine/types';
import { assertNever } from '../../utils/assertNever';
import { MermaidDiagram } from '../mermaid/MermaidDiagram';
import { CodeBlock } from './CodeBlock';
import { renderInlines } from './InlineRenderer';
import { TableBlock } from './TableBlock';

const HEADING_CLASSES: Record<1 | 2 | 3 | 4 | 5 | 6, string> = {
  1: 'font-sans text-3xl sm:text-[2.15rem] font-bold tracking-tight text-[#141413] dark:text-[#F8FAFC] leading-[1.2] mt-2 mb-5 pb-3 border-b border-[#E5E5E1] dark:border-[#232936] text-balance',
  2: 'font-sans text-xl sm:text-[1.45rem] font-semibold tracking-tight text-[#141413] dark:text-[#F8FAFC] leading-[1.3] mt-10 mb-3.5 text-balance',
  3: 'font-sans text-lg sm:text-[1.15rem] font-semibold tracking-tight text-[#141413] dark:text-[#F1F5F9] leading-[1.35] mt-8 mb-2.5',
  4: 'font-sans text-base font-semibold text-[#141413] dark:text-[#F1F5F9] mt-6 mb-2',
  5: 'font-sans text-sm font-semibold text-[#3F3F3C] dark:text-[#CBD5E1] mt-5 mb-1.5',
  6: 'font-sans text-sm font-medium text-[#63635E] dark:text-[#94A3B8] mt-4 mb-1.5',
};

const CALLOUT_STYLES: Record<
  CalloutVariant,
  { container: string; title: string; Icon: React.FC<{ className?: string }> }
> = {
  note: {
    container: 'border-blue-200/90 bg-blue-50/55 dark:border-blue-500/25 dark:bg-blue-950/25',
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
    container: 'border-rose-200/90 bg-rose-50/60 dark:border-rose-500/25 dark:bg-rose-950/25',
    title: 'text-rose-900 dark:text-rose-300',
    Icon: OctagonAlert,
  },
};

export interface BlockRenderContext {
  theme: ThemeMode;
  mermaidPalette: MermaidPalette;
  wideBreakout: boolean;
  onToggleTask: (line: number) => void;
}

export interface HeadingCollapseOptions {
  isCollapsed: boolean;
  hiddenBlockCount: number;
  onToggle: (headingId: string) => void;
}

export function renderBlock(
  block: BlockNode,
  key: string,
  ctx: BlockRenderContext,
  headingCollapse?: HeadingCollapseOptions,
): React.ReactNode {
  switch (block.type) {
    case 'heading': {
      const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      if (headingCollapse) {
        return (
          <Tag
            key={key}
            id={block.id}
            data-source-line={block.line}
            className={`${HEADING_CLASSES[block.level]} scroll-mt-6 group flex items-baseline gap-1.5`}
          >
            <button
              type="button"
              onClick={() => headingCollapse.onToggle(block.id)}
              aria-expanded={!headingCollapse.isCollapsed}
              aria-label={
                headingCollapse.isCollapsed ? 'Expand section' : 'Collapse section'
              }
              title={headingCollapse.isCollapsed ? 'Expand section' : 'Collapse section'}
              className={`no-print inline-flex items-center justify-center w-5 h-5 -ml-6 rounded text-[#787872] dark:text-[#7D8590] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2635] hover:text-[#141413] dark:hover:text-[#F8FAFC] transition-opacity shrink-0 self-center ${
                headingCollapse.isCollapsed
                  ? 'opacity-100 text-[#2563EB] dark:text-[#60A5FA]'
                  : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
              }`}
            >
              {headingCollapse.isCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="flex-1 min-w-0">{renderInlines(block.children, key)}</span>
            {headingCollapse.isCollapsed && headingCollapse.hiddenBlockCount > 0 && (
              <span className="no-print text-[11px] font-sans font-normal text-[#787872] dark:text-[#7D8590] shrink-0 self-center">
                ({headingCollapse.hiddenBlockCount}{' '}
                {headingCollapse.hiddenBlockCount === 1 ? 'block' : 'blocks'} hidden)
              </span>
            )}
          </Tag>
        );
      }

      return (
        <Tag
          key={key}
          id={block.id}
          data-source-line={block.line}
          className={`${HEADING_CLASSES[block.level]} scroll-mt-6 group`}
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
      return <CodeBlock key={key} language={block.language} code={block.code} line={block.line} />;

    case 'mermaidDiagram':
      return (
        <MermaidDiagram
          key={block.id}
          diagramId={block.id}
          code={block.code}
          theme={ctx.theme}
          palette={ctx.mermaidPalette}
          line={block.line}
          wideBreakout={ctx.wideBreakout}
        />
      );

    case 'blockquote':
      return (
        <blockquote
          key={key}
          data-source-line={block.line}
          className="my-6 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] px-5 py-4 text-[#3F3F3C] dark:text-[#CBD5E1] [&>p:first-child]:mt-0 [&>p:last-child]:mb-0"
        >
          {block.children.map((child, idx) => renderBlock(child, `${key}-bq-${idx}`, ctx))}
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
            {block.children.map((child, idx) => renderBlock(child, `${key}-co-${idx}`, ctx))}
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
                    onChange={() => ctx.onToggleTask(item.line)}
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
                  {item.nested.map((sub, sIdx) =>
                    renderBlock(sub, `${key}-li-${idx}-sub-${sIdx}`, ctx),
                  )}
                </div>
              )}
            </li>
          ))}
        </ListTag>
      );
    }

    case 'table':
      return (
        <TableBlock
          key={key}
          blockKey={key}
          line={block.line}
          alignments={block.alignments}
          headers={block.headers}
          rows={block.rows}
          wideBreakout={ctx.wideBreakout}
        />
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

    default:
      return assertNever(block);
  }
}
