import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveRepoGroupName,
  groupDocumentsByRepo,
  recordRecentFile,
  type RecentFileEntry,
} from '../utils/workspaceGroups';
import {
  applySlashCommand,
  detectSlashTrigger,
  filterSlashCommands,
} from '../utils/slashCommands';
import { computeChangedNewLines, isBlockLineRangeChanged } from '../utils/lineDiff';

test('workspaceGroups derives repo names across Windows, POSIX, watched roots, and subfolders', () => {
  const watched = [
    { path: 'C:\\Users\\Joe\\GitHub\\MDperfect', name: 'MDperfect' },
    { path: 'C:\\Users\\Joe\\GitHub\\kassis-core', name: 'kassis-core' },
  ];

  assert.equal(
    deriveRepoGroupName('C:\\Users\\Joe\\GitHub\\MDperfect\\docs\\rfc.md', watched),
    'MDperfect',
  );
  assert.equal(
    deriveRepoGroupName('C:\\Users\\Joe\\GitHub\\kassis-core\\.cursor\\plans\\001.md', watched),
    'kassis-core',
  );
  assert.equal(
    deriveRepoGroupName('C:\\Work\\payments-service\\docs\\specs\\api.md', []),
    'payments-service',
  );
  assert.equal(deriveRepoGroupName(undefined, watched), 'Workspace Notes');

  const grouped = groupDocumentsByRepo(
    [
      {
        id: '1',
        title: 'Scratch',
        filename: 'scratch.md',
        content: '# Scratch',
        updatedAt: 1,
      },
      {
        id: '2',
        title: 'API Spec',
        filename: 'api.md',
        sourcePath: 'C:\\Users\\Joe\\GitHub\\kassis-core\\docs\\api.md',
        content: '# API',
        updatedAt: 2,
      },
      {
        id: '3',
        title: 'RFC',
        filename: 'rfc.md',
        sourcePath: 'C:\\Users\\Joe\\GitHub\\MDperfect\\README.md',
        content: '# RFC',
        updatedAt: 3,
      },
    ],
    watched,
  );

  assert.deepEqual(
    grouped.map((g) => g.label),
    ['kassis-core', 'MDperfect', 'Workspace Notes'],
  );
});

test('recordRecentFile deduplicates by normalized path and caps list length', () => {
  const a: RecentFileEntry = {
    id: 'd1',
    title: 'Spec',
    filename: 'spec.md',
    sourcePath: 'C:\\Repo\\docs\\spec.md',
    repoLabel: 'Repo',
    lastOpenedAt: 100,
  };
  const b: RecentFileEntry = {
    id: 'd2',
    title: 'Plan',
    filename: 'plan.md',
    sourcePath: 'C:\\Repo\\docs\\plan.md',
    repoLabel: 'Repo',
    lastOpenedAt: 200,
  };
  const aReopened: RecentFileEntry = {
    ...a,
    id: 'd3',
    sourcePath: 'c:/repo/docs/spec.md',
    lastOpenedAt: 300,
  };

  let list = recordRecentFile([], a, 2);
  list = recordRecentFile(list, b, 2);
  list = recordRecentFile(list, aReopened, 2);
  assert.equal(list.length, 2);
  assert.equal(list[0].filename, 'spec.md');
  assert.equal(list[0].lastOpenedAt, 300);
  assert.equal(list[1].filename, 'plan.md');
});

test('slashCommands detects line-start and whitespace triggers, ignores URLs, and inserts snippets', () => {
  assert.deepEqual(detectSlashTrigger('/tab', 4), { start: 0, query: 'tab' });
  assert.deepEqual(detectSlashTrigger('Hello /mer', 10), { start: 6, query: 'mer' });
  assert.equal(detectSlashTrigger('https://example.com/path', 24), null);

  const matches = filterSlashCommands('table');
  assert.ok(matches.some((m) => m.id === 'table'));

  const dateCmd = filterSlashCommands('date').find((m) => m.id === 'date');
  assert.ok(dateCmd);
  const applied = applySlashCommand('Updated: /date', 9, 14, dateCmd, '2026-12-31');
  assert.equal(applied.content, 'Updated: 2026-12-31');
  assert.equal(applied.selectionStart, applied.content.length);
});

test('computeChangedNewLines and isBlockLineRangeChanged map external edits to preview blocks', () => {
  const before = ['# Spec', '', 'Original paragraph.', '', '## Footer', 'Unchanged.'].join('\n');
  const after = [
    '# Spec',
    '',
    'Updated paragraph by agent.',
    'Extra added line.',
    '',
    '## Footer',
    'Unchanged.',
  ].join('\n');

  const changed = computeChangedNewLines(before, after);
  assert.equal(changed.has(3), true);
  assert.equal(changed.has(4), true);
  assert.equal(changed.has(1), false);
  assert.equal(changed.has(6), false);

  assert.equal(isBlockLineRangeChanged(1, 3, changed), false);
  assert.equal(isBlockLineRangeChanged(3, 6, changed), true);
  assert.equal(isBlockLineRangeChanged(6, undefined, changed), false);
});
