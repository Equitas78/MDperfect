import test from 'node:test';
import assert from 'node:assert/strict';
import {
  indentSelection,
  insertBlockSnippet,
  insertLinePrefix,
  wrapSelection,
} from '../engine/editor/textEditing';
import { findMatchesInSource, replaceAllInSource } from '../engine/editor/textSearch';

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
