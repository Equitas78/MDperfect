import fs from 'node:fs';
import {
  captureWorkingTreeSnapshot,
  readReceiptLedger,
  type WorkingTreeSnapshot,
} from './gateRunner';
import { findPlan, resolvePlanBundle } from './resolver';
import type { HarnessWorkspace } from './types';

export interface CompleteTaskOptions {
  taskId: string;
  planId?: string;
  profileId?: string;
  snapshot?: WorkingTreeSnapshot;
  skipGateVerification?: boolean;
}

export interface CompleteTaskResult {
  ok: boolean;
  planId: string;
  taskId: string;
  line?: number;
  missingGates: string[];
  message: string;
}

/**
 * Marks a `[T#]` task item complete (`- [ ]` -> `- [x]`) in its Markdown plan file,
 * strictly enforcing that all blocking gates in the resolved bundle have fresh passing
 * receipts matching the current working tree fingerprint.
 */
export function completePlanTask(
  workspace: HarnessWorkspace,
  options: CompleteTaskOptions,
): CompleteTaskResult {
  const plan = findPlan(workspace, options.planId);
  const task = plan.tasks.find((t) => t.id === options.taskId);

  if (!task) {
    return {
      ok: false,
      planId: plan.id,
      taskId: options.taskId,
      missingGates: [],
      message: `Task "${options.taskId}" was not found in plan "${plan.id}".`,
    };
  }

  if (task.checked) {
    return {
      ok: true,
      planId: plan.id,
      taskId: options.taskId,
      line: task.line,
      missingGates: [],
      message: `Task "${options.taskId}" is already completed.`,
    };
  }

  const bundle = resolvePlanBundle(workspace, {
    planId: plan.id,
    profileId: options.profileId,
    phaseId: task.phaseId ?? undefined,
  });

  if (bundle.blockedBySubplans.length > 0) {
    return {
      ok: false,
      planId: plan.id,
      taskId: options.taskId,
      missingGates: [],
      message: `Plan "${plan.id}" is blocked by unverified dependency subplans: ${bundle.blockedBySubplans.join(', ')}.`,
    };
  }

  if (!options.skipGateVerification) {
    const snapshot = options.snapshot ?? captureWorkingTreeSnapshot(workspace.repoRoot);
    const ledger = readReceiptLedger(workspace.harnessDir);

    const blockingGates = bundle.gates.filter((g) => g.blocking);
    const missingGates: string[] = [];

    for (const gate of blockingGates) {
      const receipt = ledger.receipts[gate.id];
      if (!receipt || !receipt.pass || receipt.treeFingerprint !== snapshot.fingerprint) {
        missingGates.push(gate.id);
      }
    }

    if (missingGates.length > 0) {
      return {
        ok: false,
        planId: plan.id,
        taskId: options.taskId,
        line: task.line,
        missingGates,
        message: `Cannot complete task "${options.taskId}": missing fresh passing receipts for blocking gate(s): ${missingGates.join(', ')}. Run "harness check" first.`,
      };
    }
  }

  const raw = fs.readFileSync(plan.filePath, 'utf8');
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const idx = task.line - 1;
  if (idx < 0 || idx >= lines.length) {
    return {
      ok: false,
      planId: plan.id,
      taskId: options.taskId,
      missingGates: [],
      message: `Task line ${task.line} is out of range for ${plan.relativePath}.`,
    };
  }

  const updatedLine = lines[idx].replace(/^(\s*[-*+]\s+)\[ \]/, '$1[x]');
  if (updatedLine === lines[idx]) {
    return {
      ok: false,
      planId: plan.id,
      taskId: options.taskId,
      line: task.line,
      missingGates: [],
      message: `Line ${task.line} in ${plan.relativePath} does not contain an unchecked task box.`,
    };
  }

  lines[idx] = updatedLine;
  fs.writeFileSync(plan.filePath, lines.join('\n'), 'utf8');

  return {
    ok: true,
    planId: plan.id,
    taskId: options.taskId,
    line: task.line,
    missingGates: [],
    message: `Marked task "${options.taskId}" complete on line ${task.line} of ${plan.relativePath}.`,
  };
}
