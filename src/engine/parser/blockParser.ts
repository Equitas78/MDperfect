import type { BlockNode, CalloutVariant, DocumentAst, FootnoteDef, OutlineItem } from '../types';
import { countWords, WORDS_PER_MINUTE } from '../../utils/textUtils';
import { extractFrontmatter } from './frontmatterParser';
import { parseInline } from './inlineParser';
import { matchListLine, parseList } from './listParser';
import { flattenInlineText, slugifyHeading } from './sanitize';
import { parseTableBlock, parseTableDelimiterRow } from './tableParser';

const CALLOUT_PREFIXES: Array<{ marker: string; variant: CalloutVariant; title: string }> = [
  { marker: '[!NOTE]', variant: 'note', title: 'Note' },
  { marker: '[!TIP]', variant: 'tip', title: 'Tip' },
  { marker: '[!IMPORTANT]', variant: 'important', title: 'Important' },
  { marker: '[!WARNING]', variant: 'warning', title: 'Warning' },
  { marker: '[!CAUTION]', variant: 'caution', title: 'Caution' },
];

interface ParseContext {
  outline: OutlineItem[];
  slugCounts: Map<string, number>;
  footnotes: FootnoteDef[];
  diagrams: number;
  tables: number;
  tasksTotal: number;
  tasksDone: number;
}

function isThematicBreak(line: string): boolean {
  return /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line);
}

function isBlockBoundary(lines: string[], idx: number): boolean {
  const line = lines[idx];
  if (line.trim() === '') return true;
  if (/^\s{0,3}(#{1,6})\s+/.test(line)) return true;
  if (/^\s{0,3}(`{3,}|~{3,})/.test(line)) return true;
  if (/^\s{0,3}>/.test(line)) return true;
  if (isThematicBreak(line)) return true;
  if (matchListLine(line)) return true;
  if (/^\[\^([^\]]+)\]:\s*(.*)$/.test(line)) return true;
  if (
    idx + 1 < lines.length &&
    line.includes('|') &&
    parseTableDelimiterRow(lines[idx + 1]) !== null
  ) {
    return true;
  }
  return false;
}

function parseBlocks(lines: string[], baseLineOffset: number, ctx: ParseContext): BlockNode[] {
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const sourceLine = baseLineOffset + i + 1;

    if (line.trim() === '') {
      i++;
      continue;
    }

    // Footnote definition: [^label]: text
    const fnMatch = line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
    if (fnMatch) {
      const label = fnMatch[1].trim();
      const parts = [fnMatch[2]];
      i++;
      while (i < lines.length && /^(?:\s{2,}|\t)/.test(lines[i]) && lines[i].trim() !== '') {
        parts.push(lines[i].trim());
        i++;
      }
      ctx.footnotes.push({ label, content: parseInline(parts.join(' ').trim()) });
      continue;
    }

    // Fenced code block or Mermaid diagram
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const language = (fenceMatch[2].trim().split(/\s+/)[0] ?? '').toLowerCase();
      const codeLines: string[] = [];
      const closeRe = new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`);
      i++;
      while (i < lines.length) {
        if (closeRe.test(lines[i])) {
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      const code = codeLines.join('\n');
      if (language === 'mermaid') {
        ctx.diagrams += 1;
        blocks.push({
          type: 'mermaidDiagram',
          id: `mermaid-${sourceLine}-${ctx.diagrams}`,
          line: sourceLine,
          code,
        });
      } else {
        blocks.push({ type: 'codeBlock', line: sourceLine, language, code });
      }
      continue;
    }

    // ATX Heading (# .. ######)
    const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+\s*)?$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const children = parseInline(headingMatch[2].trim());
      const plain = flattenInlineText(children);
      const id = slugifyHeading(plain, ctx.slugCounts);
      ctx.outline.push({ id, level, text: plain, line: sourceLine });
      blocks.push({ type: 'heading', id, level, line: sourceLine, children });
      i++;
      continue;
    }

    if (isThematicBreak(line)) {
      blocks.push({ type: 'thematicBreak', line: sourceLine });
      i++;
      continue;
    }

    // GFM Table
    if (i + 1 < lines.length && line.includes('|')) {
      const alignments = parseTableDelimiterRow(lines[i + 1]);
      if (alignments) {
        ctx.tables += 1;
        const table = parseTableBlock(lines, i, sourceLine, alignments);
        blocks.push(table.node);
        i = table.nextIndex;
        continue;
      }
    }

    // Blockquote & GFM Callout (> [!NOTE], etc.)
    if (/^\s{0,3}>/.test(line)) {
      const quoteLines: string[] = [];
      const startOffset = baseLineOffset + i;
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i++;
      }
      const firstLineTrim = (quoteLines[0] ?? '').trim();
      const calloutDef = CALLOUT_PREFIXES.find((c) => firstLineTrim.startsWith(c.marker));
      if (calloutDef) {
        const remainder = firstLineTrim.slice(calloutDef.marker.length).trim();
        const bodyLines = remainder ? [remainder, ...quoteLines.slice(1)] : quoteLines.slice(1);
        blocks.push({
          type: 'callout',
          line: sourceLine,
          variant: calloutDef.variant,
          title: calloutDef.title,
          children: parseBlocks(bodyLines, startOffset, ctx),
        });
      } else {
        blocks.push({
          type: 'blockquote',
          line: sourceLine,
          children: parseBlocks(quoteLines, startOffset, ctx),
        });
      }
      continue;
    }

    // Lists
    const firstList = matchListLine(line);
    if (firstList) {
      const listBlock = parseList(lines, i, baseLineOffset, firstList, ctx);
      blocks.push(listBlock.node);
      i = listBlock.nextIndex;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [line];
    i++;
    while (i < lines.length && !isBlockBoundary(lines, i)) {
      paraLines.push(lines[i]);
      i++;
    }
    const paraText = paraLines
      .map((l, idx) => (idx < paraLines.length - 1 ? l.replace(/ {2,}$/, '\n') : l))
      .join(' ')
      .replace(/ \n /g, '\n');

    blocks.push({
      type: 'paragraph',
      line: sourceLine,
      children: parseInline(paraText.trim()),
    });
  }

  return blocks;
}

/**
 * Pure TypeScript spec-parity implementation of the Rust `md-perfect-engine` crate.
 */
export function parseMarkdown(source: string): DocumentAst {
  const normalized = source.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const { entries: frontmatter, bodyStartIndex } = extractFrontmatter(lines);
  const bodyLines = bodyStartIndex > 0 ? lines.slice(bodyStartIndex) : lines;

  const ctx: ParseContext = {
    outline: [],
    slugCounts: new Map(),
    footnotes: [],
    diagrams: 0,
    tables: 0,
    tasksTotal: 0,
    tasksDone: 0,
  };

  const blocks = parseBlocks(bodyLines, bodyStartIndex, ctx);

  if (ctx.footnotes.length > 0) {
    blocks.push({
      type: 'footnotes',
      line: lines.length,
      items: ctx.footnotes,
    });
  }

  const words = countWords(bodyLines.join('\n'));
  const chars = normalized.length;
  const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));

  return {
    frontmatter,
    blocks,
    outline: ctx.outline,
    stats: {
      words,
      chars,
      lines: lines.length,
      readingMinutes,
      headings: ctx.outline.length,
      diagrams: ctx.diagrams,
      tables: ctx.tables,
      tasksTotal: ctx.tasksTotal,
      tasksDone: ctx.tasksDone,
    },
    engine: 'ts-parity',
  };
}
