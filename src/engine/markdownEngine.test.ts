import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flattenInlineText,
  parseInline,
  parseMarkdown,
  sanitizeHref,
  splitTableCells,
  toggleTaskLine,
} from './markdownEngine';
import {
  findMatchesInSource,
  indentSelection,
  insertBlockSnippet,
  insertLinePrefix,
  replaceAllInSource,
  wrapSelection,
} from './editorHelpers';
import { exportStandaloneHtml } from './htmlExport';

test('parses headings with unique deduplicated slugs and outline items', () => {
  const md = [
    '# System Overview',
    '## Architecture',
    '### Details',
    '## Architecture',
  ].join('\n');

  const ast = parseMarkdown(md);
  assert.equal(ast.outline.length, 4);
  assert.deepEqual(
    ast.outline.map((item) => ({ id: item.id, level: item.level, line: item.line })),
    [
      { id: 'system-overview', level: 1, line: 1 },
      { id: 'architecture', level: 2, line: 2 },
      { id: 'details', level: 3, line: 3 },
      { id: 'architecture-1', level: 2, line: 4 },
    ],
  );
  assert.equal(ast.stats.headings, 4);
});

test('extracts mermaid fences separately from standard code blocks', () => {
  const md = [
    '```rust',
    'fn main() { println!("ok"); }',
    '```',
    '',
    '```mermaid',
    'flowchart LR',
    '  A --> B',
    '```',
  ].join('\n');

  const ast = parseMarkdown(md);
  assert.equal(ast.blocks.length, 2);
  assert.equal(ast.blocks[0].type, 'codeBlock');
  if (ast.blocks[0].type === 'codeBlock') {
    assert.equal(ast.blocks[0].language, 'rust');
    assert.equal(ast.blocks[0].line, 1);
  }
  assert.equal(ast.blocks[1].type, 'mermaidDiagram');
  if (ast.blocks[1].type === 'mermaidDiagram') {
    assert.equal(ast.blocks[1].line, 5);
    assert.match(ast.blocks[1].code, /flowchart LR/);
  }
  assert.equal(ast.stats.diagrams, 1);
});

test('parses GFM tables with alignments, escaped pipes, and inline code pipes', () => {
  const md = [
    '| Feature | Engine | Priority |',
    '| :--- | :---: | ---: |',
    '| Escaped \\| Pipe | `a | b` | 100 |',
    '| Mermaid Charts | **SVG** | 200 |',
  ].join('\n');

  assert.deepEqual(splitTableCells('| Escaped \\| Pipe | `a | b` | 100 |'), [
    'Escaped | Pipe',
    '`a | b`',
    '100',
  ]);

  const ast = parseMarkdown(md);
  assert.equal(ast.stats.tables, 1);
  assert.equal(ast.blocks.length, 1);
  const table = ast.blocks[0];
  assert.equal(table.type, 'table');
  if (table.type === 'table') {
    assert.deepEqual(table.alignments, ['left', 'center', 'right']);
    assert.equal(table.headers.length, 3);
    assert.equal(table.rows.length, 2);
    assert.equal(flattenInlineText(table.rows[0][0]), 'Escaped | Pipe');
    assert.equal(flattenInlineText(table.rows[0][1]), 'a | b');
  }
});

test('parses task lists, nested sublists, and toggles tasks at exact lines', () => {
  const md = [
    '- [x] Build Rust AST schema',
    '- [ ] Wire Mermaid zoom controls',
    '  - Nested detail item',
    '- [ ] Package Cursor extension',
  ].join('\n');

  const ast = parseMarkdown(md);
  assert.equal(ast.stats.tasksTotal, 3);
  assert.equal(ast.stats.tasksDone, 1);

  const list = ast.blocks[0];
  assert.equal(list.type, 'list');
  if (list.type === 'list') {
    assert.equal(list.items.length, 3);
    assert.equal(list.items[0].checked, true);
    assert.equal(list.items[1].checked, false);
    assert.equal(list.items[1].line, 2);
    assert.equal(list.items[1].nested.length, 1);
  }

  const toggled = toggleTaskLine(md, 2);
  assert.equal(toggled.split('\n')[1], '- [x] Wire Mermaid zoom controls');
  assert.equal(toggled.split('\n')[0], '- [x] Build Rust AST schema');

  const untoggled = toggleTaskLine(toggled, 1);
  assert.equal(untoggled.split('\n')[0], '- [ ] Build Rust AST schema');
});

test('parses GFM callouts and footnotes safely', () => {
  const md = [
    '> [!WARNING]',
    '> Always sanitize external links before rendering.',
    '',
    'See the architecture spec[^rust-note].',
    '',
    '[^rust-note]: Compiled via wasm-pack for browser and Cursor webview.',
  ].join('\n');

  const ast = parseMarkdown(md);
  assert.equal(ast.blocks[0].type, 'callout');
  if (ast.blocks[0].type === 'callout') {
    assert.equal(ast.blocks[0].variant, 'warning');
    assert.equal(ast.blocks[0].title, 'Warning');
  }

  const last = ast.blocks[ast.blocks.length - 1];
  assert.equal(last.type, 'footnotes');
  if (last.type === 'footnotes') {
    assert.equal(last.items.length, 1);
    assert.equal(last.items[0].label, 'rust-note');
  }
});

test('sanitizes unsafe URLs and escapes raw HTML in standalone export', () => {
  assert.equal(sanitizeHref('javascript:alert(1)'), '#');
  assert.equal(sanitizeHref('data:text/html,<script>alert(1)</script>'), '#');
  assert.equal(sanitizeHref('https://cursor.com/docs'), 'https://cursor.com/docs');
  assert.equal(sanitizeHref('#section-2'), '#section-2');

  const inlines = parseInline('Click [bad](javascript:alert(1)) and <script>evil()</script>');
  const linkNode = inlines.find((n) => n.type === 'link');
  assert.ok(linkNode && linkNode.type === 'link');
  assert.equal(linkNode.href, '#');

  const ast = parseMarkdown('<script>alert("xss")</script>');
  const html = exportStandaloneHtml('Test', ast);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('preserves snake_case identifiers without accidental italic parsing', () => {
  const nodes = parseInline('Call parse_markdown_json and toggle_task_line directly.');
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].type, 'text');
});

test('editor helpers handle wrapping, prefixes, snippets, indent, and find/replace', () => {
  const wrapped = wrapSelection('hello world', 6, 11, '**', '**', 'bold');
  assert.equal(wrapped.content, 'hello **world**');

  const prefixed = insertLinePrefix('First\nSecond', 0, 12, '- ');
  assert.equal(prefixed.content, '- First\n- Second');

  const snippet = insertBlockSnippet('# Title', 7, '```mermaid\ngraph TD\n  A-->B\n```');
  assert.ok(snippet.content.startsWith('# Title\n\n```mermaid'));

  const indented = indentSelection('line1\nline2', 0, 11, false);
  assert.equal(indented.content, '  line1\n  line2');
  const outdented = indentSelection(indented.content, 0, indented.content.length, true);
  assert.equal(outdented.content, 'line1\nline2');

  assert.deepEqual(findMatchesInSource('Rust engine uses rust WASM', 'rust', false), [0, 17]);
  const replaced = replaceAllInSource('foo bar FOO', 'foo', 'baz', false);
  assert.equal(replaced.count, 2);
  assert.equal(replaced.content, 'baz bar baz');
});
