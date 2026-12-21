import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  compileEnabledAdapters,
  isPathInScope,
  loadHarnessFromFiles,
  resolvePlanBundle,
} from '../src/browser';

function collectFilesRecursive(dir: string, base: string, out: Record<string, string>): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'state') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, base, out);
    } else if (/\.(yaml|yml|md|json)$/i.test(entry.name)) {
      const rel = path.relative(base, full).replace(/\\/g, '/');
      out[`/.harness/${rel}`] = fs.readFileSync(full, 'utf8');
    }
  }
}

test('browser-safe memoryLoader produces identical validation, resolution, and adapters as disk loader', () => {
  const harnessDir = path.join(process.cwd(), '.harness');
  const rawMap: Record<string, string> = {};
  collectFilesRecursive(harnessDir, harnessDir, rawMap);

  // Inject an optional receipts.json payload as a local directory picker would read it
  rawMap['.harness/state/receipts.json'] = JSON.stringify({
    schema_version: 1,
    receipts: {
      typecheck: {
        gateId: 'typecheck',
        treeFingerprint: 'abc123',
        pass: true,
        summary: 'Passed (420ms)',
        timestamp: '2026-12-21T12:00:00.000Z',
      },
    },
  });

  const { workspace, receipts } = loadHarnessFromFiles(rawMap, 'md-perfect');
  assert.deepEqual(
    workspace.issues.filter((i) => i.severity === 'error'),
    [],
  );
  assert.equal(workspace.plans.size, 3);
  assert.equal(workspace.profiles.size, 3);
  assert.equal(receipts.receipts.typecheck?.pass, true);

  const frontier = resolvePlanBundle(workspace, { planId: 'plan-001b', profileId: 'frontier' });
  const legacy = resolvePlanBundle(workspace, { planId: 'plan-001b', profileId: 'legacy' });

  assert.equal(frontier.skills[0].includedLayers.length, 1);
  assert.equal(legacy.skills[0].includedLayers.length, 3);
  assert.equal(isPathInScope('harness/src/resolver.ts', frontier.effectiveScope), true);
  assert.equal(isPathInScope('src/components/App.tsx', frontier.effectiveScope), false);

  const adapters = compileEnabledAdapters(workspace, frontier);
  assert.ok(adapters.some((f) => f.relativePath.endsWith('harness-active-plan.mdc')));
  assert.ok(adapters.some((f) => f.relativePath === 'AGENTS.md'));
});
