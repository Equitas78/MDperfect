import type { MarkdownDocument } from '../engine/types';
import {
  createDocumentId,
  deriveTitleFromFilename,
  normalizeMarkdownFilename,
} from './textUtils';

/**
 * Normalizes a Windows, POSIX, or virtual `browser://` file path into a stable
 * case-insensitive comparison key so duplicate tabs are never created for the same file.
 */
export function normalizePathKey(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/\\/g, '/');
  const withoutVerbatim = trimmed.startsWith('//?/') ? trimmed.slice(4) : trimmed;
  return withoutVerbatim.replace(/\/+$/, '').toLowerCase();
}

export function normalizeFilenameKey(filename: string): string {
  return normalizeMarkdownFilename(filename).trim().toLowerCase();
}

export interface IncomingDocumentCandidate {
  filename: string;
  content: string;
  title?: string;
  sourcePath?: string;
  idPrefix?: string;
  activeDocId?: string;
  now?: number;
}

/**
 * Finds an existing workspace document representing the same file.
 * - Prefers exact normalized `sourcePath` match.
 * - Falls back to adopting a legacy unlinked document (no `sourcePath`) with the same filename.
 * - When `sourcePath` is absent (browser picker / drag-and-drop), matches an existing
 *   document with the same normalized filename so re-opening never creates duplicates.
 */
export function findMatchingDocument(
  docs: MarkdownDocument[],
  candidate: Pick<IncomingDocumentCandidate, 'filename' | 'sourcePath' | 'activeDocId'>,
): MarkdownDocument | undefined {
  const targetFilenameKey = normalizeFilenameKey(candidate.filename);

  if (candidate.sourcePath && candidate.sourcePath.trim().length > 0) {
    const targetPathKey = normalizePathKey(candidate.sourcePath);
    const byPath = docs.find(
      (doc) => doc.sourcePath && normalizePathKey(doc.sourcePath) === targetPathKey,
    );
    if (byPath) return byPath;

    // Adopt legacy pre-sourcePath document with the same filename rather than duplicating it
    const legacyMatches = docs.filter(
      (doc) => !doc.sourcePath && normalizeFilenameKey(doc.filename) === targetFilenameKey,
    );
    if (legacyMatches.length > 0) {
      return (
        legacyMatches.find((doc) => doc.id === candidate.activeDocId) ?? legacyMatches[0]
      );
    }
    return undefined;
  }

  const filenameMatches = docs.filter(
    (doc) => normalizeFilenameKey(doc.filename) === targetFilenameKey,
  );
  if (filenameMatches.length === 0) return undefined;

  // Prefer active doc if its filename matches, then unlinked docs, then the first match
  const activeMatch = filenameMatches.find((doc) => doc.id === candidate.activeDocId);
  if (activeMatch) return activeMatch;

  const unlinkedMatch = filenameMatches.find((doc) => !doc.sourcePath);
  if (unlinkedMatch) return unlinkedMatch;

  return filenameMatches[0];
}

export interface UpsertDocumentResult {
  docs: MarkdownDocument[];
  docId: string;
  replaced: boolean;
}

/**
 * Updates an existing matching document in place (refreshing its content and attaching
 * `sourcePath` if newly known) or prepends a new document when none matches.
 */
export function upsertDocument(
  docs: MarkdownDocument[],
  incoming: IncomingDocumentCandidate,
): UpsertDocumentResult {
  const now = incoming.now ?? Date.now();
  const safeFilename = normalizeMarkdownFilename(incoming.filename);
  const cleanSourcePath = incoming.sourcePath?.trim() || undefined;
  const existing = findMatchingDocument(docs, {
    filename: safeFilename,
    sourcePath: cleanSourcePath,
    activeDocId: incoming.activeDocId,
  });

  if (existing) {
    const updatedDoc: MarkdownDocument = {
      ...existing,
      filename: safeFilename,
      content: incoming.content,
      updatedAt: now,
      ...(cleanSourcePath ? { sourcePath: cleanSourcePath } : {}),
    };
    return {
      docs: docs.map((doc) => (doc.id === existing.id ? updatedDoc : doc)),
      docId: existing.id,
      replaced: true,
    };
  }

  const id = createDocumentId(incoming.idPrefix ?? 'doc-import');
  const created: MarkdownDocument = {
    id,
    title: incoming.title?.trim() || deriveTitleFromFilename(safeFilename),
    filename: safeFilename,
    content: incoming.content,
    updatedAt: now,
    ...(cleanSourcePath ? { sourcePath: cleanSourcePath } : {}),
  };

  return {
    docs: [created, ...docs],
    docId: id,
    replaced: false,
  };
}

