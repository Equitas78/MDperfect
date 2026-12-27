import test from 'node:test';
import assert from 'node:assert/strict';
import type { MarkdownDocument } from '../engine/types';
import {
  applyExternalContentUpdate,
  dedupeStoredDocuments,
  doesChangedPathMatchDocument,
  normalizePathKey,
  upsertDocument,
} from '../utils/documentSync';
import { sanitizeStoredDocuments } from '../utils/storageBarricade';

test('normalizes Windows, POSIX, and verbatim paths consistently', () => {
  assert.equal(
    normalizePathKey('C:\\Users\\Joe\\Docs\\periodic-review-audit.md'),
    normalizePathKey('c:/users/joe/docs/periodic-review-audit.md'),
  );
  assert.equal(
    normalizePathKey('\\\\?\\C:\\Users\\Joe\\Docs\\plan.md'),
    normalizePathKey('C:/Users/Joe/Docs/plan.md'),
  );
});

test('upsertDocument updates existing document in place instead of creating duplicates', () => {
  const initial: MarkdownDocument[] = [
    {
      id: 'doc-1',
      title: 'Periodic review audit',
      filename: 'periodic-review-audit.md',
      content: '# Old version',
      updatedAt: 1000,
    },
  ];

  // Re-opening via Windows path adopts legacy doc and refreshes content in place
  const step1 = upsertDocument(initial, {
    filename: 'periodic-review-audit.md',
    content: '# Updated by IDE agent v2',
    sourcePath: 'C:\\Projects\\docs\\periodic-review-audit.md',
    now: 2000,
  });
  assert.equal(step1.replaced, true);
  assert.equal(step1.docId, 'doc-1');
  assert.equal(step1.docs.length, 1);
  assert.equal(step1.docs[0].content, '# Updated by IDE agent v2');
  assert.equal(step1.docs[0].sourcePath, 'C:\\Projects\\docs\\periodic-review-audit.md');

  // Re-opening again with different slash/case still updates the exact same tab
  const step2 = upsertDocument(step1.docs, {
    filename: 'periodic-review-audit.md',
    content: '# Updated by IDE agent v3',
    sourcePath: 'c:/projects/docs/periodic-review-audit.md',
    now: 3000,
  });
  assert.equal(step2.replaced, true);
  assert.equal(step2.docs.length, 1);
  assert.equal(step2.docs[0].content, '# Updated by IDE agent v3');

  // Re-importing same filename without path (browser Open) also updates without duplicating
  const step3 = upsertDocument(step2.docs, {
    filename: 'periodic-review-audit.md',
    content: '# Updated via Open button',
    now: 4000,
  });
  assert.equal(step3.replaced, true);
  assert.equal(step3.docs.length, 1);
  assert.equal(step3.docs[0].content, '# Updated via Open button');
});

test('keeps distinct files with the same filename in different folders separate', () => {
  const first = upsertDocument([], {
    filename: 'SKILL.md',
    content: '# Alpha skill',
    sourcePath: 'C:\\Users\\Joe\\.cursor\\skills\\alpha\\SKILL.md',
    now: 1000,
  });
  const second = upsertDocument(first.docs, {
    filename: 'SKILL.md',
    content: '# Beta skill',
    sourcePath: 'C:\\Users\\Joe\\.cursor\\skills\\beta\\SKILL.md',
    now: 2000,
  });

  assert.equal(second.replaced, false);
  assert.equal(second.docs.length, 2);
});

test('dedupeStoredDocuments cleans up legacy duplicate entries while preserving newest copy', () => {
  const stored: MarkdownDocument[] = [
    {
      id: 'doc-new',
      title: 'Periodic review audit',
      filename: 'periodic-review-audit.md',
      content: '# Newer 6784w version',
      updatedAt: 5000,
    },
    {
      id: 'doc-old',
      title: 'Periodic review audit',
      filename: 'periodic-review-audit.md',
      content: '# Older 6484w version',
      updatedAt: 2000,
    },
    {
      id: 'doc-other',
      title: 'Studio home and templates',
      filename: 'studio-home.md',
      content: '# Studio',
      updatedAt: 3000,
      sourcePath: 'C:\\Docs\\studio-home.md',
    },
  ];

  const cleaned = sanitizeStoredDocuments(stored, []);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].id, 'doc-new');
  assert.equal(cleaned[0].content, '# Newer 6784w version');
  assert.equal(cleaned[1].sourcePath, 'C:\\Docs\\studio-home.md');

  // Also collapses duplicate sourcePaths across different IDs
  const pathDupes = dedupeStoredDocuments([
    {
      id: 'a',
      title: 'Audit',
      filename: 'audit.md',
      content: 'old',
      updatedAt: 100,
      sourcePath: 'C:\\Docs\\audit.md',
    },
    {
      id: 'b',
      title: 'Audit',
      filename: 'audit.md',
      content: 'fresh',
      updatedAt: 900,
      sourcePath: 'c:/docs/audit.md',
    },
  ]);
  assert.equal(pathDupes.length, 1);
  assert.equal(pathDupes[0].content, 'fresh');
});

test('applyExternalContentUpdate refreshes disk edits and respects pending local saves', () => {
  const docs: MarkdownDocument[] = [
    {
      id: 'doc-1',
      title: 'Plan',
      filename: 'plan.md',
      content: '# Version 1',
      updatedAt: 1000,
      sourcePath: 'C:\\Repo\\plan.md',
    },
  ];

  // Skips when local auto-save is pending
  const blocked = applyExternalContentUpdate(docs, 'doc-1', '# External Edit', true, 2000);
  assert.equal(blocked.updated, false);
  assert.equal(blocked.docs[0].content, '# Version 1');

  // Skips when content is identical
  const unchanged = applyExternalContentUpdate(docs, 'doc-1', '# Version 1', false, 2000);
  assert.equal(unchanged.updated, false);

  // Applies fresh content when changed externally
  const refreshed = applyExternalContentUpdate(docs, 'doc-1', '# External Edit', false, 2000);
  assert.equal(refreshed.updated, true);
  assert.equal(refreshed.docs[0].content, '# External Edit');
  assert.equal(refreshed.docs[0].updatedAt, 2000);

  // Path matching works case-insensitively and handles wildcard empty arrays
  assert.equal(
    doesChangedPathMatchDocument('C:\\Repo\\plan.md', ['c:/repo/plan.md']),
    true,
  );
  assert.equal(
    doesChangedPathMatchDocument('C:\\Repo\\plan.md', ['c:/repo/other.md']),
    false,
  );
  assert.equal(doesChangedPathMatchDocument('C:\\Repo\\plan.md', []), true);
});
