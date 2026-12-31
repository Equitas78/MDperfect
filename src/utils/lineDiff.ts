export type DiffLineKind = 'context' | 'added' | 'removed';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface DiffHunk {
  id: string;
  oldStart: number;
  newStart: number;
  lines: DiffLine[];
}

export interface LineDiffResult {
  addedCount: number;
  removedCount: number;
  changed: boolean;
  hunks: DiffHunk[];
}

const MAX_LCS_CELLS = 2_000_000;

function splitLines(text: string): string[] {
  if (text.length === 0) return [];
  return text.replace(/\r\n/g, '\n').split('\n');
}

function diffMiddleSlice(
  a: string[],
  b: string[],
  oldOffset: number,
  newOffset: number,
): DiffLine[] {
  const m = a.length;
  const n = b.length;

  if (m === 0) {
    return b.map((text, idx) => ({
      kind: 'added',
      text,
      oldLine: null,
      newLine: newOffset + idx + 1,
    }));
  }
  if (n === 0) {
    return a.map((text, idx) => ({
      kind: 'removed',
      text,
      oldLine: oldOffset + idx + 1,
      newLine: null,
    }));
  }

  // Fallback for huge middle diffs to guarantee instant UI response
  if (m * n > MAX_LCS_CELLS) {
    const out: DiffLine[] = [];
    for (let i = 0; i < m; i += 1) {
      out.push({ kind: 'removed', text: a[i], oldLine: oldOffset + i + 1, newLine: null });
    }
    for (let j = 0; j < n; j += 1) {
      out.push({ kind: 'added', text: b[j], oldLine: null, newLine: newOffset + j + 1 });
    }
    return out;
  }

  // Standard bottom-up LCS table over the trimmed changed middle slice
  const stride = n + 1;
  const dp = new Int32Array((m + 1) * stride);

  for (let i = m - 1; i >= 0; i -= 1) {
    const row = i * stride;
    const nextRow = (i + 1) * stride;
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[row + j] = dp[nextRow + j + 1] + 1;
      } else {
        const down = dp[nextRow + j];
        const right = dp[row + j + 1];
        dp[row + j] = down >= right ? down : right;
      }
    }
  }

  const ops: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ops.push({
        kind: 'context',
        text: a[i],
        oldLine: oldOffset + i + 1,
        newLine: newOffset + j + 1,
      });
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
      ops.push({
        kind: 'removed',
        text: a[i],
        oldLine: oldOffset + i + 1,
        newLine: null,
      });
      i += 1;
    } else {
      ops.push({
        kind: 'added',
        text: b[j],
        oldLine: null,
        newLine: newOffset + j + 1,
      });
      j += 1;
    }
  }

  while (i < m) {
    ops.push({ kind: 'removed', text: a[i], oldLine: oldOffset + i + 1, newLine: null });
    i += 1;
  }
  while (j < n) {
    ops.push({ kind: 'added', text: b[j], oldLine: null, newLine: newOffset + j + 1 });
    j += 1;
  }

  return ops;
}

/**
 * Computes compact Git-style diff hunks with line numbers and added/removed counts.
 * Fast-paths common prefixes/suffixes so edits inside very large Markdown files diff instantly.
 */
export function computeLineDiff(
  before: string,
  after: string,
  contextLines = 3,
): LineDiffResult {
  if (before === after) {
    return { addedCount: 0, removedCount: 0, changed: false, hunks: [] };
  }

  const oldLines = splitLines(before);
  const newLines = splitLines(after);

  let prefix = 0;
  const maxPrefix = Math.min(oldLines.length, newLines.length);
  while (prefix < maxPrefix && oldLines[prefix] === newLines[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = Math.min(oldLines.length - prefix, newLines.length - prefix);
  while (
    suffix < maxSuffix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const allOps: DiffLine[] = [];
  for (let i = 0; i < prefix; i += 1) {
    allOps.push({
      kind: 'context',
      text: oldLines[i],
      oldLine: i + 1,
      newLine: i + 1,
    });
  }

  const middleOps = diffMiddleSlice(
    oldLines.slice(prefix, oldLines.length - suffix),
    newLines.slice(prefix, newLines.length - suffix),
    prefix,
    prefix,
  );
  for (const op of middleOps) {
    allOps.push(op);
  }

  const oldSuffixStart = oldLines.length - suffix;
  const newSuffixStart = newLines.length - suffix;
  for (let i = 0; i < suffix; i += 1) {
    allOps.push({
      kind: 'context',
      text: oldLines[oldSuffixStart + i],
      oldLine: oldSuffixStart + i + 1,
      newLine: newSuffixStart + i + 1,
    });
  }

  let addedCount = 0;
  let removedCount = 0;
  const changedIndices: number[] = [];

  allOps.forEach((op, idx) => {
    if (op.kind === 'added') {
      addedCount += 1;
      changedIndices.push(idx);
    } else if (op.kind === 'removed') {
      removedCount += 1;
      changedIndices.push(idx);
    }
  });

  if (changedIndices.length === 0) {
    return { addedCount: 0, removedCount: 0, changed: false, hunks: [] };
  }

  // Group nearby changed indices into hunks with `contextLines` padding
  const ranges: Array<{ start: number; end: number }> = [];
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(allOps.length - 1, idx + contextLines);
    const prev = ranges[ranges.length - 1];
    if (prev && start <= prev.end + 1) {
      prev.end = Math.max(prev.end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  const hunks: DiffHunk[] = ranges.map((range, hIdx) => {
    const lines = allOps.slice(range.start, range.end + 1);
    const firstOld = lines.find((l) => l.oldLine !== null)?.oldLine ?? 1;
    const firstNew = lines.find((l) => l.newLine !== null)?.newLine ?? 1;
    return {
      id: `hunk-${hIdx}-${firstNew}`,
      oldStart: firstOld,
      newStart: firstNew,
      lines,
    };
  });

  return {
    addedCount,
    removedCount,
    changed: true,
    hunks,
  };
}

/**
 * Computes the set of 1-indexed line numbers in `after` that were added or modified
 * (including the nearest surviving line when lines were purely deleted) so the preview
 * pane can highlight changed blocks inline.
 */
export function computeChangedNewLines(before: string, after: string): Set<number> {
  const diff = computeLineDiff(before, after, 1);
  const lines = new Set<number>();
  if (!diff.changed) return lines;

  for (const hunk of diff.hunks) {
    let sawAdded = false;
    let lastContextNewLine: number | null = null;
    for (const row of hunk.lines) {
      if (row.kind === 'added' && row.newLine !== null) {
        lines.add(row.newLine);
        sawAdded = true;
      } else if (row.kind === 'context' && row.newLine !== null) {
        lastContextNewLine = row.newLine;
      }
    }
    if (!sawAdded && lastContextNewLine !== null) {
      lines.add(lastContextNewLine);
    }
  }
  return lines;
}

/**
 * Checks whether a rendered Markdown block spanning `[blockStartLine, nextBlockStartLine)`
 * contains any externally changed line numbers.
 */
export function isBlockLineRangeChanged(
  blockStartLine: number,
  nextBlockStartLine: number | undefined,
  changedLines: ReadonlySet<number>,
): boolean {
  if (changedLines.size === 0) return false;
  const upperBound = nextBlockStartLine ?? Number.MAX_SAFE_INTEGER;
  for (const line of changedLines) {
    if (line >= blockStartLine && line < upperBound) {
      return true;
    }
  }
  return false;
}

