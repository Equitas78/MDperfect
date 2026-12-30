import type { BlockNode, InlineNode, TableAlignment } from '../types';
import { parseInline } from './inlineParser';

/**
 * Split a Markdown table row into cells while respecting escaped pipes and inline code spans.
 */
export function splitTableCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  let inCode = false;
  let codeTicks = 0;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\' && i + 1 < s.length && !inCode) {
      if (s[i + 1] === '|') {
        current += '|';
        i++;
        continue;
      }
      current += ch + s[i + 1];
      i++;
      continue;
    }

    if (ch === '`') {
      let run = 1;
      while (i + run < s.length && s[i + run] === '`') run++;
      if (!inCode) {
        inCode = true;
        codeTicks = run;
      } else if (run === codeTicks) {
        inCode = false;
        codeTicks = 0;
      }
      current += '`'.repeat(run);
      i += run - 1;
      continue;
    }

    if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
      continue;
    }

    current += ch;
  }

  cells.push(current.trim());
  return cells;
}

export function parseTableDelimiterRow(line: string): TableAlignment[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('-') || !trimmed.includes('|')) return null;
  if (!/^\|?[\s:|\-]+\|?$/.test(trimmed)) return null;
  const cells = splitTableCells(trimmed);
  if (cells.length === 0) return null;

  const alignments: TableAlignment[] = [];
  for (const cell of cells) {
    if (!/^:?-+:?$/.test(cell)) {
      return null;
    }
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) alignments.push('center');
    else if (right) alignments.push('right');
    else alignments.push('left');
  }
  return alignments;
}

export function parseTableBlock(
  lines: string[],
  startIndex: number,
  sourceLine: number,
  alignments: TableAlignment[],
): { node: Extract<BlockNode, { type: 'table' }>; nextIndex: number } {
  const headerRaw = splitTableCells(lines[startIndex]);
  const colCount = Math.max(headerRaw.length, alignments.length);
  const normAlignments: TableAlignment[] = Array.from(
    { length: colCount },
    (_, idx) => alignments[idx] ?? 'left',
  );
  const headers = Array.from({ length: colCount }, (_, idx) => parseInline(headerRaw[idx] ?? ''));
  const rows: InlineNode[][][] = [];

  let i = startIndex + 2;
  while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
    const rowRaw = splitTableCells(lines[i]);
    const cells = Array.from({ length: colCount }, (_, idx) => parseInline(rowRaw[idx] ?? ''));
    rows.push(cells);
    i++;
  }

  return {
    node: {
      type: 'table',
      line: sourceLine,
      alignments: normAlignments,
      headers,
      rows,
    },
    nextIndex: i,
  };
}
