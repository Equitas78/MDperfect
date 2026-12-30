import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flattenInlineText,
  parseInline,
  parseMarkdown,
  sanitizeHref,
  splitTableCells,
  toggleTaskLine,
} from '../engine/parser';
import { exportStandaloneHtml } from '../engine/htmlExport';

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

test('parses GFM tables with short 1- and 2-hyphen delimiter cells (e.g. | -- |)', () => {
  const md = [
    '| ID | Question | Recommended default |',
    '| -- | :-: | -: |',
    '| D1 | Send email, phone, website? | Off, client can enable |',
    '| D2 | Pay per alias? | Yes, strong aliases only |',
  ].join('\n');

  const ast = parseMarkdown(md);
  assert.equal(ast.stats.tables, 1);
  assert.equal(ast.blocks.length, 1);
  const table = ast.blocks[0];
  assert.equal(table.type, 'table');
  if (table.type === 'table') {
    assert.deepEqual(table.alignments, ['left', 'center', 'right']);
    assert.equal(table.headers.length, 3);
    assert.equal(table.rows.length, 2);
    assert.equal(flattenInlineText(table.rows[0][0]), 'D1');
  }

  // Pipe-less thematic break beneath text containing '|' must not be misparsed as a table
  const nonTable = parseMarkdown('Choose A | B\n---');
  assert.equal(nonTable.stats.tables, 0);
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

test('toggleTaskLine ignores out-of-bounds and non-task prose lines', () => {
  const md = 'Regular text with [ ] brackets\n- [ ] Real task';
  assert.equal(toggleTaskLine(md, 0), md);
  assert.equal(toggleTaskLine(md, 99), md);
  assert.equal(toggleTaskLine(md, 1), md);
  assert.equal(toggleTaskLine(md, 2), 'Regular text with [ ] brackets\n- [x] Real task');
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

test('parses YAML frontmatter, preserves exact body line offsets, and exports frontmatter header', () => {
  const md = [
    '---',
    '# Metadata comment',
    'status: "Active RFC"',
    'owner: Core Architecture',
    'tags: [rust-wasm, mermaid, local-files]',
    'reviewers:',
    '  - Alice',
    '  - "Bob"',
    '---',
    '',
    '# Spec Title',
    '- [ ] Verify offset checkbox',
  ].join('\n');

  const ast = parseMarkdown(md);
  assert.deepEqual(ast.frontmatter, [
    { key: 'status', value: 'Active RFC' },
    { key: 'owner', value: 'Core Architecture' },
    { key: 'tags', value: ['rust-wasm', 'mermaid', 'local-files'] },
    { key: 'reviewers', value: ['Alice', 'Bob'] },
  ]);

  // Line 11 is "# Spec Title" (1-indexed), line 12 is the task item
  assert.equal(ast.outline.length, 1);
  assert.equal(ast.outline[0].line, 11);

  const listBlock = ast.blocks.find((b) => b.type === 'list');
  assert.ok(listBlock && listBlock.type === 'list');
  assert.equal(listBlock.items[0].line, 12);

  const toggled = toggleTaskLine(md, 12);
  assert.equal(toggled.split('\n')[11], '- [x] Verify offset checkbox');
  assert.equal(toggled.split('\n')[2], 'status: "Active RFC"');

  const html = exportStandaloneHtml('Spec', ast);
  assert.ok(html.includes('<header class="frontmatter">'));
  assert.ok(html.includes('Active RFC'));
  assert.ok(html.includes('rust-wasm'));
});

test('does not misclassify an unclosed leading thematic break as YAML frontmatter', () => {
  const md = ['---', '# Heading after rule', 'Some prose here.'].join('\n');
  const ast = parseMarkdown(md);
  assert.deepEqual(ast.frontmatter, []);
  assert.equal(ast.blocks[0].type, 'thematicBreak');
  assert.equal(ast.outline[0].line, 2);
});

