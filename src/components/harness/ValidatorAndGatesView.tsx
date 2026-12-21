import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, XCircle } from 'lucide-react';
import {
  resolvePlanBundle,
  type HarnessWorkspace,
  type ReceiptLedger,
} from '../../../harness/src/browser';

interface ValidatorAndGatesViewProps {
  workspace: HarnessWorkspace;
  receipts: ReceiptLedger;
  selectedPlanId: string;
  selectedProfileId: string;
  onChangeProfile: (profileId: string) => void;
}

export const ValidatorAndGatesView: React.FC<ValidatorAndGatesViewProps> = ({
  workspace,
  receipts,
  selectedPlanId,
  selectedProfileId,
  onChangeProfile,
}) => {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const profileList = useMemo(() => Array.from(workspace.profiles.values()), [workspace.profiles]);

  const errors = useMemo(
    () => workspace.issues.filter((i) => i.severity === 'error'),
    [workspace.issues],
  );
  const warnings = useMemo(
    () => workspace.issues.filter((i) => i.severity === 'warning'),
    [workspace.issues],
  );

  const bundle = useMemo(() => {
    if (!selectedPlanId || !selectedProfileId) return null;
    try {
      return resolvePlanBundle(workspace, {
        planId: selectedPlanId,
        profileId: selectedProfileId,
      });
    } catch {
      return null;
    }
  }, [workspace, selectedPlanId, selectedProfileId]);

  const cliCheckCommand = `npx tsx harness/src/cli.ts check --profile=${selectedProfileId} --plan=${selectedPlanId}`;

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCheckCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-8" data-testid="validator-gates-view">
      {/* 1. Live Schema Validation */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#141413] dark:text-[#F8FAFC]">
              Live Schema Validation
            </h2>
            <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-0.5">
              Validates manifest, plan types, required sections, custom fields, subplan DAG acyclicity, and strict scope narrowing.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums flex items-center gap-2">
            {errors.length === 0 ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                Valid schema
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-medium">
                <XCircle className="w-4 h-4" />
                {errors.length} error{errors.length === 1 ? '' : 's'}
              </span>
            )}
            <span aria-hidden="true" className="text-[#C8C8C2] dark:text-[#334155]">
              ·
            </span>
            <span className="text-[#63635E] dark:text-[#94A3B8]">
              {warnings.length} warning{warnings.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {workspace.issues.length === 0 ? (
          <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] px-5 py-4 text-xs text-[#63635E] dark:text-[#94A3B8] flex items-center justify-between gap-4">
            <span>
              All {workspace.types.size} plan types, {workspace.plans.size} plans,{' '}
              {workspace.skills.size} skills, {workspace.gates.size} gates, and{' '}
              {workspace.profiles.size} profiles passed schema v1 validation.
            </span>
            <span className="font-mono text-emerald-700 dark:text-emerald-400 shrink-0">
              0 issues
            </span>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden">
            <ul className="divide-y divide-[#EFEFEB] dark:divide-[#1E2532]">
              {workspace.issues.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`} className="px-4 py-3 flex items-start gap-3 text-xs">
                  {issue.severity === 'error' ? (
                    <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[11px] text-[#63635E] dark:text-[#94A3B8]">
                      {issue.code} · {issue.file}
                    </div>
                    <div className="text-[#141413] dark:text-[#ECEFF4] mt-0.5">{issue.message}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 2. Traceable Requirements Contract */}
      {bundle && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F8FAFC]">
            Traceable Requirements Contract
          </h3>
          {bundle.requirements.length === 0 ? (
            <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] px-5 py-4 text-xs text-[#63635E] dark:text-[#94A3B8]">
              No explicit requirements declared on this plan or its ancestors.
            </div>
          ) : (
            <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] text-[#63635E] dark:text-[#94A3B8]">
                    <th className="py-2.5 px-4 font-semibold">ID</th>
                    <th className="py-2.5 px-4 font-semibold">Category</th>
                    <th className="py-2.5 px-4 font-semibold">Enforcement</th>
                    <th className="py-2.5 px-4 font-semibold">Requirement</th>
                    <th className="py-2.5 px-4 font-semibold">Verified By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFEB] dark:divide-[#1E2532]">
                  {bundle.requirements.map((req) => (
                    <tr key={req.id}>
                      <td className="py-3 px-4 font-mono font-medium text-[#141413] dark:text-[#F8FAFC] whitespace-nowrap">
                        {req.id}
                      </td>
                      <td className="py-3 px-4 text-[#63635E] dark:text-[#94A3B8] whitespace-nowrap">
                        {req.category}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={
                            req.mandatory
                              ? 'text-[#141413] dark:text-[#ECEFF4] font-medium'
                              : 'text-[#63635E] dark:text-[#94A3B8]'
                          }
                        >
                          {req.mandatory ? 'Mandatory' : 'Advisory'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#141413] dark:text-[#ECEFF4]">
                        {req.statement}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#2563EB] dark:text-[#60A5FA] whitespace-nowrap">
                        {req.verified_by.join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 3. Active Verification Gates & Receipts Board */}
      {bundle && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F8FAFC]">
                Active Verification Gates ({bundle.profile.id})
              </h3>
              <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-0.5">
                Executable guardrails enforced before tasks can be marked complete.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Gate inspection profile"
                value={selectedProfileId}
                onChange={(e) => onChangeProfile(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4]"
              >
                {profileList.map((p) => (
                  <option key={p.id} value={p.id}>
                    Profile: {p.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleCopyCli()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
              >
                {copiedCmd ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedCmd ? 'Copied CLI check' : 'Copy CLI check'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] text-[#63635E] dark:text-[#94A3B8]">
                  <th className="py-2.5 px-4 font-semibold">Gate ID</th>
                  <th className="py-2.5 px-4 font-semibold">Kind</th>
                  <th className="py-2.5 px-4 font-semibold">Triggers</th>
                  <th className="py-2.5 px-4 font-semibold">Definition</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFEB] dark:divide-[#1E2532]">
                {bundle.gates.map((gate) => {
                  const receipt = receipts.receipts[gate.id];
                  return (
                    <tr key={gate.id}>
                      <td className="py-3 px-4 font-mono font-medium text-[#141413] dark:text-[#F8FAFC] whitespace-nowrap">
                        {gate.id}
                        {!gate.blocking && (
                          <span className="ml-1.5 text-[#787872] dark:text-[#7D8590] font-normal">
                            (advisory)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#63635E] dark:text-[#94A3B8] whitespace-nowrap">
                        {gate.kind}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#63635E] dark:text-[#94A3B8] whitespace-nowrap">
                        {gate.when.join(', ')}
                      </td>
                      <td className="py-3 px-4 text-[#141413] dark:text-[#ECEFF4]">
                        <div>{gate.description}</div>
                        {gate.run && (
                          <div className="font-mono text-[11px] text-[#63635E] dark:text-[#94A3B8] mt-0.5">
                            {gate.run}
                          </div>
                        )}
                        {gate.kind === 'diff_budget' && (
                          <div className="font-mono text-[11px] text-[#63635E] dark:text-[#94A3B8] mt-0.5 tabular-nums">
                            max_files: {gate.max_files ?? '∞'} · max_lines:{' '}
                            {gate.max_lines_changed ?? '∞'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {receipt ? (
                          <span
                            className={
                              receipt.pass
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : 'text-rose-700 dark:text-rose-400 font-medium'
                            }
                          >
                            {receipt.pass ? 'Passed' : 'Failed'} · {receipt.treeFingerprint.slice(0, 7)}
                          </span>
                        ) : (
                          <span className="text-[#787872] dark:text-[#7D8590]">Not run yet</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