/**
 * Removes duplicate entries from persisted workspace documents:
 * - Multiple entries with the same normalized `sourcePath` collapse to the newest one.
 * - Legacy unlinked duplicates (identical normalized filename + title without distinct
 *   `sourcePath`s) collapse to the disk-linked or most recently updated entry.
 */
export function dedupeStoredDocuments(docs: MarkdownDocument[]): MarkdownDocument[] {
  const bestByKey = new Map<string, { doc: MarkdownDocument; firstIndex: number }>();

  docs.forEach((doc, index) => {
    const key = doc.sourcePath
      ? `path:${normalizePathKey(doc.sourcePath)}`
      : `name:${normalizeFilenameKey(doc.filename)}::${doc.title.trim().toLowerCase()}`;

    const prev = bestByKey.get(key);
    if (!prev) {
      bestByKey.set(key, { doc, firstIndex: index });
      return;
    }

    if (doc.updatedAt > prev.doc.updatedAt) {
      bestByKey.set(key, { doc, firstIndex: prev.firstIndex });
    }
  });

  const stage1 = Array.from(bestByKey.values())
    .sort((a, b) => a.firstIndex - b.firstIndex)
    .map((item) => item.doc);

  // If a path-linked doc exists for a filename+title, drop any older unlinked legacy copy
  const linkedNameTitleKeys = new Set<string>();
  for (const doc of stage1) {
    if (doc.sourcePath) {
      linkedNameTitleKeys.add(
        `${normalizeFilenameKey(doc.filename)}::${doc.title.trim().toLowerCase()}`,
      );
    }
  }

  return stage1.filter((doc) => {
    if (doc.sourcePath) return true;
    const ntKey = `${normalizeFilenameKey(doc.filename)}::${doc.title.trim().toLowerCase()}`;
    return !linkedNameTitleKeys.has(ntKey);
  });
}

/**
 * Applies an external disk content update to a single document without clobbering
 * pending local edits or triggering unnecessary state updates when content is unchanged.
 */
export function applyExternalContentUpdate(
  docs: MarkdownDocument[],
  docId: string,
  diskContent: string,
  isPendingLocalSave: boolean,
  now: number = Date.now(),
): { docs: MarkdownDocument[]; updated: boolean } {
  if (isPendingLocalSave) {
    return { docs, updated: false };
  }

  const targetIndex = docs.findIndex((doc) => doc.id === docId);
  if (targetIndex === -1) {
    return { docs, updated: false };
  }

  const current = docs[targetIndex];
  if (current.content === diskContent) {
    return { docs, updated: false };
  }

  const nextDocs = docs.slice();
  nextDocs[targetIndex] = {
    ...current,
    content: diskContent,
    updatedAt: now,
  };
  return { docs: nextDocs, updated: true };
}

/**
 * Checks whether a watcher event's changed path list matches a document's `sourcePath`.
 * When `changedPaths` is empty/undefined (e.g. generic refresh or focus check), returns true.
 */
export function doesChangedPathMatchDocument(
  docSourcePath: string | undefined,
  changedPaths?: string[],
): boolean {
  if (!docSourcePath) return false;
  if (!changedPaths || changedPaths.length === 0) return true;
  const targetKey = normalizePathKey(docSourcePath);
  return changedPaths.some((p) => normalizePathKey(p) === targetKey);
}
