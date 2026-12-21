export function findMatchesInSource(
  content: string,
  query: string,
  caseSensitive = false,
): number[] {
  if (!query) return [];
  const haystack = caseSensitive ? content : content.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const indices: number[] = [];
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    indices.push(idx);
    idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
  }
  return indices;
}

export function replaceAllInSource(
  content: string,
  query: string,
  replacement: string,
  caseSensitive = false,
): { content: string; count: number } {
  if (!query) return { content, count: 0 };
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
  let count = 0;
  const next = content.replace(re, () => {
    count += 1;
    return replacement;
  });
  return { content: next, count };
}
