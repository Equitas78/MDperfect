import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadHarnessWorkspace } from '../src/loader';

function makeTempRepo(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'harness-val-'));
}

function writeFile(root: string, rel: string, content: string): void {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

test('starter .harness workspace in this repository validates with zero errors', () => {
  const ws = loadHarnessWorkspace(process.cwd(), { globalHarnessDir: null });
  const errors = ws.issues.filter((i) => i.severity === 'error');
  assert.deepEqual(errors, []);
  assert.ok(ws.types.has('epic'));
  assert.ok(ws.types.has('migration'));
  assert.ok(ws.plans.has('epic-001'));
  assert.ok(ws.plans.has('plan-001b'));
  assert.ok(ws.profiles.has('frontier'));
  assert.ok(ws.profiles.has('legacy'));
});

test('validates custom plan types (required_sections, custom_fields), DAG cycles, and strict scope narrowing', () => {
  const repo = makeTempRepo();
  try {
    writeFile(
      repo,
      '.harness/harness.yaml',
      'schema_version: 1\nproject: demo\nactive_plan: plans/epic.md\ndefault_profile: frontier\n',
    );
    writeFile(
      repo,
      '.harness/profiles/frontier.yaml',
      'id: frontier\ntier: frontier\nskill_layers: [invariants]\n',
    );
    writeFile(
      repo,
      '.harness/types/epic.yaml',
      'kind: epic\nallowed_children: [migration]\nrequired_sections: ["## Goal"]\n',
    );
    writeFile(
      repo,
      '.harness/types/migration.yaml',
      [
        'kind: migration',
        'required_sections: ["## Rollback Plan"]',
        'custom_fields:',
        '  downtime: { type: enum, values: [none, maintenance], required: true }',
        '  reversible: { type: boolean, required: true }',
      ].join('\n'),
    );
    // Parent epic with a cyclic subplan dependency and disallowed child kind
    writeFile(
      repo,
      '.harness/plans/epic.md',
      [
        '---',
        'id: epic-1',
        'kind: epic',
        'status: approved',
        'scope:',
        '  allow: ["src/db/**"]',
        '  deny: ["src/ui/**"]',
        'subplans:',
        '  - { id: mig-a, path: plans/mig-a.md, kind: migration, depends_on: [mig-b] }',
        '  - { id: mig-b, path: plans/mig-b.md, kind: migration, depends_on: [mig-a] }',
        '---',
        '## Goal',
        'Test validation.',
      ].join('\n'),
    );
    // Child A: missing required section, invalid enum, missing boolean, widens scope outside src/db/**
    writeFile(
      repo,
      '.harness/plans/mig-a.md',
      [
        '---',
        'id: mig-a',
        'parent: epic-1',
        'kind: migration',
        'status: draft',
        'scope:',
        '  allow: ["src/ui/button.tsx"]',
        'ext:',
        '  downtime: invalid-value',
        '---',
        '# Missing Rollback Section',
      ].join('\n'),
    );
    writeFile(
      repo,
      '.harness/plans/mig-b.md',
      [
        '---',
        'id: mig-b',
        'parent: epic-1',
        'kind: migration',
        'status: draft',
        'scope:',
        '  allow: ["src/db/schema.ts"]',
        'ext:',
        '  downtime: none',
        '  reversible: true',
        '---',
        '## Rollback Plan',
        'Drop column safely.',
      ].join('\n'),
    );

    const ws = loadHarnessWorkspace(repo, { globalHarnessDir: null });
    const codes = new Set(ws.issues.map((i) => i.code));
    assert.ok(codes.has('SUBPLAN_CYCLE'));
    assert.ok(codes.has('PLAN_MISSING_SECTION'));
    assert.ok(codes.has('EXT_FIELD_ENUM'));
    assert.ok(codes.has('EXT_FIELD_REQUIRED'));
    assert.ok(codes.has('SCOPE_WIDENING_FORBIDDEN'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('merges global ~/.harness defaults underneath repo .harness overrides cleanly', () => {
  const globalDir = makeTempRepo();
  const repo = makeTempRepo();
  try {
    writeFile(
      globalDir,
      'profiles/frontier.yaml',
      'id: frontier\nlabel: Global Frontier\ntier: frontier\nskill_layers: [invariants]\n',
    );
    writeFile(
      globalDir,
      'skills/shared-skill.md',
      '---\nid: shared-skill\nsummary: Global skill\n---\n## Invariants\n- Global rule\n',
    );

    writeFile(
      repo,
      '.harness/harness.yaml',
      'schema_version: 1\nproject: layered\nactive_plan: plans/p1.md\ndefault_profile: frontier\n',
    );
    // Repo overrides frontier label while keeping global shared-skill
    writeFile(
      repo,
      '.harness/profiles/frontier.yaml',
      'id: frontier\nlabel: Repo Frontier\ntier: frontier\nskill_layers: [invariants]\n',
    );
    writeFile(
      repo,
      '.harness/plans/p1.md',
      '---\nid: p1\nkind: feature\nstatus: approved\nskills: [shared-skill]\n---\n# P1\n',
    );

    const ws = loadHarnessWorkspace(repo, { globalHarnessDir: globalDir });
    assert.equal(ws.issues.filter((i) => i.severity === 'error').length, 0);
    assert.equal(ws.profiles.get('frontier')?.label, 'Repo Frontier');
    assert.equal(ws.profiles.get('frontier')?.source, 'repo');
    assert.equal(ws.skills.get('shared-skill')?.source, 'global');
  } finally {
    fs.rmSync(globalDir, { recursive: true, force: true });
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
