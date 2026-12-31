export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  snippet: string;
  /** Offset from start of inserted snippet to place the cursor (defaults to end of snippet). */
  cursorOffset?: number;
}

export interface SlashTriggerMatch {
  /** Character index of the leading `/` in the document. */
  start: number;
  /** Filter query typed immediately after `/`. */
  query: string;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h2',
    label: 'Heading 2',
    description: 'Insert a section heading (##)',
    keywords: ['heading', 'h2', 'section', 'title'],
    snippet: '## ',
  },
  {
    id: 'h3',
    label: 'Heading 3',
    description: 'Insert a subsection heading (###)',
    keywords: ['heading', 'h3', 'subsection'],
    snippet: '### ',
  },
  {
    id: 'task',
    label: 'Task checklist',
    description: 'Insert interactive checkbox items',
    keywords: ['todo', 'task', 'checkbox', 'checklist'],
    snippet: '- [ ] \n- [ ] ',
    cursorOffset: 6,
  },
  {
    id: 'table',
    label: 'Table',
    description: 'Insert a 3-column Markdown table',
    keywords: ['table', 'grid', 'columns', 'matrix'],
    snippet:
      '| Column A | Column B | Column C |\n| --- | --- | --- |\n| Value 1 | Value 2 | Value 3 |\n',
    cursorOffset: 2,
  },
  {
    id: 'callout-note',
    label: 'Note callout',
    description: 'Insert a GFM [!NOTE] callout box',
    keywords: ['note', 'callout', 'info', 'admonition'],
    snippet: '> [!NOTE]\n> ',
  },
  {
    id: 'callout-warning',
    label: 'Warning callout',
    description: 'Insert a GFM [!WARNING] callout box',
    keywords: ['warning', 'callout', 'caution', 'alert'],
    snippet: '> [!WARNING]\n> ',
  },
  {
    id: 'callout-tip',
    label: 'Tip callout',
    description: 'Insert a GFM [!TIP] callout box',
    keywords: ['tip', 'callout', 'hint'],
    snippet: '> [!TIP]\n> ',
  },
  {
    id: 'code',
    label: 'Code block',
    description: 'Insert a fenced code block',
    keywords: ['code', 'fence', 'snippet', 'ts', 'rust'],
    snippet: '```ts\n\n```',
    cursorOffset: 6,
  },
  {
    id: 'mermaid-flow',
    label: 'Mermaid flowchart',
    description: 'Insert a left-to-right Mermaid diagram',
    keywords: ['mermaid', 'diagram', 'flowchart', 'chart'],
    snippet: '```mermaid\nflowchart LR\n  A[Start] --> B[Review]\n  B --> C[Ship]\n```',
  },
  {
    id: 'mermaid-seq',
    label: 'Mermaid sequence',
    description: 'Insert a Mermaid sequence diagram',
    keywords: ['mermaid', 'sequence', 'diagram', 'uml'],
    snippet:
      '```mermaid\nsequenceDiagram\n  participant User\n  participant System\n  User->>System: Request\n  System-->>User: Response\n```',
  },
  {
    id: 'divider',
    label: 'Horizontal divider',
    description: 'Insert a thematic break (---)',
    keywords: ['hr', 'divider', 'line', 'separator', 'rule'],
    snippet: '---\n\n',
  },
  {
    id: 'date',
    label: 'Today’s date',
    description: 'Insert ISO date (YYYY-MM-DD)',
    keywords: ['date', 'today', 'timestamp'],
    snippet: '__TODAY__',
  },
];

/**
 * Detects an active `/command` trigger right before `cursorPos`.
 * Triggers only when `/` is at the beginning of a line or preceded by whitespace,
 * and the query contains only word/hyphen characters (never triggers inside URLs like `https://`).
 */
export function detectSlashTrigger(content: string, cursorPos: number): SlashTriggerMatch | null {
  if (cursorPos <= 0 || cursorPos > content.length) return null;

  const lineStart = content.lastIndexOf('\n', cursorPos - 1) + 1;
  const beforeCursorOnLine = content.slice(lineStart, cursorPos);
  const match = beforeCursorOnLine.match(/(?:^|\s)(\/([a-z0-9-]{0,24}))$/i);
  if (!match) return null;

  const token = match[1];
  const query = match[2] ?? '';
  const start = cursorPos - token.length;
  return { start, query };
}

/** Filters slash commands by label, id, description, or keywords. */
export function filterSlashCommands(query: string): SlashCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (item) =>
      item.id.includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.includes(q)),
  );
}

/** Resolves dynamic snippets (like `__TODAY__`) and applies a slash replacement cleanly. */
export function applySlashCommand(
  content: string,
  triggerStart: number,
  cursorPos: number,
  item: SlashCommandItem,
  todayIso?: string,
): { content: string; selectionStart: number; selectionEnd: number } {
  const resolved =
    item.snippet === '__TODAY__'
      ? (todayIso ?? new Date().toISOString().slice(0, 10))
      : item.snippet;
  const nextContent = content.slice(0, triggerStart) + resolved + content.slice(cursorPos);
  const caret = triggerStart + (item.cursorOffset ?? resolved.length);
  return {
    content: nextContent,
    selectionStart: caret,
    selectionEnd: caret,
  };
}
