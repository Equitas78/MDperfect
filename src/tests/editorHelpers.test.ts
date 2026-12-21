import test from 'node:test';
import assert from 'node:assert/strict';
import {
  indentSelection,
  insertBlockSnippet,
  insertLinePrefix,
  wrapSelection,
} from '../engine/editor/textEditing';
import { findMatchesInSource, replaceAllInSource } from '../engine/editor/textSearch';
import { tokenizeMarkdownForEditor } from '../engine/editor/markdownHighlighter';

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

test('markdown syntax highlighter strictly preserves every character and classifies tokens', () => {
  const sample = [
    '---',
    'status: Active RFC',
    'tags: [rust, mermaid]',
    '---',
    '',
    '# Architecture Overview',
    '> [!TIP] Keep `inline` and **bold** and ==marked== and *italic* and ~~old~~ aligned.',
    '- [x] Completed task with [Spec](https://example.com) and <span class="md-text-blue">blue</span>',
    '- [ ] Pending task',
    '| Col A | Col B |',
    '```mermaid',
    'flowchart LR',
    '  A --> B',
    '```',
    '```ts',
    'const x = 1;',
    '```',
    '---',
  ].join('\n');

  const tokenizedLines = tokenizeMarkdownForEditor(sample);
  const reconstructed = tokenizedLines
    .map((segments) => segments.map((s) => s.text).join(''))
    .join('\n');

  assert.equal(reconstructed, sample);

  const allKinds = new Set(tokenizedLines.flatMap((line) => line.map((seg) => seg.kind)));
  for (const expectedKind of [
    'frontmatterDelim',
    'frontmatterKey',
    'frontmatterVal',
    'headingMarker',
    'headingText',
    'callout',
    'inlineCode',
    'strong',
    'highlight',
    'emphasis',
    'strike',
    'taskChecked',
    'taskUnchecked',
    'linkLabel',
    'linkUrl',
    'htmlTag',
    'tablePipe',
    'fence',
    'mermaidBlock',
    'codeBlock',
    'hr',
  ] as const) {
    assert.ok(allKinds.has(expectedKind), `Expected token kind ${expectedKind} to be emitted`);
  }
});

