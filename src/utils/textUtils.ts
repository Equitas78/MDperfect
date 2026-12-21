export const WORDS_PER_MINUTE = 220;

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

let uniqueIdCounter = 0;

export function createDocumentId(prefix = 'doc'): string {
  uniqueIdCounter += 1;
  return `${prefix}-${Date.now()}-${uniqueIdCounter}`;
}

export function normalizeMarkdownFilename(rawFilename: string): string {
  const cleaned = rawFilename.trim().replace(/[\\/]+/g, '-');
  if (!cleaned) return 'untitled.md';
  return /\.(md|markdown)$/i.test(cleaned) ? cleaned : `${cleaned}.md`;
}

export function deriveTitleFromFilename(rawFilename: string): string {
  const stem = rawFilename
    .trim()
    .replace(/\.(md|markdown|txt)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!stem) return 'Imported Document';
  return stem.charAt(0).toUpperCase() + stem.slice(1);
}
