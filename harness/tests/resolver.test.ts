import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadHarnessWorkspace } from '../src/loader';
import { resolvePlanBundle } from '../src/resolver';

test('adapts skill layers, task caps, and extra_gates across frontier, standard, and legacy profiles', () => {
  const ws = loadHarnessWorkspace(process.cwd(), { globalHarnessDir: null });

  const frontier = resolvePlanBundle(ws, {
    planId: 'plan-001b',
    profileId: 'frontier',
    touchedFiles: ['src/engine/parser/blockParser.ts'],
  });
  const standard = resolvePlanBundle(ws, {
    planId: 'plan-001b',
    profileId: 'standard',
    touchedFiles: ['src/engine/parser/blockParser.ts'],
  });
  const legacy = resolvePlanBundle(ws, {
    planId: 'plan-001b',
    profileId: 'legacy',
    touchedFiles: ['src/engine/parser/blockParser.ts'],
  });

  // Both plan-declared skill and glob-matched markdown-engine-safety skill are active
  assert.ok(frontier.skills.some((s) => s.id === 'typescript-strict'));
  assert.ok(
    frontier.skills.some((s) => s.id === 'markdown-engine-safety' && s.matchedReason === 'glob'),
  );

  // Frontier gets ONLY invariants; standard gets invariants+guidance; legacy gets all 3 layers
  const fTs = frontier.skills.find((s) => s.id === 'typescript-strict')!;
  const sTs = standard.skills.find((s) => s.id === 'typescript-strict')!;
  const lTs = legacy.skills.find((s) => s.id === 'typescript-strict')!;

  assert.deepEqual(fTs.includedLayers, ['invariants']);
  assert.ok(!fTs.content.includes('## Scaffolding'));
  assert.deepEqual(sTs.includedLayers, ['invariants', 'guidance']);
  assert.deepEqual(lTs.includedLayers, ['invariants', 'guidance', 'scaffolding']);
  assert.ok(lTs.content.includes('## Scaffolding'));

  // Parent requirement REQ-ARCH-01 inherited alongside child requirement REQ-PORT-01
  const reqIds = frontier.requirements.map((r) => r.id);
  assert.ok(reqIds.includes('REQ-ARCH-01'));
  assert.ok(reqIds.includes('REQ-PORT-01'));

  // Parent deny rule (src/components/**) is preserved downward into child effectiveScope
  assert.ok(frontier.effectiveScope.deny.includes('src/components/**'));

  // Legacy profile attaches diff-budget-small automatically; frontier does not
  assert.ok(legacy.gates.some((g) => g.id === 'diff-budget-small'));
  assert.ok(!frontier.gates.some((g) => g.id === 'diff-budget-small'));

  // Upstream dependency plan-001a is verified, so plan-001b is not blocked
  assert.deepEqual(frontier.blockedBySubplans, []);
});

test('caps pending tasks per profile and flags unverified upstream subplan dependencies', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-res-'));
  try {
    const write = (rel: string, content: string) => {
      const full = path.join(repo, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    };

    write(
      '.harness/harness.yaml',
      'schema_version: 1\nproject: dep-test\nactive_plan: plans/b.md\ndefault_profile: legacy\n',
    );
    write(
      '.harness/types/epic.yaml',
      'kind: epic\nallowed_children: [feature]\nrequired_sections: []\n',
    );
    write(
      '.harness/profiles/legacy.yaml',
      'id: legacy\ntier: legacy\nskill_layers: [invariants]\nexecution:\n  max_active_tasks: 1\n',
    );
    write(
      '.harness/plans/epic.md',
      [
        '---',
        'id: ep',
        'kind: epic',
        'status: in_progress',
        'subplans:',
        '  - { id: sub-a, path: plans/a.md, kind: feature, depends_on: [] }',
        '  - { id: sub-b, path: plans/b.md, kind: feature, depends_on: [sub-a] }',
        '---',
        '# Epic',
      ].join('\n'),
    );
    write('.harness/plans/a.md', '---\nid: sub-a\nparent: ep\nkind: feature\nstatus: in_progress\n---\n# A\n');
    write(
      '.harness/plans/b.md',
      [
        '---',
        'id: sub-b',
        'parent: ep',
        'kind: feature',
        'status: approved',
        'phases:',
        '  - { id: p1, title: Phase 1, gates: [] }',
        '---',
        '## Phase: p1',
        '- [ ] [T1] First task',
        '- [ ] [T2] Second task',
        '- [ ] [T3] Third task',
      ].join('\n'),
    );

    const ws = loadHarnessWorkspace(repo, { globalHarnessDir: null });
    const bundle = resolvePlanBundle(ws, { planId: 'sub-b', profileId: 'legacy' });

    assert.deepEqual(bundle.blockedBySubplans, ['sub-a']);
    assert.equal(bundle.pendingTasks.length, 1);
    assert.equal(bundle.pendingTasks[0].id, 'T1');
    assert.equal(bundle.totalTaskCount, 3);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
