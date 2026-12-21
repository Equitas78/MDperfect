import type { BlockNode, ListItemNode } from '../types';
import { parseInline } from './inlineParser';

export interface ParsedListLine {
  indent: number;
  ordered: boolean;
  start: number;
  checked?: boolean;
  text: string;
}

export interface TaskCounter {
  tasksTotal: number;
  tasksDone: number;
}

export function matchListLine(line: string): ParsedListLine | null {
  const match = line.match(/^(\s*)([-*+]|(\d{1,9})[.)])\s+(.*)$/);
  if (!match) return null;
  const indent = match[1].replace(/\t/g, '  ').length;
  const ordered = Boolean(match[3]);
  const start = ordered ? Number.parseInt(match[3], 10) : 1;
  let rest = match[4];
  let checked: boolean | undefined;

  const taskMatch = rest.match(/^\[([ xX])\]\s+(.*)$/);
  if (taskMatch) {
    checked = taskMatch[1].toLowerCase() === 'x';
    rest = taskMatch[2];
  } else if (/^\[([ xX])\]$/.test(rest)) {
    checked = rest[1].toLowerCase() === 'x';
    rest = '';
  }

  return { indent, ordered, start, checked, text: rest };
}

export function parseList(
  lines: string[],
  startIndex: number,
  baseLineOffset: number,
  first: ParsedListLine,
  ctx: TaskCounter,
): { node: Extract<BlockNode, { type: 'list' }>; nextIndex: number } {
  const baseIndent = first.indent;
  const ordered = first.ordered;
  const start = first.start;
  const listLine = baseLineOffset + startIndex + 1;
  const items: ListItemNode[] = [];

  let i = startIndex;
  while (i < lines.length) {
    if (lines[i].trim() === '') {
      if (i + 1 < lines.length) {
        const peek = matchListLine(lines[i + 1]);
        if (peek && peek.indent === baseIndent && peek.ordered === ordered) {
          i++;
          continue;
        }
      }
      break;
    }

    const parsed = matchListLine(lines[i]);
    if (
      !parsed ||
      parsed.indent < baseIndent ||
      (parsed.indent === baseIndent && parsed.ordered !== ordered)
    ) {
      break;
    }

    if (parsed.indent > baseIndent) {
      if (items.length > 0) {
        const sub = parseList(lines, i, baseLineOffset, parsed, ctx);
        items[items.length - 1].nested.push(sub.node);
        i = sub.nextIndex;
        continue;
      }
      break;
    }

    const itemLine = baseLineOffset + i + 1;
    if (parsed.checked !== undefined) {
      ctx.tasksTotal += 1;
      if (parsed.checked) ctx.tasksDone += 1;
    }

    const textParts = [parsed.text];
    i++;

    while (i < lines.length) {
      const next = lines[i];
      if (next.trim() === '') break;
      if (matchListLine(next)) break;
      const leadingSpaces = next.replace(/\t/g, '  ').match(/^(\s*)/)?.[1].length ?? 0;
      if (leadingSpaces >= baseIndent + 2) {
        textParts.push(next.trim());
        i++;
      } else {
        break;
      }
    }

    items.push({
      line: itemLine,
      checked: parsed.checked,
      children: parseInline(textParts.join(' ')),
      nested: [],
    });
  }

  return {
    node: {
      type: 'list',
      line: listLine,
      ordered,
      start,
      items,
    },
    nextIndex: i,
  };
}

/**
 * Toggle a GFM task list item (`[ ]` <-> `[x]`) on a 1-indexed line without altering other lines.
 */
export function toggleTaskLine(source: string, targetLine: number): string {
  if (targetLine < 1) return source;
  const lines = source.split('\n');
  const idx = targetLine - 1;
  if (idx >= lines.length) return source;

  const line = lines[idx];
  const toggled = line.replace(
    /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/,
    (_full, pre, mark, post) => {
      const next = mark === ' ' ? 'x' : ' ';
      return `${pre}${next}${post}`;
    },
  );

  if (toggled === line) return source;
  const nextLines = [...lines];
  nextLines[idx] = toggled;
  return nextLines.join('\n');
}
