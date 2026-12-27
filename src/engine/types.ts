export type TableAlignment = 'left' | 'center' | 'right';

export type CalloutVariant = 'note' | 'tip' | 'important' | 'warning' | 'caution';

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'emphasis'; children: InlineNode[] }
  | { type: 'strikethrough'; children: InlineNode[] }
  | { type: 'highlight'; color?: string; background?: string; children: InlineNode[] }
  | { type: 'styledText'; color?: string; background?: string; children: InlineNode[] }
  | { type: 'code'; value: string }
  | { type: 'link'; href: string; title?: string; children: InlineNode[] }
  | { type: 'image'; src: string; alt: string; title?: string }
  | { type: 'footnoteRef'; label: string }
  | { type: 'lineBreak' };

export interface ListItemNode {
  line: number;
  checked?: boolean;
  children: InlineNode[];
  nested: BlockNode[];
}

export interface FootnoteDef {
  label: string;
  content: InlineNode[];
}

export type BlockNode =
  | {
      type: 'heading';
      id: string;
      level: 1 | 2 | 3 | 4 | 5 | 6;
      line: number;
      children: InlineNode[];
    }
  | {
      type: 'paragraph';
      line: number;
      children: InlineNode[];
    }
  | {
      type: 'codeBlock';
      line: number;
      language: string;
      code: string;
    }
  | {
      type: 'mermaidDiagram';
      id: string;
      line: number;
      code: string;
    }
  | {
      type: 'blockquote';
      line: number;
      children: BlockNode[];
    }
  | {
      type: 'callout';
      line: number;
      variant: CalloutVariant;
      title: string;
      children: BlockNode[];
    }
  | {
      type: 'list';
      line: number;
      ordered: boolean;
      start: number;
      items: ListItemNode[];
    }
  | {
      type: 'table';
      line: number;
      alignments: TableAlignment[];
      headers: InlineNode[][];
      rows: InlineNode[][][];
    }
  | {
      type: 'thematicBreak';
      line: number;
    }
  | {
      type: 'footnotes';
      line: number;
      items: FootnoteDef[];
    };

export interface OutlineItem {
  id: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  line: number;
}

export interface DocumentStats {
  words: number;
  chars: number;
  lines: number;
  readingMinutes: number;
  headings: number;
  diagrams: number;
  tables: number;
  tasksTotal: number;
  tasksDone: number;
}

export interface FrontmatterEntry {
  key: string;
  value: string | string[];
}

export interface DocumentAst {
  frontmatter: FrontmatterEntry[];
  blocks: BlockNode[];
  outline: OutlineItem[];
  stats: DocumentStats;
  engine: 'rust-wasm' | 'ts-parity';
}

export interface MarkdownDocument {
  id: string;
  title: string;
  filename: string;
  content: string;
  updatedAt: number;
  sourcePath?: string;
}

export type ViewMode = 'split' | 'read' | 'write' | 'harness';
export type ReadingWidth = 'standard' | 'wide' | 'full';
export type ReaderFont = 'sans' | 'serif';
export type ThemeMode = 'light' | 'dark';
export type MermaidPalette = 'cobalt' | 'forest' | 'warm' | 'vivid';
