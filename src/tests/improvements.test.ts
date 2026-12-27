import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown } from '../engine/parser';
import { computeLineDiff } from '../utils/lineDiff';
import { searchTextCorpus } from '../utils/folderSearch';
import {
  closeTab,
  closeUnpinnedTabs,
  normalizeTabState,
  openDocInTabs,
  togglePinTab,
} from '../utils/tabManager';
import {
  computeVisibleBlocks,
  getCollapsibleSectionHeadingIds,
} from '../utils/sectionCollapse';

test('computeLineDiff detects added/removed lines and collapses unchanged context cleanly', () => {
  const before = [
    '# Plan',
    'line 1',
    'line 2',
    'line 3',
    'line 4',
    'line 5',
    'old status: draft',
    'line 7',
    'line 8',
  ].join('\n');

  const after = [
    '# Plan',
    'line 1',
    'line 2',
    'line 3',
    'line 4',
    'line 5',
    'new status: approved',
    'extra agent note',
    'line 7',
    'line 8',
  ].join('\n');

  const diff = computeLineDiff(before, after, 2);
  assert.equal(diff.changed, true);
  assert.equal(diff.removedCount, 1);
  assert.equal(diff.addedCount, 2);
  assert.equal(diff.hunks.length, 1);
  assert.ok(diff.hunks[0].lines.some((l) => l.kind === 'removed' && l.text === 'old status: draft'));
  assert.ok(diff.hunks[0].lines.some((l) => l.kind === 'added' && l.text === 'extra agent note'));

  const identical = computeLineDiff(before, before);
  assert.equal(identical.changed, false);
  assert.equal(identical.hunks.length, 0);
});

test('searchTextCorpus matches case-insensitively across files with exact line numbers and offsets', () => {
  const matches = searchTextCorpus(
    [
      {
        path: 'C:\\Docs\\audit.md',
        relativePath: 'audit.md',
        rootName: 'Docs',
        filename: 'audit.md',
        content: '# Audit\n\nEverything is green.\nCheck Semantic Search index.\n',
      },
      {
        path: 'C:\\Docs\\sub\\plan.md',
        relativePath: 'sub/plan.md',
        rootName: 'Docs',
        filename: 'plan.md',
        content: 'Line 1\nSEMANTIC SEARCH latency budget is 50ms.\n',
      },
    ],
    'semantic search',
  );

  assert.equal(matches.length, 2);
  assert.equal(matches[0].lineNumber, 4);
  assert.equal(
    matches[0].lineText.slice(matches[0].matchStart, matches[0].matchEnd).toLowerCase(),
    'semantic search',
  );
  assert.equal(matches[1].relativePath, 'sub/plan.md');
  assert.equal(matches[1].lineNumber, 2);
});

test('tabManager anchors pinned tabs, prevents closing pinned tabs, and cleans up unpinned tabs', () => {
  let state = normalizeTabState(['a', 'b', 'c'], ['a', 'b'], [], 'a');
  assert.deepEqual(state.openTabIds, ['a', 'b']);

  state = openDocInTabs(state, 'c');
  assert.deepEqual(state.openTabIds, ['c', 'a', 'b']);

  state = togglePinTab(state, 'b');
  assert.deepEqual(state.pinnedDocIds, ['b']);
  assert.equal(state.openTabIds[0], 'b');

  // Cannot close pinned tab
  const blocked = closeTab(state, 'b', 'b');
  assert.deepEqual(blocked.nextState.openTabIds, state.openTabIds);

  // Closing active unpinned tab activates neighbor
  const closedC = closeTab(state, 'c', 'c');
  assert.equal(closedC.nextState.openTabIds.includes('c'), false);
  assert.equal(closedC.nextActiveId, 'a');

  // Close all unpinned keeps pinned tabs only
  const cleaned = closeUnpinnedTabs(state, 'a');
  assert.deepEqual(cleaned.nextState.openTabIds, ['b']);
  assert.equal(cleaned.nextActiveId, 'b');
});

test('computeVisibleBlocks hides nested subheadings and body until next sibling heading', () => {
  const md = [
    '# Title',
    'Intro paragraph.',
    '## Section A',
    'Paragraph A1',
    '### Sub A1',
    'Deep paragraph',
    '## Section B',
    'Paragraph B1',
  ].join('\n\n');

  const ast = parseMarkdown(md);
  const sectionIds = getCollapsibleSectionHeadingIds(ast.blocks);
  assert.deepEqual(sectionIds, ['section-a', 'sub-a1', 'section-b']);

  // Collapse Section A -> hides Paragraph A1, Sub A1, Deep paragraph, but keeps Section B visible
  const visible = computeVisibleBlocks(ast.blocks, new Set(['section-a']));
  const typesAndLines = visible.map((v) =>
    v.block.type === 'heading' ? `H${v.block.level}:${v.block.id}` : v.block.type,
  );
  assert.deepEqual(typesAndLines, [
    'H1:title',
    'paragraph',
    'H2:section-a',
    'H2:section-b',
    'paragraph',
  ]);
  const collapsedItem = visible.find((v) => v.block.type === 'heading' && v.block.id === 'section-a');
  assert.equal(collapsedItem?.isCollapsed, true);
  assert.equal(collapsedItem?.hiddenBlockCount, 3);
});
