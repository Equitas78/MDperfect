import type { FrontmatterEntry } from '../types';

export interface FrontmatterExtraction {
  entries: FrontmatterEntry[];
  bodyStartIndex: number;
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseInlineYamlArray(raw: string): string[] {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((item) => unquoteYamlScalar(item))
    .filter((item) => item.length > 0);
}

/**
 * Extracts leading YAML frontmatter delimited by `---` on line 1 through a
 * closing `---` or `...` line. Returns `bodyStartIndex = 0` if no valid
 * frontmatter block is present so thematic breaks are never misclassified.
 */
export function extractFrontmatter(lines: string[]): FrontmatterExtraction {
  if (lines.length < 3 || lines[0].trim() !== '---') {
    return { entries: [], bodyStartIndex: 0 };
  }

  let closingIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '---' || trimmed === '...') {
      closingIdx = i;
      break;
    }
  }

  if (closingIdx === -1) {
    return { entries: [], bodyStartIndex: 0 };
  }

  const entries: FrontmatterEntry[] = [];
  let i = 1;
  while (i < closingIdx) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      i++;
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      i++;
      continue;
    }

    const key = kvMatch[1].trim();
    const rawVal = kvMatch[2].trim();

    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      entries.push({ key, value: parseInlineYamlArray(rawVal) });
      i++;
      continue;
    }

    if (rawVal === '') {
      const listItems: string[] = [];
      let j = i + 1;
      while (j < closingIdx) {
        const listMatch = lines[j].match(/^\s+-\s+(.*)$/);
        if (listMatch) {
          const item = unquoteYamlScalar(listMatch[1]);
          if (item) listItems.push(item);
          j++;
        } else if (lines[j].trim() === '') {
          j++;
        } else {
          break;
        }
      }
      if (listItems.length > 0) {
        entries.push({ key, value: listItems });
        i = j;
        continue;
      }
    }

    entries.push({ key, value: unquoteYamlScalar(rawVal) });
    i++;
  }

  if (entries.length === 0) {
    return { entries: [], bodyStartIndex: 0 };
  }

  return {
    entries,
    bodyStartIndex: closingIdx + 1,
  };
}
