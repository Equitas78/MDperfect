import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFolderTree,
  detectFolderHasHarnessOrSkills,
  groupAndFilterScannedEntries,
} from '../utils/folderTree';
import type { ScannedMarkdownEntry, WatchedFolder } from '../utils/desktopBridge';

const sampleFolders: WatchedFolder[] = [
  { path: 'C:\\Dev\\notes', name: 'notes' },
  { path: 'C:\\Users\\dev\\.cursor\\skills-cursor', name: 'skills-cursor' },
];

const sampleEntries: ScannedMarkdownEntry[] = [
  {
    path: 'C:\\Dev\\notes\\architecture\\rfc.md',
    relativePath: 'architecture/rfc.md',
    rootPath: 'C:\\Dev\\notes',
    rootName: 'notes',
    filename: 'rfc.md',
    extension: 'md',
    sizeBytes: 1200,
    modifiedMs: 1700000000000,
  },
  {
    path: 'C:\\Dev\\notes\\README.md',
    relativePath: 'README.md',
    rootPath: 'C:\\Dev\\notes',
    rootName: 'notes',
    filename: 'README.md',
    extension: 'md',
    sizeBytes: 400,
    modifiedMs: 1700000000000,
  },
  {
    path: 'C:\\Users\\dev\\.cursor\\skills-cursor\\react-ui\\SKILL.md',
    relativePath: 'react-ui/SKILL.md',
    rootPath: 'C:\\Users\\dev\\.cursor\\skills-cursor',
    rootName: 'skills-cursor',
    filename: 'SKILL.md',
    extension: 'md',
    sizeBytes: 900,
    modifiedMs: 1700000000000,
  },
];

test('builds sorted directory-first tree from scanned relative paths', () => {
  const tree = buildFolderTree(sampleEntries.slice(0, 2));
  assert.equal(tree.length, 2);
  assert.equal(tree[0].kind, 'dir');
  assert.equal(tree[0].name, 'architecture');
  assert.equal(tree[0].children?.[0].name, 'rfc.md');
  assert.equal(tree[1].kind, 'file');
  assert.equal(tree[1].name, 'README.md');
});

test('groups and filters scanned entries across multiple Windows roots and detects skills folders', () => {
  const allGroups = groupAndFilterScannedEntries(sampleFolders, sampleEntries, '');
  assert.equal(allGroups.length, 2);
  assert.equal(allGroups[0].entries.length, 2);
  assert.equal(allGroups[0].hasHarnessOrSkills, false);
  assert.equal(allGroups[1].entries.length, 1);
  assert.equal(allGroups[1].hasHarnessOrSkills, true);

  const filtered = groupAndFilterScannedEntries(sampleFolders, sampleEntries, 'rfc');
  assert.equal(filtered[0].entries.length, 1);
  assert.equal(filtered[0].entries[0].filename, 'rfc.md');
  assert.equal(filtered[1].entries.length, 0);

  assert.equal(detectFolderHasHarnessOrSkills([sampleEntries[2]]), true);
});
