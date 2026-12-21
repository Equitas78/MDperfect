import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isPathInScope, matchesAnyGlob } from './globMatcher';
import type {
  GateDefinition,
  GateExecutionResult,
  GateReceipt,
  GateTrigger,
  GateViolation,
  HarnessWorkspace,
  ReceiptLedger,
  ResolvedPlanBundle,
} from './types';
import { HARNESS_SCHEMA_VERSION } from './types';

export interface WorkingTreeSnapshot {
  fingerprint: string;
  changedFiles: string[];
  changedLines: number;
}

export interface RunGatesOptions {
  when: GateTrigger;
  snapshot?: WorkingTreeSnapshot;
  writeReceipts?: boolean;
}

function getLedgerPath(harnessDir: string): string {
  return path.join(harnessDir, 'state', 'receipts.json');
}

export function readReceiptLedger(harnessDir: string): ReceiptLedger {
  const ledgerPath = getLedgerPath(harnessDir);
  if (!fs.existsSync(ledgerPath)) {
    return { schema_version: HARNESS_SCHEMA_VERSION, receipts: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) as Partial<ReceiptLedger>;
    if (parsed && typeof parsed.receipts === 'object' && parsed.receipts) {
      return { schema_version: HARNESS_SCHEMA_VERSION, receipts: parsed.receipts };
    }
  } catch {
    // Corrupted state file resets cleanly to empty ledger
  }
  return { schema_version: HARNESS_SCHEMA_VERSION, receipts: {} };
}

