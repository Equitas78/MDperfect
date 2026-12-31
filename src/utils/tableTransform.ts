import type { InlineNode } from '../engine/types';

export type TableSortDirection = 'asc' | 'desc';

export interface TableSortState {
  columnIndex: number;
  direction: TableSortDirection;
}

export interface IndexedTableRow {
  row: InlineNode[][];
  originalIndex: number;
}

const NATURAL_ALPHA_COLLATOR = new Intl.Collator(undefined, {
  sensitivity: 'base',
  numeric: true,
});

/**
 * Flattens a Markdown inline AST cell into clean plain text for sorting and filtering.
 */
export function extractInlinePlainText(nodes: readonly InlineNode[] | undefined): string {
  if (!nodes || nodes.length === 0) return '';
  const parts: string[] = [];

  const visit = (items: readonly InlineNode[]) => {
    for (const node of items) {
      switch (node.type) {
        case 'text':
        case 'code':
          parts.push(node.value);
          break;
        case 'strong':
        case 'emphasis':
        case 'strikethrough':
        case 'highlight':
        case 'styledText':
        case 'link':
          visit(node.children);
          break;
        case 'image':
          if (node.alt) parts.push(node.alt);
          break;
        case 'footnoteRef':
          parts.push(`[${node.label}]`);
          break;
        case 'lineBreak':
          parts.push(' ');
          break;
      }
    }
  };

  visit(nodes);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

/**
 * Cycles column sort state: unsorted -> ascending (A-Z) -> descending (Z-A) -> unsorted.
 * Clicking a different column immediately starts ascending on that column.
 */
export function cycleTableSort(
  current: TableSortState | null,
  columnIndex: number,
): TableSortState | null {
  if (!current || current.columnIndex !== columnIndex) {
    return { columnIndex, direction: 'asc' };
  }
  if (current.direction === 'asc') {
    return { columnIndex, direction: 'desc' };
  }
  return null;
}

/**
 * Filters table rows (by multi-word case-insensitive query across all columns or a chosen column)
 * and sorts them alphabetically with natural numeric ordering while keeping original order as tie-breaker.
 */
export function filterAndSortTableRows(
  rows: readonly InlineNode[][][],
  filterQuery: string,
  filterColumn: number | 'all',
  sort: TableSortState | null,
): IndexedTableRow[] {
  const indexed: IndexedTableRow[] = rows.map((row, originalIndex) => ({
    row,
    originalIndex,
  }));

  const tokens = filterQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const filtered =
    tokens.length === 0
      ? indexed
      : indexed.filter(({ row }) => {
          const haystack =
            filterColumn === 'all'
              ? row.map((cell) => extractInlinePlainText(cell)).join(' ').toLowerCase()
              : extractInlinePlainText(row[filterColumn]).toLowerCase();
          return tokens.every((token) => haystack.includes(token));
        });

  if (!sort) {
    return filtered;
  }

  const { columnIndex, direction } = sort;
  const decorated = filtered.map((item) => ({
    item,
    text: extractInlinePlainText(item.row[columnIndex]),
  }));

  decorated.sort((a, b) => {
    const aEmpty = a.text.length === 0;
    const bEmpty = b.text.length === 0;
    if (aEmpty && !bEmpty) return 1;
    if (!aEmpty && bEmpty) return -1;

    const cmp = NATURAL_ALPHA_COLLATOR.compare(a.text, b.text);
    if (cmp !== 0) {
      return direction === 'asc' ? cmp : -cmp;
    }
    return a.item.originalIndex - b.item.originalIndex;
  });

  return decorated.map((entry) => entry.item);
}
