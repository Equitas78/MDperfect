import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { recordHumanApproval, runGatesForBundle } from '../src/gateRunner';
import { loadHarnessWorkspace } from '../src/loader';
import { resolvePlanBundle } from '../src/resolver';
import { completePlanTask } from '../src/taskUpdater';

test('runs command, path_boundary, diff_budget, custom JSON protocol, and human_approval gates and enforces task receipts', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-gates-'));
  try {
    const write = (rel: string, content: string) => {
      const full = path.join(repo, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    };

    write(
      '.harness/harness.yaml',
      'schema_version: 1\nproject: gate-demo\nactive_plan: plans/p1.md\ndefault_profile: legacy\n',
    );
    write(
      '.harness/profiles/legacy.yaml',
      [
        'id: legacy',
        'tier: legacy',
        'skill_layers: [invariants]',
        'execution:',
        '  enforce_gates_at: [on_edit, on_phase_complete]',
        'extra_gates: [budget]',
      ].join('\n'),
    );
    write(
      '.harness/gates/ok-cmd.yaml',
      'id: ok-cmd\nkind: command\ndescription: Echo ok\nrun: "node -e \\"process.exit(0)\\""\nwhen: [on_phase_complete]\nblocking: true\n',
    );
    write(
      '.harness/gates/scope.yaml',
      'id: scope\nkind: path_boundary\ndescription: Scope check\nwhen: [on_edit, on_phase_complete]\nblocking: true\n',
    );
    write(
      '.harness/gates/budget.yaml',
      'id: budget\nkind: diff_budget\ndescription: Small budget\nmax_files: 2\nmax_lines_changed: 50\nwhen: [on_edit, on_phase_complete]\nblocking: true\n',
    );
    write(
      '.harness/gates/custom-json.yaml',
      [
        'id: custom-json',
        'kind: custom',
        'description: Custom JSON check',
        'run: "node -e \\"console.log(JSON.stringify({ pass: true, summary: \'All clear\', violations: [] }))\\""',
        'when: [on_phase_complete]',
        'blocking: true',
      ].join('\n'),
    );
    write(
      '.harness/gates/signoff.yaml',
      'id: signoff\nkind: human_approval\ndescription: Human sign-off\nwhen: [on_phase_complete]\nblocking: true\n',
    );
    write(
      '.harness/plans/p1.md',
      [
        '---',
        'id: p1',
        'kind: feature',
        'status: in_progress',
        'scope:',
        '  allow: ["src/core/**"]',
        '  deny: ["src/forbidden/**"]',
        'phases:',
        '  - id: build',
        '    title: Build',
        '    gates: [ok-cmd, scope, custom-json, signoff]',
        '---',
        '## Phase: build',
        '- [ ] [T1] Implement core helper',
      ].join('\n'),
    );

    const ws = loadHarnessWorkspace(repo, { globalHarnessDir: null });
    const bundle = resolvePlanBundle(ws, { planId: 'p1', profileId: 'legacy' });

    // 1. Out-of-scope & over-budget snapshot fails path_boundary + diff_budget + pending human_approval
    const badSnapshot = {
      fingerprint: 'tree-bad-1',
      changedFiles: ['src/core/a.ts', 'src/forbidden/secret.ts', 'src/core/b.ts'],
      changedLines: 120,
    };
    const failRun = runGatesForBundle(ws, bundle, {
      when: 'on_phase_complete',
      snapshot: badSnapshot,
    });
    assert.equal(failRun.pass, false);
    assert.equal(failRun.results.find((r) => r.gateId === 'scope')?.pass, false);
    assert.equal(failRun.results.find((r) => r.gateId === 'budget')?.pass, false);
    assert.equal(failRun.results.find((r) => r.gateId === 'custom-json')?.pass, true);
    assert.equal(failRun.results.find((r) => r.gateId === 'signoff')?.pass, false);

    // 2. Completing task before gates pass MUST be rejected
    const blockedComplete = completePlanTask(ws, {
      taskId: 'T1',
      planId: 'p1',
      profileId: 'legacy',
      snapshot: badSnapshot,
    });
    assert.equal(blockedComplete.ok, false);
    assert.ok(blockedComplete.missingGates.includes('scope'));
    assert.ok(blockedComplete.missingGates.includes('signoff'));

    // 3. Clean snapshot + human approval passes all gates and allows task completion
    const goodSnapshot = {
      fingerprint: 'tree-good-2',
      changedFiles: ['src/core/a.ts'],
      changedLines: 20,
    };
    recordHumanApproval(ws.harnessDir, 'signoff', goodSnapshot.fingerprint, 'joe');
    const passRun = runGatesForBundle(ws, bundle, {
      when: 'on_phase_complete',
      snapshot: goodSnapshot,
    });
    assert.equal(passRun.pass, true);

    const done = completePlanTask(ws, {
      taskId: 'T1',
      planId: 'p1',
      profileId: 'legacy',
      snapshot: goodSnapshot,
    });
    assert.equal(done.ok, true);
    const updatedPlanText = fs.readFileSync(path.join(repo, '.harness/plans/p1.md'), 'utf8');
    assert.ok(updatedPlanText.includes('- [x] [T1] Implement core helper'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
