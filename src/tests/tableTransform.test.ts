import test from 'node:test';
import assert from 'node:assert/strict';
import type { InlineNode } from '../engine/types';
import {
  cycleTableSort,
  extractInlinePlainText,
  filterAndSortTableRows,
} from '../utils/tableTransform';

const cell = (value: string): InlineNode[] => [{ type: 'text', value }];

test('extractInlinePlainText flattens formatted inline AST nodes cleanly', () => {
  const richCell: InlineNode[] = [
    { type: 'strong', children: [{ type: 'text', value: 'Standard' }] },
    { type: 'text', value: ' (' },
    { type: 'code', value: '74ch' },
    { type: 'text', value: ') ' },
    {
      type: 'link',
      href: 'https://example.com',
      children: [{ type: 'emphasis', children: [{ type: 'text', value: 'docs' }] }],
    },
  ];
  assert.equal(extractInlinePlainText(richCell), 'Standard (74ch) docs');
});

test('cycleTableSort transitions unsorted -> asc -> desc -> unsorted and resets on new column', () => {
  const s1 = cycleTableSort(null, 0);
  assert.deepEqual(s1, { columnIndex: 0, direction: 'asc' });

  const s2 = cycleTableSort(s1, 0);
  assert.deepEqual(s2, { columnIndex: 0, direction: 'desc' });

  const s3 = cycleTableSort(s2, 0);
  assert.equal(s3, null);

  const s4 = cycleTableSort(s2, 2);
  assert.deepEqual(s4, { columnIndex: 2, direction: 'asc' });
});

test('filterAndSortTableRows sorts alphabetically with natural numeric order and keeps empty cells last', () => {
  const rows: InlineNode[][][] = [
    [cell('D10'), cell('Zebra'), cell('Ready')],
    [cell('D2'), cell('alpha'), cell('Draft')],
    [cell('D1'), cell(''), cell('Review')],
    [cell('D3'), cell('Beta'), cell('Ready')],
  ];

  const ascName = filterAndSortTableRows(rows, '', 'all', { columnIndex: 1, direction: 'asc' });
  assert.deepEqual(
    ascName.map((r) => extractInlinePlainText(r.row[1])),
    ['alpha', 'Beta', 'Zebra', ''],
  );

  const descName = filterAndSortTableRows(rows, '', 'all', { columnIndex: 1, direction: 'desc' });
  assert.deepEqual(
    descName.map((r) => extractInlinePlainText(r.row[1])),
    ['Zebra', 'Beta', 'alpha', ''],
  );

  const ascId = filterAndSortTableRows(rows, '', 'all', { columnIndex: 0, direction: 'asc' });
  assert.deepEqual(
    ascId.map((r) => extractInlinePlainText(r.row[0])),
    ['D1', 'D2', 'D3', 'D10'],
  );
});

test('filterAndSortTableRows filters across all columns or a specific column with multi-token queries', () => {
  const rows: InlineNode[][][] = [
    [cell('Standard'), cell('74ch'), cell('Long-form essays')],
    [cell('Wide'), cell('1160px'), cell('Engineering RFCs & API docs')],
    [cell('Full'), cell('100% fluid'), cell('Large matrices & maps')],
  ];

  const allCols = filterAndSortTableRows(rows, 'api wide', 'all', null);
  assert.equal(allCols.length, 1);
  assert.equal(extractInlinePlainText(allCols[0].row[0]), 'Wide');

  const colOnly = filterAndSortTableRows(rows, 'wide', 2, null);
  assert.equal(colOnly.length, 0);

  const colMatch = filterAndSortTableRows(rows, 'matrices', 2, null);
  assert.equal(colMatch.length, 1);
  assert.equal(extractInlinePlainText(colMatch[0].row[0]), 'Full');
});
