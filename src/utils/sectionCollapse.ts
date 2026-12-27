import type { BlockNode } from '../engine/types';

export interface VisibleBlockItem {
  block: BlockNode;
  index: number;
  isCollapsibleHeading: boolean;
  isCollapsed: boolean;
  hiddenBlockCount: number;
}

/**
 * Computes which top-level preview blocks are visible given a set of collapsed heading IDs.
 * Collapsing a heading of level `L` hides all subsequent blocks (including deeper headings
 * with level > `L`) until the next heading of level <= `L` or end of document.
 */
export function computeVisibleBlocks(
  blocks: BlockNode[],
  collapsedHeadingIds: ReadonlySet<string>,
): VisibleBlockItem[] {
  const result: VisibleBlockItem[] = [];
  let hiddenUntilLevel: number | null = null;

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];

    if (hiddenUntilLevel !== null) {
      if (block.type === 'heading' && block.level <= hiddenUntilLevel) {
        hiddenUntilLevel = null;
      } else {
        continue;
      }
    }

    if (block.type === 'heading') {
      // Count how many blocks belong under this heading before the next sibling/parent heading
      let childCount = 0;
      for (let j = i + 1; j < blocks.length; j += 1) {
        const next = blocks[j];
        if (next.type === 'heading' && next.level <= block.level) {
          break;
        }
        childCount += 1;
      }

      const isCollapsibleHeading = childCount > 0 && block.level <= 4;
      const isCollapsed = isCollapsibleHeading && collapsedHeadingIds.has(block.id);

      result.push({
        block,
        index: i,
        isCollapsibleHeading,
        isCollapsed,
        hiddenBlockCount: isCollapsed ? childCount : 0,
      });

      if (isCollapsed) {
        hiddenUntilLevel = block.level;
      }
      continue;
    }

    result.push({
      block,
      index: i,
      isCollapsibleHeading: false,
      isCollapsed: false,
      hiddenBlockCount: 0,
    });
  }

  return result;
}

/**
 * Returns the heading IDs suitable for "Collapse all sections" (H2–H3 headings that own
 * child content, keeping the top-level H1 document title expanded).
 */
export function getCollapsibleSectionHeadingIds(blocks: BlockNode[]): string[] {
  const ids: string[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (block.type !== 'heading' || block.level < 2 || block.level > 3) continue;
    const next = blocks[i + 1];
    if (next && !(next.type === 'heading' && next.level <= block.level)) {
      ids.push(block.id);
    }
  }
  return ids;
}
