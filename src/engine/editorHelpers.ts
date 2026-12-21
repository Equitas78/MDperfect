export interface TextEditResult {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

export function wrapSelection(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  before: string,
  after: string,
  placeholder: string,
): TextEditResult {
  const selected = content.slice(selectionStart, selectionEnd);
  const inner = selected || placeholder;
  const replacement = `${before}${inner}${after}`;
  const nextContent = content.slice(0, selectionStart) + replacement + content.slice(selectionEnd);
  const nextStart = selectionStart + before.length;
  const nextEnd = nextStart + inner.length;
  return { content: nextContent, selectionStart: nextStart, selectionEnd: nextEnd };
}

export function insertLinePrefix(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
): TextEditResult {
  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineEndIdx = content.indexOf('\n', selectionEnd);
  const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
  const selectedBlock = content.slice(lineStart, lineEnd);
  const updatedBlock = selectedBlock
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n');

  const nextContent = content.slice(0, lineStart) + updatedBlock + content.slice(lineEnd);
  return {
    content: nextContent,
    selectionStart: selectionStart + prefix.length,
    selectionEnd: selectionEnd + (updatedBlock.length - selectedBlock.length),
  };
}

export function insertBlockSnippet(
  content: string,
  cursorPos: number,
  snippet: string,
): TextEditResult {
  const before = content.slice(0, cursorPos);
  const after = content.slice(cursorPos);
  const needsLeadingNewline = before.length > 0 && !before.endsWith('\n\n')
    ? before.endsWith('\n')
      ? '\n'
      : '\n\n'
    : '';
  const needsTrailingNewline = after.length > 0 && !after.startsWith('\n') ? '\n\n' : '\n';
  const insertion = `${needsLeadingNewline}${snippet}${needsTrailingNewline}`;
  const nextContent = before + insertion + after;
  const nextCursor = before.length + insertion.length;
  return {
    content: nextContent,
    selectionStart: nextCursor,
    selectionEnd: nextCursor,
  };
}

export function indentSelection(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  outdent: boolean,
): TextEditResult {
  if (!outdent && selectionStart === selectionEnd) {
    const nextContent = content.slice(0, selectionStart) + '  ' + content.slice(selectionEnd);
    return {
      content: nextContent,
      selectionStart: selectionStart + 2,
      selectionEnd: selectionStart + 2,
    };
  }

  const lineStart = content.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineEndIdx = content.indexOf('\n', selectionEnd);
  const lineEnd = lineEndIdx === -1 ? content.length : lineEndIdx;
  const block = content.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  let firstLineDelta = 0;
  let totalDelta = 0;
  const nextLines = lines.map((line, index) => {
    if (outdent) {
      if (line.startsWith('  ')) {
        if (index === 0) firstLineDelta = -2;
        totalDelta -= 2;
        return line.slice(2);
      }
      if (line.startsWith('\t') || line.startsWith(' ')) {
        if (index === 0) firstLineDelta = -1;
        totalDelta -= 1;
        return line.slice(1);
      }
      return line;
    } else {
      if (index === 0) firstLineDelta = 2;
      totalDelta += 2;
      return `  ${line}`;
    }
  });

  const nextContent = content.slice(0, lineStart) + nextLines.join('\n') + content.slice(lineEnd);
  return {
    content: nextContent,
    selectionStart: Math.max(lineStart, selectionStart + firstLineDelta),
    selectionEnd: Math.max(lineStart, selectionEnd + totalDelta),
  };
}

export function findMatchesInSource(content: string, query: string, caseSensitive = false): number[] {
  if (!query) return [];
  const haystack = caseSensitive ? content : content.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const indices: number[] = [];
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    indices.push(idx);
    idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
  }
  return indices;
}

export function replaceAllInSource(
  content: string,
  query: string,
  replacement: string,
  caseSensitive = false,
): { content: string; count: number } {
  if (!query) return { content, count: 0 };
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
  let count = 0;
  const next = content.replace(re, () => {
    count += 1;
    return replacement;
  });
  return { content: next, count };
}

export const MERMAID_TEMPLATES: Array<{ id: string; label: string; snippet: string }> = [
  {
    id: 'flowchart',
    label: 'Flowchart',
    snippet: [
      '```mermaid',
      'flowchart LR',
      '  A[Markdown Source] --> B[Rust WASM Parser]',
      '  B --> C[Structured AST]',
      '  C --> D[Wide-Screen Reader]',
      '  C --> E[Mermaid Renderer]',
      '```',
    ].join('\n'),
  },
  {
    id: 'sequence',
    label: 'Sequence Diagram',
    snippet: [
      '```mermaid',
      'sequenceDiagram',
      '  participant Editor as Cursor Editor',
      '  participant Host as Extension Host',
      '  participant Engine as Rust WASM',
      '  Editor->>Host: Document change event',
      '  Host->>Engine: parse_markdown_json(source)',
      '  Engine-->>Host: DocumentAst (outline + blocks)',
      '  Host-->>Editor: Update Webview preview',
      '```',
    ].join('\n'),
  },
  {
    id: 'er',
    label: 'ER Diagram',
    snippet: [
      '```mermaid',
      'erDiagram',
      '  WORKSPACE ||--o{ DOCUMENT : contains',
      '  DOCUMENT ||--o{ SECTION : outlines',
      '  DOCUMENT ||--o{ DIAGRAM : embeds',
      '```',
    ].join('\n'),
  },
  {
    id: 'state',
    label: 'State Diagram',
    snippet: [
      '```mermaid',
      'stateDiagram-v2',
      '  [*] --> Draft',
      '  Draft --> Review : Request feedback',
      '  Review --> Draft : Changes requested',
      '  Review --> Approved : Sign off',
      '  Approved --> [*]',
      '```',
    ].join('\n'),
  },
  {
    id: 'gantt',
    label: 'Gantt Timeline',
    snippet: [
      '```mermaid',
      'gantt',
      '  title Release Roadmap',
      '  dateFormat YYYY-MM-DD',
      '  section Core Engine',
      '  Rust AST Parser     :done, a1, 2026-01-05, 14d',
      '  Mermaid Renderer    :active, a2, after a1, 10d',
      '  section Cursor Plugin',
      '  Webview Bridge      :a3, after a2, 12d',
      '```',
    ].join('\n'),
  },
];
