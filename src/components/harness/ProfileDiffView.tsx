import React, { useMemo, useState } from 'react';
import {
  compileAgentInstructionMarkdown,
  resolvePlanBundle,
  type HarnessWorkspace,
} from '../../../harness/src/browser';

interface ProfileDiffViewProps {
  workspace: HarnessWorkspace;
  selectedPlanId: string;
}

export const ProfileDiffView: React.FC<ProfileDiffViewProps> = ({ workspace, selectedPlanId }) => {
  const profileList = useMemo(() => Array.from(workspace.profiles.values()), [workspace.profiles]);

  const [leftProfileId, setLeftProfileId] = useState<string>(() =>
    workspace.profiles.has('frontier') ? 'frontier' : (profileList[0]?.id ?? ''),
  );
  const [rightProfileId, setRightProfileId] = useState<string>(() =>
    workspace.profiles.has('legacy')
      ? 'legacy'
      : (profileList[profileList.length - 1]?.id ?? profileList[0]?.id ?? ''),
  );
  const [simulatedFile, setSimulatedFile] = useState('src/engine/parser/blockParser.ts');

  const resolvedLeftId = workspace.profiles.has(leftProfileId)
    ? leftProfileId
    : (profileList[0]?.id ?? '');
  const resolvedRightId = workspace.profiles.has(rightProfileId)
    ? rightProfileId
    : (profileList[profileList.length - 1]?.id ?? profileList[0]?.id ?? '');

  const touchedFiles = useMemo(
    () =>
      simulatedFile
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [simulatedFile],
  );

  const leftBundle = useMemo(() => {
    if (!resolvedLeftId || !selectedPlanId) return null;
    try {
      return resolvePlanBundle(workspace, {
        planId: selectedPlanId,
        profileId: resolvedLeftId,
        touchedFiles,
      });
    } catch {
      return null;
    }
  }, [workspace, selectedPlanId, resolvedLeftId, touchedFiles]);

  const rightBundle = useMemo(() => {
    if (!resolvedRightId || !selectedPlanId) return null;
    try {
      return resolvePlanBundle(workspace, {
        planId: selectedPlanId,
        profileId: resolvedRightId,
        touchedFiles,
      });
    } catch {
      return null;
    }
  }, [workspace, selectedPlanId, resolvedRightId, touchedFiles]);

  if (!leftBundle || !rightBundle) {
    return (
      <div className="p-8 text-sm text-[#63635E] dark:text-[#94A3B8]">
        Define at least one profile in <code className="font-mono">.harness/profiles/</code> to compare resolved contexts.
      </div>
    );
  }

  const leftTokens = leftBundle.skills.reduce((sum, s) => sum + s.estimatedTokens, 0);
  const rightTokens = rightBundle.skills.reduce((sum, s) => sum + s.estimatedTokens, 0);
  const leftCompiled = compileAgentInstructionMarkdown(leftBundle);
  const rightCompiled = compileAgentInstructionMarkdown(rightBundle);

  const leftGateIds = new Set(leftBundle.gates.map((g) => g.id));
  const rightOnlyGates = rightBundle.gates.filter((g) => !leftGateIds.has(g.id)).map((g) => g.id);

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-6" data-testid="profile-diff-view">
      {/* Header Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#141413] dark:text-[#F8FAFC]">
            Agent Profile Context Comparison
          </h2>
          <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-0.5">
            Compare how the exact same plan and skills adapt across model capability tiers without editing plan prose.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-[#63635E] dark:text-[#94A3B8]">
            <span>Touched file</span>
            <input
              type="text"
              value={simulatedFile}
              onChange={(e) => setSimulatedFile(e.target.value)}
              placeholder="src/engine/parser/blockParser.ts"
              className="w-72 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB]"
            />
          </label>
        </div>
      </div>

      {/* Comparison Matrix Table */}
      <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26]">
              <th className="py-3 px-4 font-semibold text-[#63635E] dark:text-[#94A3B8] w-48">
                Dimension
              </th>
              <th className="py-3 px-4">
                <select
                  aria-label="Left comparison profile"
                  value={resolvedLeftId}
                  onChange={(e) => setLeftProfileId(e.target.value)}
                  className="px-2.5 py-1 text-xs font-semibold rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#F8FAFC]"
                >
                  {profileList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.id})
                    </option>
                  ))}
                </select>
              </th>
              <th className="py-3 px-4">
                <select
                  aria-label="Right comparison profile"
                  value={resolvedRightId}
                  onChange={(e) => setRightProfileId(e.target.value)}
                  className="px-2.5 py-1 text-xs font-semibold rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#F8FAFC]"
                >
                  {profileList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.id})
                    </option>
                  ))}
                </select>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFEFEB] dark:divide-[#1E2532]">
            <tr>
              <td className="py-2.5 px-4 font-medium text-[#63635E] dark:text-[#94A3B8]">
                Skill layers sliced
              </td>
              <td className="py-2.5 px-4 font-mono text-[#141413] dark:text-[#ECEFF4]">
                {leftBundle.profile.skill_layers.join(' + ')}
              </td>
              <td className="py-2.5 px-4 font-mono text-[#141413] dark:text-[#ECEFF4]">
                {rightBundle.profile.skill_layers.join(' + ')}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 font-medium text-[#63635E] dark:text-[#94A3B8]">
                Estimated skill tokens
              </td>
              <td className="py-2.5 px-4 font-mono tabular-nums text-[#141413] dark:text-[#ECEFF4]">
                ~{leftTokens} / {leftBundle.profile.context.max_skill_tokens} max
              </td>
              <td className="py-2.5 px-4 font-mono tabular-nums text-[#141413] dark:text-[#ECEFF4]">
                ~{rightTokens} / {rightBundle.profile.context.max_skill_tokens} max
                {rightTokens !== leftTokens && (
                  <span className="ml-2 text-[#2563EB] dark:text-[#60A5FA]">
                    ({rightTokens > leftTokens ? '+' : ''}
                    {rightTokens - leftTokens})
                  </span>
                )}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 font-medium text-[#63635E] dark:text-[#94A3B8]">
                Active task cap
              </td>
              <td className="py-2.5 px-4 font-mono tabular-nums text-[#141413] dark:text-[#ECEFF4]">
                {leftBundle.profile.execution.max_active_tasks ?? 'Unlimited (full phase)'}
              </td>
              <td className="py-2.5 px-4 font-mono tabular-nums text-[#141413] dark:text-[#ECEFF4]">
                {rightBundle.profile.execution.max_active_tasks ?? 'Unlimited (full phase)'}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 font-medium text-[#63635E] dark:text-[#94A3B8]">
                Gate enforcement points
              </td>
              <td className="py-2.5 px-4 font-mono text-[#141413] dark:text-[#ECEFF4]">
                {leftBundle.profile.execution.enforce_gates_at.join(', ') || 'default'}
              </td>
              <td className="py-2.5 px-4 font-mono text-[#141413] dark:text-[#ECEFF4]">
                {rightBundle.profile.execution.enforce_gates_at.join(', ') || 'default'}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-4 font-medium text-[#63635E] dark:text-[#94A3B8]">
                Active gates ({leftBundle.gates.length} vs {rightBundle.gates.length})
              </td>
              <td className="py-2.5 px-4 font-mono text-[#141413] dark:text-[#ECEFF4]">
                {leftBundle.gates.map((g) => g.id).join(', ') || 'None'}
              </td>
              <td className="py-2.5 px-4 font-mono text-[#141413] dark:text-[#ECEFF4]">
                {rightBundle.gates.map((g) => g.id).join(', ') || 'None'}
                {rightOnlyGates.length > 0 && (
                  <span className="ml-2 text-amber-700 dark:text-amber-400">
                    (+{rightOnlyGates.join(', ')})
                  </span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Side-by-Side Compiled Context Payloads */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] flex items-center justify-between text-xs">
            <span className="font-semibold text-[#141413] dark:text-[#F8FAFC]">
              {leftBundle.profile.label}
            </span>
            <span className="font-mono tabular-nums text-[#63635E] dark:text-[#94A3B8]">
              {leftCompiled.split('\n').length} lines
            </span>
          </div>
          <pre className="p-4 text-[12px] leading-relaxed font-mono text-[#141413] dark:text-[#CBD5E1] overflow-auto max-h-[460px] whitespace-pre-wrap break-words">
            {leftCompiled}
          </pre>
        </div>

        <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] flex items-center justify-between text-xs">
            <span className="font-semibold text-[#141413] dark:text-[#F8FAFC]">
              {rightBundle.profile.label}
            </span>
            <span className="font-mono tabular-nums text-[#63635E] dark:text-[#94A3B8]">
              {rightCompiled.split('\n').length} lines
            </span>
          </div>
          <pre className="p-4 text-[12px] leading-relaxed font-mono text-[#141413] dark:text-[#CBD5E1] overflow-auto max-h-[460px] whitespace-pre-wrap break-words">
            {rightCompiled}
          </pre>
        </div>
      </div>
    </div>
  );
};
