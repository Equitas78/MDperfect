import type { MarkdownDocument } from '../engine/types';
import type { WatchedFolder } from './desktopBridge';
import { normalizePathKey } from './documentSync';

export interface DocumentRepoGroup {
  key: string;
  label: string;
  docs: MarkdownDocument[];
}

export interface RecentFileEntry {
  id: string;
  title: string;
  filename: string;
  sourcePath?: string;
  repoLabel: string;
  lastOpenedAt: number;
}

const SUBFOLDER_NOISE = new Set([
  'docs',
  'doc',
  'documentation',
  'plans',
  'plan',
  'skills',
  'rules',
  'prompts',
  'notes',
  'specs',
  'rfcs',
  'adr',
  'adrs',
  'src',
  'app',
  'pages',
  'content',
  '.cursor',
  '.harness',
  '.github',
  '.vscode',
]);

const DEFAULT_NOTES_GROUP = 'Workspace Notes';
const MAX_RECENT_FILES = 12;

function splitPathSegments(rawPath: string): string[] {
  return rawPath
    .replace(/^\\\\\?\\/, '')
    .replace(/^browser:\/\//i, '')
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^[a-z]:$/i.test(s));
}

/**
 * Derives a human-friendly repo or project folder label for a document's source path.
 * Matches configured scanned/watched folder roots first, then falls back to the
 * nearest non-generic ancestor folder name so files across multiple repos stay grouped.
 */
export function deriveRepoGroupName(
  sourcePath: string | undefined,
  scannedFolders: readonly WatchedFolder[] = [],
): string {
  if (!sourcePath || !sourcePath.trim()) {
    return DEFAULT_NOTES_GROUP;
  }

  const normalizedDoc = normalizePathKey(sourcePath);

  // Match against watched/scanned folders (prefer the longest / most specific root)
  let bestRoot: WatchedFolder | null = null;
  let bestLen = -1;
  for (const folder of scannedFolders) {
    const normalizedRoot = normalizePathKey(folder.path).replace(/\/+$/, '');
    if (!normalizedRoot) continue;
    if (
      normalizedDoc === normalizedRoot ||
      normalizedDoc.startsWith(`${normalizedRoot}/`)
    ) {
      if (normalizedRoot.length > bestLen) {
        bestRoot = folder;
        bestLen = normalizedRoot.length;
      }
    }
  }
  if (bestRoot?.name) {
    return bestRoot.name;
  }

  // Browser-scanned pseudo paths look like browser://<rootName>/...
  if (/^browser:\/\//i.test(sourcePath)) {
    const segs = splitPathSegments(sourcePath);
    if (segs.length >= 2) return segs[0];
  }

  const segments = splitPathSegments(sourcePath);
  if (segments.length <= 1) {
    return DEFAULT_NOTES_GROUP;
  }

  // Walk upward from immediate parent, skipping common doc subfolders (.cursor, docs, plans, etc.)
  const dirs = segments.slice(0, -1);
  for (let i = dirs.length - 1; i >= 0; i--) {
    const candidate = dirs[i];
    if (!SUBFOLDER_NOISE.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return dirs[dirs.length - 1] || DEFAULT_NOTES_GROUP;
}

/**
 * Groups open workspace documents by repository / project folder.
 * Repo groups are ordered alphabetically; unlinked scratchpad docs appear under "Workspace Notes" last.
 */
export function groupDocumentsByRepo(
  documents: readonly MarkdownDocument[],
  scannedFolders: readonly WatchedFolder[] = [],
): DocumentRepoGroup[] {
  const buckets = new Map<string, DocumentRepoGroup>();

  for (const doc of documents) {
    const label = deriveRepoGroupName(doc.sourcePath, scannedFolders);
    const key = label.toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.docs.push(doc);
    } else {
      buckets.set(key, { key, label, docs: [doc] });
    }
  }

  return Array.from(buckets.values()).sort((a, b) => {
    const aIsDefault = a.label === DEFAULT_NOTES_GROUP;
    const bIsDefault = b.label === DEFAULT_NOTES_GROUP;
    if (aIsDefault && !bIsDefault) return 1;
    if (!aIsDefault && bIsDefault) return -1;
    return a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
  });
}

/**
 * Records a recently opened/viewed file at the head of the recent list,
 * deduplicating by normalized sourcePath (or doc id when unlinked).
 */
export function recordRecentFile(
  current: readonly RecentFileEntry[],
  entry: RecentFileEntry,
  maxItems = MAX_RECENT_FILES,
): RecentFileEntry[] {
  const entryPathKey = entry.sourcePath ? normalizePathKey(entry.sourcePath) : null;
  const filtered = current.filter((item) => {
    if (entryPathKey && item.sourcePath) {
      return normalizePathKey(item.sourcePath) !== entryPathKey;
    }
    return item.id !== entry.id;
  });

  return [entry, ...filtered].slice(0, Math.max(1, maxItems));
}