export function writeReceiptLedger(harnessDir: string, ledger: ReceiptLedger): void {
  const ledgerPath = getLedgerPath(harnessDir);
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  fs.writeFileSync(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
}

/**
 * Captures the current git working-tree diff fingerprint, modified file list, and
 * total changed line count. Falls back cleanly if the folder is not a git repo.
 */
export function captureWorkingTreeSnapshot(repoRoot: string): WorkingTreeSnapshot {
  const statusRes = spawnSync('git', ['status', '--porcelain'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const diffRes = spawnSync('git', ['diff', '--numstat'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const headRes = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });

  if (statusRes.status !== 0) {
    return {
      fingerprint: crypto.createHash('sha256').update(repoRoot).digest('hex').slice(0, 16),
      changedFiles: [],
      changedLines: 0,
    };
  }

  const changedFiles = (statusRes.stdout || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.slice(2).trim().replace(/^"|"$/g, ''))
    .filter((f) => !f.startsWith('.harness/state/'));

  let changedLines = 0;
  for (const line of (diffRes.stdout || '').split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 2) {
      const added = Number.parseInt(parts[0], 10);
      const removed = Number.parseInt(parts[1], 10);
      if (Number.isFinite(added)) changedLines += added;
      if (Number.isFinite(removed)) changedLines += removed;
    }
  }

  const hash = crypto
    .createHash('sha256')
    .update(headRes.stdout || '')
    .update('\n')
    .update(statusRes.stdout || '')
    .update('\n')
    .update(diffRes.stdout || '')
    .digest('hex')
    .slice(0, 16);

  return { fingerprint: hash, changedFiles, changedLines };
}

/**
 * Records an explicit human approval receipt for a `human_approval` gate against the
 * current working tree fingerprint.
 */
export function recordHumanApproval(
  harnessDir: string,
  gateId: string,
  treeFingerprint: string,
  approvedBy = 'human',
): GateReceipt {
  const ledger = readReceiptLedger(harnessDir);
  const receipt: GateReceipt = {
    gateId,
    treeFingerprint,
    pass: true,
    summary: `Approved by ${approvedBy}`,
    timestamp: new Date().toISOString(),
    approvedBy,
  };
  ledger.receipts[gateId] = receipt;
  writeReceiptLedger(harnessDir, ledger);
  return receipt;
}

function executeShellGate(
  gate: GateDefinition,
  repoRoot: string,
  expectJsonProtocol: boolean,
): GateExecutionResult {
  const start = Date.now();
  if (!gate.run) {
    return {
      gateId: gate.id,
      kind: gate.kind,
      blocking: gate.blocking,
      pass: false,
      summary: `Gate "${gate.id}" has no run command configured.`,
      durationMs: 0,
      violations: [{ message: 'Missing run command.' }],
    };
  }

  const proc = spawnSync(gate.run, {
    cwd: repoRoot,
    shell: true,
    encoding: 'utf8',
    timeout: gate.timeout_sec * 1000,
  });

  const durationMs = Date.now() - start;
  const stdout = (proc.stdout || '').trim();
  const stderr = (proc.stderr || '').trim();
  const combined = [stdout, stderr].filter(Boolean).join('\n');

  if (proc.error) {
    return {
      gateId: gate.id,
      kind: gate.kind,
      blocking: gate.blocking,
      pass: false,
      summary: `Gate command error: ${proc.error.message}`,
      durationMs,
      violations: [{ message: proc.error.message }],
      rawOutput: combined,
    };
  }

  if (expectJsonProtocol) {
    try {
      const parsed = JSON.parse(stdout) as {
        pass?: unknown;
        summary?: unknown;
        violations?: Array<{ file?: string; line?: number; message?: string }>;
      };
      const pass = parsed.pass === true && proc.status === 0;
      const violations: GateViolation[] = Array.isArray(parsed.violations)
        ? parsed.violations
            .filter((v) => v && typeof v.message === 'string')
            .map((v) => ({
              file: typeof v.file === 'string' ? v.file : undefined,
              line: typeof v.line === 'number' ? v.line : undefined,
              message: v.message as string,
            }))
        : [];
      return {
        gateId: gate.id,
        kind: gate.kind,
        blocking: gate.blocking,
        pass,
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary
            : pass
              ? 'Custom gate passed.'
              : 'Custom gate failed.',
        durationMs,
        violations,
        rawOutput: combined,
      };
    } catch {
      return {
        gateId: gate.id,
        kind: gate.kind,
        blocking: gate.blocking,
        pass: false,
        summary: `Custom gate "${gate.id}" did not emit valid JSON Gate Protocol on stdout.`,
        durationMs,
        violations: [{ message: 'Expected JSON { pass, summary, violations? } on stdout.' }],
        rawOutput: combined,
      };
    }
  }

  const pass = proc.status === 0;
  return {
    gateId: gate.id,
    kind: gate.kind,
    blocking: gate.blocking,
    pass,
    summary: pass ? `Passed (${durationMs}ms)` : `Command exited with code ${proc.status ?? -1}`,
    durationMs,
    violations: pass ? [] : [{ message: stderr || stdout || 'Command failed.' }],
    rawOutput: combined,
  };
}

export function evaluateSingleGate(
  gate: GateDefinition,
  workspace: HarnessWorkspace,
  bundle: ResolvedPlanBundle,
  snapshot: WorkingTreeSnapshot,
): GateExecutionResult {
  const start = Date.now();

  if (gate.kind === 'path_boundary') {
    const violations: GateViolation[] = [];
    for (const file of snapshot.changedFiles) {
      if (!isPathInScope(file, bundle.effectiveScope)) {
        violations.push({
          file,
          message: `Modified file "${file}" is outside active plan scope.`,
        });
      }
    }
    return {
      gateId: gate.id,
      kind: gate.kind,
      blocking: gate.blocking,
      pass: violations.length === 0,
      summary:
        violations.length === 0
          ? `All ${snapshot.changedFiles.length} modified file(s) are within plan scope.`
          : `${violations.length} file(s) violate plan scope boundaries.`,
      durationMs: Date.now() - start,
      violations,
    };
  }

  if (gate.kind === 'diff_budget') {
    const violations: GateViolation[] = [];
    if (gate.max_files !== undefined && snapshot.changedFiles.length > gate.max_files) {
      violations.push({
        message: `Changed ${snapshot.changedFiles.length} files, exceeding budget of ${gate.max_files}.`,
      });
    }
    if (gate.max_lines_changed !== undefined && snapshot.changedLines > gate.max_lines_changed) {
      violations.push({
        message: `Changed ${snapshot.changedLines} lines, exceeding budget of ${gate.max_lines_changed}.`,
      });
    }
    return {
      gateId: gate.id,
      kind: gate.kind,
      blocking: gate.blocking,
      pass: violations.length === 0,
      summary:
        violations.length === 0
          ? `Within diff budget (${snapshot.changedFiles.length} files, ${snapshot.changedLines} lines).`
          : 'Diff budget exceeded.',
      durationMs: Date.now() - start,
      violations,
    };
  }

  if (gate.kind === 'human_approval') {
    const ledger = readReceiptLedger(workspace.harnessDir);
    const receipt = ledger.receipts[gate.id];
    const approved = Boolean(
      receipt && receipt.pass && receipt.treeFingerprint === snapshot.fingerprint,
    );
    return {
      gateId: gate.id,
      kind: gate.kind,
      blocking: gate.blocking,
      pass: approved,
      summary: approved
        ? `Human approval recorded (${receipt.approvedBy ?? 'human'}).`
        : `Pending human sign-off. Run "harness approve ${gate.id}" to record approval.`,
      durationMs: Date.now() - start,
      violations: approved ? [] : [{ message: `Human approval required for gate "${gate.id}".` }],
    };
  }

  if (gate.kind === 'custom') {
    return executeShellGate(gate, workspace.repoRoot, true);
  }

  return executeShellGate(gate, workspace.repoRoot, false);
}

/**
 * Runs all active gates in `bundle` that trigger on `options.when` (and match `applies_to`
 * when modified files exist), writing fresh receipts to `.harness/state/receipts.json`.
 */
export function runGatesForBundle(
  workspace: HarnessWorkspace,
  bundle: ResolvedPlanBundle,
  options: RunGatesOptions,
): {
  pass: boolean;
  snapshot: WorkingTreeSnapshot;
  results: GateExecutionResult[];
} {
  const snapshot = options.snapshot ?? captureWorkingTreeSnapshot(workspace.repoRoot);
  const profileTriggers = new Set(bundle.profile.execution.enforce_gates_at);
  const results: GateExecutionResult[] = [];

  for (const gate of bundle.gates) {
    const matchesTrigger = gate.when.includes(options.when);
    if (!matchesTrigger) continue;

    // Respect profile enforcement schedule unless gate is explicitly human_approval
    if (
      profileTriggers.size > 0 &&
      !profileTriggers.has(options.when) &&
      gate.kind !== 'human_approval'
    ) {
      continue;
    }

    // If gate specifies applies_to globs and we have a changedFiles list, skip if irrelevant
    if (
      gate.applies_to.length > 0 &&
      snapshot.changedFiles.length > 0 &&
      !snapshot.changedFiles.some((f) => matchesAnyGlob(f, gate.applies_to))
    ) {
      continue;
    }

    results.push(evaluateSingleGate(gate, workspace, bundle, snapshot));
  }

  if (options.writeReceipts !== false && results.length > 0) {
    const ledger = readReceiptLedger(workspace.harnessDir);
    const now = new Date().toISOString();
    for (const res of results) {
      if (res.kind === 'human_approval') continue; // never overwrite manual approval receipts
      ledger.receipts[res.gateId] = {
        gateId: res.gateId,
        treeFingerprint: snapshot.fingerprint,
        pass: res.pass,
        summary: res.summary,
        timestamp: now,
      };
    }
    writeReceiptLedger(workspace.harnessDir, ledger);
  }

  const pass = results.every((res) => !res.blocking || res.pass);
  return { pass, snapshot, results };
}
