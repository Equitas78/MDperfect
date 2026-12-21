#!/usr/bin/env node
import { compileAgentInstructionMarkdown, syncAdaptersToDisk } from './adapters';
import {
  captureWorkingTreeSnapshot,
  recordHumanApproval,
  runGatesForBundle,
} from './gateRunner';
import { loadHarnessWorkspace } from './loader';
import { startMcpStdioServer } from './mcpServer';
import { resolvePlanBundle } from './resolver';
import { completePlanTask } from './taskUpdater';
import type { GateTrigger } from './types';

function parseFlags(argv: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        flags[arg.slice(2)] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const val = flags[key];
  return typeof val === 'string' && val.trim() ? val.trim() : undefined;
}

function printUsage(): void {
  console.log(
    [
      'Portable Agent Harness CLI (v1)',
      '',
      'Usage: npx tsx harness/src/cli.ts <command> [options]',
      '',
      'Commands:',
      '  validate                                  Validate .harness/ manifest, types, plans, skills, gates, profiles',
      '  resolve [--profile=id] [--plan=id] [--phase=id] [--files=a,b] [--json]',
      '                                            Resolve context bundle for an agent profile',
      '  check [--when=on_phase_complete] [--profile=id] [--plan=id]',
      '                                            Run applicable verification gates and record receipts',
      '  approve <gate_id> [--by=name]             Record human sign-off for a human_approval gate',
      '  complete <task_id> [--profile=id] [--plan=id]',
      '                                            Mark [T#] complete if blocking gate receipts are fresh',
      '  sync [--profile=id] [--plan=id]           Compile enabled IDE adapters (.cursor/rules, AGENTS.md, CLAUDE.md)',
      '  mcp                                       Start stdio JSON-RPC 2.0 MCP server',
      '',
      'Global Options:',
      '  --repo=/path/to/repo                      Override target repository root (defaults to cwd)',
    ].join('\n'),
  );
}

function main(): void {
  const { positional, flags } = parseFlags(process.argv.slice(2));
  const command = positional[0];
  const repoRoot = getStringFlag(flags, 'repo') ?? process.cwd();

  if (!command || flags.help) {
    printUsage();
    process.exit(command ? 0 : 1);
  }

  if (command === 'mcp') {
    startMcpStdioServer(repoRoot);
    return;
  }

  const workspace = loadHarnessWorkspace(repoRoot);
  const errors = workspace.issues.filter((i) => i.severity === 'error');
  const warnings = workspace.issues.filter((i) => i.severity === 'warning');

  if (command === 'validate') {
    for (const issue of workspace.issues) {
      const tag = issue.severity === 'error' ? 'ERROR' : 'WARN';
      console.log(`[${tag}] ${issue.code} (${issue.file}): ${issue.message}`);
    }
    console.log(
      `\nValidated .harness/: ${workspace.types.size} types, ${workspace.plans.size} plans, ${workspace.skills.size} skills, ${workspace.gates.size} gates, ${workspace.profiles.size} profiles (${errors.length} errors, ${warnings.length} warnings).`,
    );
    process.exit(errors.length > 0 ? 1 : 0);
  }

  if (errors.length > 0) {
    console.error(`Harness validation failed with ${errors.length} error(s):`);
    for (const err of errors) {
      console.error(`  - [${err.code}] (${err.file}): ${err.message}`);
    }
    process.exit(1);
  }

  const profileId = getStringFlag(flags, 'profile');
  const planId = getStringFlag(flags, 'plan');
  const phaseId = getStringFlag(flags, 'phase');

  if (command === 'resolve') {
    const filesRaw = getStringFlag(flags, 'files');
    const touchedFiles = filesRaw ? filesRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const bundle = resolvePlanBundle(workspace, { profileId, planId, phaseId, touchedFiles });
    if (flags.json) {
      console.log(JSON.stringify(bundle, null, 2));
    } else {
      console.log(compileAgentInstructionMarkdown(bundle));
    }
    return;
  }

  if (command === 'check') {
    const when = (getStringFlag(flags, 'when') ?? 'on_phase_complete') as GateTrigger;
    const bundle = resolvePlanBundle(workspace, { profileId, planId, phaseId });
    const run = runGatesForBundle(workspace, bundle, { when });
    for (const res of run.results) {
      const icon = res.pass ? 'PASS' : res.blocking ? 'FAIL' : 'WARN';
      console.log(`[${icon}] ${res.gateId} (${res.kind}): ${res.summary}`);
      for (const v of res.violations) {
        const loc = v.file ? `${v.file}${v.line ? `:${v.line}` : ''} — ` : '';
        console.log(`       • ${loc}${v.message}`);
      }
    }
    console.log(`\nTree fingerprint: ${run.snapshot.fingerprint}`);
    process.exit(run.pass ? 0 : 1);
  }

  if (command === 'approve') {
    const gateId = positional[1];
    if (!gateId) {
      console.error('Usage: harness approve <gate_id> [--by=name]');
      process.exit(1);
    }
    const snapshot = captureWorkingTreeSnapshot(workspace.repoRoot);
    const receipt = recordHumanApproval(
      workspace.harnessDir,
      gateId,
      snapshot.fingerprint,
      getStringFlag(flags, 'by') ?? 'human',
    );
    console.log(`Recorded approval for gate "${receipt.gateId}" on tree ${receipt.treeFingerprint}.`);
    return;
  }

  if (command === 'complete') {
    const taskId = positional[1];
    if (!taskId) {
      console.error('Usage: harness complete <task_id> [--profile=id] [--plan=id]');
      process.exit(1);
    }
    const result = completePlanTask(workspace, { taskId, planId, profileId });
    console.log(result.message);
    process.exit(result.ok ? 0 : 1);
  }

  if (command === 'sync') {
    const bundle = resolvePlanBundle(workspace, { profileId, planId, phaseId });
    const written = syncAdaptersToDisk(workspace, bundle);
    for (const file of written) {
      console.log(`Wrote ${file.relativePath}`);
    }
    console.log(`\nSynced ${written.length} adapter file(s) for profile "${bundle.profile.id}".`);
    return;
  }

  console.error(`Unknown command "${command}".`);
  printUsage();
  process.exit(1);
}

main();
