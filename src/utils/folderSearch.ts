export interface ContentSearchMatch {
  path: string;
  relativePath: string;
  rootName: string;
  filename: string;
  lineNumber: number;
  lineText: string;
  matchStart: number;
  matchEnd: number;
  source?: 'folder' | 'workspace';
  docId?: string;
}

export interface SearchableDocumentSource {
  path: string;
  relativePath: string;
  rootName: string;
  filename: string;
  content: string;
  source?: 'folder' | 'workspace';
  docId?: string;
}

const MAX_SNIPPET_LEN = 180;

function trimSnippet(
  line: string,
  matchStart: number,
  matchLen: number,
): { text: string; start: number; end: number } {
  if (line.length <= MAX_SNIPPET_LEN) {
    return { text: line, start: matchStart, end: matchStart + matchLen };
  }

  const half = Math.floor((MAX_SNIPPET_LEN - matchLen) / 2);
  let sliceStart = Math.max(0, matchStart - half);
  let sliceEnd = Math.min(line.length, sliceStart + MAX_SNIPPET_LEN);
  if (sliceEnd - sliceStart < MAX_SNIPPET_LEN) {
    sliceStart = Math.max(0, sliceEnd - MAX_SNIPPET_LEN);
  }

  const prefix = sliceStart > 0 ? '…' : '';
  const suffix = sliceEnd < line.length ? '…' : '';
  const text = `${prefix}${line.slice(sliceStart, sliceEnd)}${suffix}`;
  const adjustedStart = matchStart - sliceStart + prefix.length;

  return {
    text,
    start: adjustedStart,
    end: adjustedStart + matchLen,
  };
}

/**
 * Case-insensitive full-text line search across scanned folder files and/or open workspace
 * documents, returning highlighted snippet offsets and exact 1-indexed line numbers.
 */
export function searchTextCorpus(
  sources: SearchableDocumentSource[],
  rawQuery: string,
  maxResults = 150,
  maxMatchesPerFile = 12,
): ContentSearchMatch[] {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const needle = query.toLowerCase();
  const matches: ContentSearchMatch[] = [];

  for (const src of sources) {
    if (matches.length >= maxResults) break;
    const lines = src.content.replace(/\r\n/g, '\n').split('\n');
    let fileMatches = 0;

    for (let i = 0; i < lines.length; i += 1) {
      if (matches.length >= maxResults || fileMatches >= maxMatchesPerFile) break;
      const line = lines[i];
      const idx = line.toLowerCase().indexOf(needle);
      if (idx === -1) continue;

      const trimmed = trimSnippet(line, idx, query.length);
      matches.push({
        path: src.path,
        relativePath: src.relativePath,
        rootName: src.rootName,
        filename: src.filename,
        lineNumber: i + 1,
        lineText: trimmed.text,
        matchStart: trimmed.start,
        matchEnd: trimmed.end,
        source: src.source ?? 'folder',
        docId: src.docId,
      });
      fileMatches += 1;
    }
  }

  return matches;
}
