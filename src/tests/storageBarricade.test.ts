import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampSplitRatio,
  DEFAULT_PREFERENCES,
  sanitizePreferences,
  sanitizeStoredDocuments,
  SPLIT_BOUNDS,
} from '../utils/storageBarricade';
import { deriveTitleFromFilename, normalizeMarkdownFilename } from '../utils/textUtils';

test('sanitizes untrusted persisted preferences and clamps split ratios safely', () => {
  assert.deepEqual(sanitizePreferences(null), DEFAULT_PREFERENCES);
  assert.deepEqual(sanitizePreferences('corrupted'), DEFAULT_PREFERENCES);

  const sanitized = sanitizePreferences({
    theme: 'neon-invalid',
    viewMode: 'write',
    readingWidth: 'ultra-fake',
    readerFont: 'serif',
    mermaidPalette: 'forest',
    sidebarOpen: 'not-a-bool',
    syncScroll: false,
    pinnedToc: 'invalid',
    splitRatio: 999,
  });

  assert.equal(sanitized.theme, DEFAULT_PREFERENCES.theme);
  assert.equal(sanitized.viewMode, 'write');
  assert.equal(sanitized.readingWidth, DEFAULT_PREFERENCES.readingWidth);
  assert.equal(sanitized.readerFont, 'serif');
  assert.equal(sanitized.mermaidPalette, 'forest');
  assert.equal(sanitized.sidebarOpen, DEFAULT_PREFERENCES.sidebarOpen);
  assert.equal(sanitized.syncScroll, false);
  assert.equal(sanitized.pinnedToc, DEFAULT_PREFERENCES.pinnedToc);
  assert.equal(sanitizePreferences({ pinnedToc: false }).pinnedToc, false);
  assert.equal(sanitizePreferences({ viewMode: 'harness' }).viewMode, 'harness');
  assert.equal(sanitized.splitRatio, SPLIT_BOUNDS.max);
  assert.equal(clampSplitRatio(Number.NaN), SPLIT_BOUNDS.defaultRatio);
  assert.equal(clampSplitRatio(5), SPLIT_BOUNDS.min);
});

test('filters corrupted stored documents, deduplicates IDs, and normalizes filenames', () => {
  const fallback = [
    { id: 'seed-1', title: 'Seed', filename: 'seed.md', content: '# Seed', updatedAt: 1 },
  ];

  assert.deepEqual(sanitizeStoredDocuments('bad-json', fallback), fallback);
  assert.deepEqual(sanitizeStoredDocuments([], fallback), []);
  assert.deepEqual(
    sanitizeStoredDocuments([{ id: '', title: 'Missing fields' }], fallback),
    fallback,
  );

  const valid = sanitizeStoredDocuments(
    [
      {
        id: 'doc-a',
        title: '  Spec  ',
        filename: 'path/to/spec',
        content: '# Spec',
        updatedAt: 10,
      },
      { id: 'doc-a', title: 'Duplicate', filename: 'dup.md', content: '# Dup', updatedAt: 11 },
      { id: 'doc-bad', title: 123, filename: 'bad.md', content: null, updatedAt: Number.NaN },
    ],
    fallback,
  );

  assert.equal(valid.length, 1);
  assert.equal(valid[0].title, 'Spec');
  assert.equal(valid[0].filename, 'path-to-spec.md');

  assert.equal(normalizeMarkdownFilename('notes'), 'notes.md');
  assert.equal(normalizeMarkdownFilename('  '), 'untitled.md');
  assert.equal(deriveTitleFromFilename('cursor_plugin-guide.md'), 'Cursor plugin guide');
});
