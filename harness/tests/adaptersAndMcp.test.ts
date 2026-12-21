import test from 'node:test';
import assert from 'node:assert/strict';
import { compileEnabledAdapters } from '../src/adapters';
import { loadHarnessWorkspace } from '../src/loader';
import { handleMcpRequest } from '../src/mcpServer';
import { resolvePlanBundle } from '../src/resolver';

test('compiles Cursor .mdc rules and AGENTS.md cleanly from resolved profile bundle', () => {
  const ws = loadHarnessWorkspace(process.cwd(), { globalHarnessDir: null });
  const frontierBundle = resolvePlanBundle(ws, { planId: 'plan-001b', profileId: 'frontier' });
  const files = compileEnabledAdapters(ws, frontierBundle);

  const paths = files.map((f) => f.relativePath);
  assert.ok(paths.includes('.cursor/rules/harness-active-plan.mdc'));
  assert.ok(paths.includes('.cursor/rules/harness-skill-typescript-strict.mdc'));
  assert.ok(paths.includes('AGENTS.md'));

  const skillMdc = files.find((f) => f.relativePath.endsWith('harness-skill-typescript-strict.mdc'))!;
  assert.ok(skillMdc.content.includes('globs: src/**/*.ts, src/**/*.tsx, harness/**/*.ts'));
  assert.ok(skillMdc.content.includes('DO NOT HAND-EDIT'));
  assert.ok(skillMdc.content.includes('## Invariants'));
  assert.ok(!skillMdc.content.includes('## Scaffolding'));
});

test('MCP JSON-RPC handler responds to initialize, tools/list, plan_resolve, and skills_resolve', () => {
  const initRes = handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' }, process.cwd());
  assert.equal(initRes?.id, 1);
  assert.ok(initRes?.result);

  const listRes = handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, process.cwd());
  const tools = (listRes?.result as { tools: Array<{ name: string }> }).tools;
  assert.deepEqual(
    tools.map((t) => t.name),
    ['plan_resolve', 'skills_resolve', 'gate_run', 'task_complete'],
  );

  const planRes = handleMcpRequest(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'plan_resolve', arguments: { profile_id: 'legacy', plan_id: 'plan-001b' } },
    },
    process.cwd(),
  );
  const text = (planRes?.result as { content: Array<{ text: string }> }).content[0].text;
  const parsed = JSON.parse(text);
  assert.equal(parsed.profile.id, 'legacy');
  assert.equal(parsed.plan.id, 'plan-001b');
  assert.ok(parsed.gates.some((g: { id: string }) => g.id === 'diff-budget-small'));
});
