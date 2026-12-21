import type {
  BlockNode,
  CalloutVariant,
  DocumentAst,
  FootnoteDef,
  InlineNode,
  ListItemNode,
  OutlineItem,
  TableAlignment,
} from './types';

export function sanitizeHref(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '#';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('#') ||
    lower.startsWith('/') ||
    lower.startsWith('./') ||
    lower.startsWith('../')
  ) {
    return trimmed;
  }
  return '#';
}

export function slugifyHeading(text: string, counts: Map<string, number>): string {
  const base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slug = base || 'section';
  const prev = counts.get(slug) ?? 0;
  counts.set(slug, prev + 1);
  return prev === 0 ? slug : `${slug}-${prev}`;
}

export function flattenInlineText(nodes: InlineNode[]): string {
  let out = '';
  for (const node of nodes) {
    switch (node.type) {
      case 'text':
      case 'code':
        out += node.value;
        break;
      case 'strong':
      case 'emphasis':
      case 'strikethrough':
      case 'link':
        out += flattenInlineText(node.children);
        break;
      case 'image':
        out += node.alt;
        break;
      case 'footnoteRef':
        out += `[${node.label}]`;
        break;
      case 'lineBreak':
        out += ' ';
        break;
    }
  }
  return out;
}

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

function parseTableDelimiterRow(line: string): TableAlignment[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return null;
  if (!/^\|?[\s:|\-]+\|?$/.test(trimmed)) return null;
  const cells = splitTableCells(trimmed);
  if (cells.length === 0) return null;

  const alignments: TableAlignment[] = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) {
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

function findMatchingBracket(text: string, openIndex: number, openChar: string, closeChar: string): number {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i++;
      continue;
    }
    if (text[i] === openChar) depth++;
    else if (text[i] === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseLinkDestination(raw: string): { url: string; title?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { url: '' };
  const titleMatch = trimmed.match(/^(\S+)\s+["']([^"']*)["']$/);
  if (titleMatch) {
    return { url: titleMatch[1].replace(/^<|>$/g, ''), title: titleMatch[2] };
  }
  return { url: trimmed.replace(/^<|>$/g, '') };
}

export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let buf = '';

  const flushText = () => {
    if (buf) {
      nodes.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // Escaped character
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!|>~]/.test(text[i + 1])) {
      buf += text[i + 1];
      i += 2;
      continue;
    }

    // Hard line break (two spaces + newline or bare newline inside paragraph)
    if (ch === '\n') {
      flushText();
      nodes.push({ type: 'lineBreak' });
      i++;
      continue;
    }

    // Inline code span (` or ``)
    if (ch === '`') {
      let ticks = 1;
      while (i + ticks < text.length && text[i + ticks] === '`') ticks++;
      const delimiter = '`'.repeat(ticks);
      const closeIdx = text.indexOf(delimiter, i + ticks);
      if (closeIdx !== -1) {
        flushText();
        let codeVal = text.slice(i + ticks, closeIdx);
        if (codeVal.length >= 2 && codeVal.startsWith(' ') && codeVal.endsWith(' ') && codeVal.trim().length > 0) {
          codeVal = codeVal.slice(1, -1);
        }
        nodes.push({ type: 'code', value: codeVal });
        i = closeIdx + ticks;
        continue;
      }
    }

    // Image: ![alt](src "title")
    if (ch === '!' && text[i + 1] === '[') {
      const closeBracket = findMatchingBracket(text, i + 1, '[', ']');
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const closeParen = findMatchingBracket(text, closeBracket + 1, '(', ')');
        if (closeParen !== -1) {
          flushText();
          const alt = text.slice(i + 2, closeBracket);
          const { url, title } = parseLinkDestination(text.slice(closeBracket + 2, closeParen));
          nodes.push({
            type: 'image',
            src: sanitizeHref(url),
            alt,
            title,
          });
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Footnote reference: [^label]
    if (ch === '[' && text[i + 1] === '^') {
      const closeBracket = text.indexOf(']', i + 2);
      if (closeBracket !== -1 && text[closeBracket + 1] !== ':') {
        const label = text.slice(i + 2, closeBracket).trim();
        if (label && !/\s/.test(label)) {
          flushText();
          nodes.push({ type: 'footnoteRef', label });
          i = closeBracket + 1;
          continue;
        }
      }
    }

    // Link: [label](url "title")
    if (ch === '[') {
      const closeBracket = findMatchingBracket(text, i, '[', ']');
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const closeParen = findMatchingBracket(text, closeBracket + 1, '(', ')');
        if (closeParen !== -1) {
          flushText();
          const inner = text.slice(i + 1, closeBracket);
          const { url, title } = parseLinkDestination(text.slice(closeBracket + 2, closeParen));
          nodes.push({
            type: 'link',
            href: sanitizeHref(url),
            title,
            children: parseInline(inner),
          });
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Angle-bracket autolink: <https://example.com>
    if (ch === '<') {
      const rest = text.slice(i);
      const autoMatch = rest.match(/^<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/i);
      if (autoMatch) {
        flushText();
        const url = autoMatch[1];
        nodes.push({
          type: 'link',
          href: sanitizeHref(url),
          children: [{ type: 'text', value: url.replace(/^mailto:/i, '') }],
        });
        i += autoMatch[0].length;
        continue;
      }
    }

    // Bold + Italic: ***text*** or ___text___
    if ((text.startsWith('***', i) || text.startsWith('___', i)) && text[i + 3] && text[i + 3] !== ' ') {
      const marker = text.slice(i, i + 3);
      const closeIdx = text.indexOf(marker, i + 3);
      if (closeIdx !== -1 && text[closeIdx - 1] !== ' ') {
        flushText();
        nodes.push({
          type: 'strong',
          children: [{ type: 'emphasis', children: parseInline(text.slice(i + 3, closeIdx)) }],
        });
        i = closeIdx + 3;
        continue;
      }
    }

    // Bold: **text** or __text__
    if ((text.startsWith('**', i) || text.startsWith('__', i)) && text[i + 2] && text[i + 2] !== ' ') {
      const marker = text.slice(i, i + 2);
      const closeIdx = text.indexOf(marker, i + 2);
      if (closeIdx !== -1 && text[closeIdx - 1] !== ' ') {
        flushText();
        nodes.push({
          type: 'strong',
          children: parseInline(text.slice(i + 2, closeIdx)),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Strikethrough: ~~text~~
    if (text.startsWith('~~', i) && text[i + 2] && text[i + 2] !== ' ') {
      const closeIdx = text.indexOf('~~', i + 2);
      if (closeIdx !== -1 && text[closeIdx - 1] !== ' ') {
        flushText();
        nodes.push({
          type: 'strikethrough',
          children: parseInline(text.slice(i + 2, closeIdx)),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // Italic: *text* or _text_ (avoiding snake_case mid-word underscores)
    if ((ch === '*' || ch === '_') && text[i + 1] && text[i + 1] !== ' ' && text[i + 1] !== ch) {
      const prevChar = i > 0 ? text[i - 1] : '';
      const validUnderscoreStart = ch !== '_' || !/[\p{L}\p{N}]/u.test(prevChar);
      if (validUnderscoreStart) {
        let closeIdx = -1;
        for (let j = i + 1; j < text.length; j++) {
          if (text[j] === '\\') {
            j++;
            continue;
          }
          if (text[j] === ch && text[j - 1] !== ' ' && text[j + 1] !== ch) {
            const nextChar = text[j + 1] ?? '';
            if (ch !== '_' || !/[\p{L}\p{N}]/u.test(nextChar)) {
              closeIdx = j;
              break;
            }
          }
        }
        if (closeIdx !== -1) {
          flushText();
          nodes.push({
            type: 'emphasis',
            children: parseInline(text.slice(i + 1, closeIdx)),
          });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // Bare HTTP(S) URL autolink
    if ((ch === 'h' || ch === 'H') && (text.startsWith('https://', i) || text.startsWith('http://', i))) {
      const prevChar = i > 0 ? text[i - 1] : '';
      if (!prevChar || /[\s(]/.test(prevChar)) {
        const rest = text.slice(i);
        const match = rest.match(/^https?:\/\/[^\s<>)[\]]+/);
        if (match) {
          let url = match[0];
          while (/[.,;:!?]$/.test(url)) {
            url = url.slice(0, -1);
          }
          flushText();
          nodes.push({
            type: 'link',
            href: sanitizeHref(url),
            children: [{ type: 'text', value: url }],
          });
          i += url.length;
          continue;
        }
      }
    }

    buf += ch;
    i++;
  }

  flushText();
  return nodes;
}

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

function matchListLine(line: string): {
  indent: number;
  ordered: boolean;
  start: number;
  checked?: boolean;
  text: string;
} | null {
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

function isBlockBoundary(lines: string[], idx: number): boolean {
  const line = lines[idx];
  if (line.trim() === '') return true;
  if (/^\s{0,3}(#{1,6})\s+/.test(line)) return true;
  if (/^\s{0,3}(`{3,}|~{3,})/.test(line)) return true;
  if (/^\s{0,3}>/.test(line)) return true;
  if (isThematicBreak(line)) return true;
  if (matchListLine(line)) return true;
  if (/^\[\^([^\]]+)\]:\s*(.*)$/.test(line)) return true;
  if (idx + 1 < lines.length && line.includes('|') && parseTableDelimiterRow(lines[idx + 1]) !== null) {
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

    // Blank line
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
      while (i < lines.length && (/^(?:\s{2,}|\t)/.test(lines[i]) && lines[i].trim() !== '')) {
        parts.push(lines[i].trim());
        i++;
      }
      ctx.footnotes.push({
        label,
        content: parseInline(parts.join(' ').trim()),
      });
      continue;
    }

    // Fenced code block or Mermaid diagram
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const infoString = fenceMatch[2].trim();
      const language = (infoString.split(/\s+/)[0] ?? '').toLowerCase();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length) {
        const closeRe = new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`);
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
        blocks.push({
          type: 'codeBlock',
          line: sourceLine,
          language,
          code,
        });
      }
      continue;
    }

    // ATX Heading (# .. ######)
    const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+\s*)?$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const rawText = headingMatch[2].trim();
      const children = parseInline(rawText);
      const plain = flattenInlineText(children);
      const id = slugifyHeading(plain, ctx.slugCounts);
      ctx.outline.push({ id, level, text: plain, line: sourceLine });
      blocks.push({ type: 'heading', id, level, line: sourceLine, children });
      i++;
      continue;
    }

    // Thematic break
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
        const headerRaw = splitTableCells(line);
        const colCount = Math.max(headerRaw.length, alignments.length);
        const normAlignments: TableAlignment[] = Array.from({ length: colCount }, (_, idx) => alignments[idx] ?? 'left');
        const headers = Array.from({ length: colCount }, (_, idx) => parseInline(headerRaw[idx] ?? ''));
        const rows: InlineNode[][][] = [];
        i += 2;
        while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
          const rowRaw = splitTableCells(lines[i]);
          const cells = Array.from({ length: colCount }, (_, idx) => parseInline(rowRaw[idx] ?? ''));
          rows.push(cells);
          i++;
        }
        blocks.push({
          type: 'table',
          line: sourceLine,
          alignments: normAlignments,
          headers,
          rows,
        });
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
        const innerBlocks = parseBlocks(bodyLines, startOffset, ctx);
        blocks.push({
          type: 'callout',
          line: sourceLine,
          variant: calloutDef.variant,
          title: calloutDef.title,
          children: innerBlocks,
        });
      } else {
        const innerBlocks = parseBlocks(quoteLines, startOffset, ctx);
        blocks.push({
          type: 'blockquote',
          line: sourceLine,
          children: innerBlocks,
        });
      }
      continue;
    }

    // Lists (ordered, unordered, task lists, nested lists)
    const firstList = matchListLine(line);
    if (firstList) {
      const listBlock = parseList(lines, i, baseLineOffset, firstList.indent, ctx);
      blocks.push(listBlock.node);
      i = listBlock.nextIndex;
      continue;
    }

    // Paragraph (coalesce contiguous lines until next block boundary)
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

function parseList(
  lines: string[],
  startIndex: number,
  baseLineOffset: number,
  baseIndent: number,
  ctx: ParseContext,
): { node: Extract<BlockNode, { type: 'list' }>; nextIndex: number } {
  const first = matchListLine(lines[startIndex])!;
  const ordered = first.ordered;
  const start = first.start;
  const listLine = baseLineOffset + startIndex + 1;
  const items: ListItemNode[] = [];

  let i = startIndex;
  while (i < lines.length) {
    if (lines[i].trim() === '') {
      // Allow single blank line between loose list items if next line continues list at same indent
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
    if (!parsed || parsed.indent < baseIndent || (parsed.indent === baseIndent && parsed.ordered !== ordered)) {
      break;
    }

    if (parsed.indent > baseIndent) {
      // Nested sublist belongs to previous item
      if (items.length > 0) {
        const sub = parseList(lines, i, baseLineOffset, parsed.indent, ctx);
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

    // Collect indented continuation lines that aren't nested list items
    while (i < lines.length) {
      const next = lines[i];
      if (next.trim() === '') break;
      const nextList = matchListLine(next);
      if (nextList) break;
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
 * Pure TypeScript spec-parity implementation of the Rust `md-perfect-engine` crate.
 */
export function parseMarkdown(source: string): DocumentAst {
  const normalized = source.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  const ctx: ParseContext = {
    outline: [],
    slugCounts: new Map(),
    footnotes: [],
    diagrams: 0,
    tables: 0,
    tasksTotal: 0,
    tasksDone: 0,
  };

  const blocks = parseBlocks(lines, 0, ctx);

  if (ctx.footnotes.length > 0) {
    blocks.push({
      type: 'footnotes',
      line: lines.length,
      items: ctx.footnotes,
    });
  }

  const trimmed = normalized.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = normalized.length;
  const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 220));

  return {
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

/**
 * Toggle a GFM task list item (`[ ]` <-> `[x]`) on a 1-indexed line without altering other lines.
 */
export function toggleTaskLine(source: string, targetLine: number): string {
  if (targetLine < 1) return source;
  const lines = source.split('\n');
  const idx = targetLine - 1;
  if (idx >= lines.length) return source;

  const line = lines[idx];
  const toggled = line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/, (_full, pre, mark, post) => {
    const next = mark === ' ' ? 'x' : ' ';
    return `${pre}${next}${post}`;
  });

  if (toggled === line) return source;
  const nextLines = [...lines];
  nextLines[idx] = toggled;
  return nextLines.join('\n');
}
