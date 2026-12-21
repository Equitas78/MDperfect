import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  GitBranch,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  isPathInScope,
  matchesAnyGlob,
  resolvePlanBundle,
  type HarnessWorkspace,
  type PlanDocument,
} from '../../../harness/src/browser';
import type { MermaidPalette, ThemeMode } from '../../engine/types';
import { MermaidDiagram } from '../mermaid/MermaidDiagram';

interface PlanDagViewProps {
  workspace: HarnessWorkspace;
  selectedPlanId: string;
  selectedProfileId: string;
  theme: ThemeMode;
  mermaidPalette: MermaidPalette;
  onSelectPlan: (planId: string) => void;
  onOpenPlanInEditor: (plan: PlanDocument) => void;
}

const SAMPLE_TEST_PATHS = [
  'harness/src/resolver.ts',
  'src/components/App.tsx',
  'src/engine/parser/blockParser.ts',
  'README.md',
];

function formatStatusColor(status: string): string {
  switch (status) {
    case 'verified':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'in_progress':
      return 'text-[#2563EB] dark:text-[#60A5FA]';
    case 'approved':
      return 'text-amber-700 dark:text-amber-400';
    default:
      return 'text-[#63635E] dark:text-[#94A3B8]';
  }
}

export const PlanDagView: React.FC<PlanDagViewProps> = ({
  workspace,
  selectedPlanId,
  selectedProfileId,
  theme,
  mermaidPalette,
  onSelectPlan,
  onOpenPlanInEditor,
}) => {
  const [testPath, setTestPath] = useState('harness/src/resolver.ts');

  const allPlans = useMemo(() => Array.from(workspace.plans.values()), [workspace.plans]);
  const rootPlans = useMemo(() => allPlans.filter((p) => !p.parent), [allPlans]);
  const selectedPlan = workspace.plans.get(selectedPlanId) ?? allPlans[0] ?? null;

  const bundle = useMemo(() => {
    if (!selectedPlan || workspace.profiles.size === 0) return null;
    try {
      return resolvePlanBundle(workspace, {
        planId: selectedPlan.id,
        profileId: selectedProfileId,
        touchedFiles: testPath.trim() ? [testPath.trim()] : [],
      });
    } catch {
      return null;
    }
  }, [workspace, selectedPlan, selectedProfileId, testPath]);

  const scopeEvaluation = useMemo(() => {
    if (!bundle || !testPath.trim()) return null;
    const trimmed = testPath.trim();
    const allowed = isPathInScope(trimmed, bundle.effectiveScope);
    const matchedDeny = bundle.effectiveScope.deny.find((g) => matchesAnyGlob(trimmed, [g]));
    const matchedAllow = bundle.effectiveScope.allow.find((g) => matchesAnyGlob(trimmed, [g]));
    const globSkills = Array.from(workspace.skills.values())
      .filter((s) => s.applies_to.length > 0 && matchesAnyGlob(trimmed, s.applies_to))
      .map((s) => s.id);

    return { allowed, matchedDeny, matchedAllow, globSkills };
  }, [bundle, testPath, workspace.skills]);

  if (!selectedPlan) {
    return (
      <div className="p-8 text-sm text-[#63635E] dark:text-[#94A3B8]">
        No plans found in <code className="font-mono">.harness/plans/</code>.
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-8">
      {/* Section 1: Interactive Plan & Subplan Dependency DAG */}
      <section aria-label="Plan and subplan dependency graph">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#141413] dark:text-[#F8FAFC]">
              Plan & Subplan Dependency Graph
            </h2>
            <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-0.5">
              Select any epic or subplan to inspect its inherited scope, tasks, dependencies, and architecture.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenPlanInEditor(selectedPlan)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open plan in editor</span>
          </button>
        </div>

        <div className="space-y-4">
          {(rootPlans.length > 0 ? rootPlans : allPlans).map((root) => {
            const children = root.subplans
              .map((ref) => ({ ref, doc: workspace.plans.get(ref.id) }))
              .filter((item): item is { ref: typeof item.ref; doc: PlanDocument } => Boolean(item.doc));

            const isRootSelected = root.id === selectedPlan.id;
            const rootDone = root.tasks.filter((t) => t.checked).length;

            return (
              <div
                key={root.id}
                className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden"
              >
                {/* Root / Epic Row */}
                <button
                  type="button"
                  onClick={() => onSelectPlan(root.id)}
                  className={`w-full text-left px-5 py-4 flex items-center justify-between gap-4 transition-colors ${
                    isRootSelected
                      ? 'bg-[#2563EB]/[0.06] dark:bg-[#60A5FA]/[0.1]'
                      : 'hover:bg-[#F7F7F5] dark:hover:bg-[#181E2A]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-mono text-[#63635E] dark:text-[#94A3B8]">
                      <GitBranch className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                      <span>{root.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{root.kind}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${formatStatusColor(root.status)}`}>
                        {root.status.replace('_', ' ')}
                      </span>
                      {typeof root.ext.owner === 'string' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{root.ext.owner}</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-[#141413] dark:text-[#F8FAFC] mt-1 truncate">
                      {root.title}
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[#63635E] dark:text-[#94A3B8] shrink-0">
                    {children.length > 0
                      ? `${children.length} subplans`
                      : `${rootDone}/${root.tasks.length} tasks`}
                  </div>
                </button>

                {/* Typed Subplan DAG Grid */}
                {children.length > 0 && (
                  <div className="border-t border-[#E5E5E1] dark:border-[#232936] px-5 py-4 bg-[#FAFAF9] dark:bg-[#0E1116]/60">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {children.map(({ ref, doc }) => {
                        const isSelected = doc.id === selectedPlan.id;
                        const done = doc.tasks.filter((t) => t.checked).length;
                        const unverifiedDeps = ref.depends_on.filter(
                          (depId) => workspace.plans.get(depId)?.status !== 'verified',
                        );

                        return (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => onSelectPlan(doc.id)}
                            data-testid={`dag-node-${doc.id}`}
                            className={`text-left p-4 rounded-lg border transition-colors ${
                              isSelected
                                ? 'border-[#2563EB] dark:border-[#60A5FA] bg-white dark:bg-[#171E2C]'
                                : 'border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] hover:border-[#C8C8C2] dark:hover:border-[#334155]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#63635E] dark:text-[#94A3B8]">
                              <span>
                                {doc.id} · {doc.kind}
                              </span>
                              <span className={`font-medium ${formatStatusColor(doc.status)}`}>
                                {doc.status.replace('_', ' ')}
                              </span>
                            </div>
                            <div className="text-[13px] font-semibold text-[#141413] dark:text-[#F8FAFC] mt-1.5 leading-snug">
                              {doc.title}
                            </div>
                            <div className="mt-3 pt-2.5 border-t border-[#EFEFEB] dark:border-[#1E2532] flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#63635E] dark:text-[#94A3B8]">
                              <span>
                                {done}/{doc.tasks.length} tasks
                              </span>
                              {ref.depends_on.length > 0 ? (
                                <span className="inline-flex items-center gap-1 truncate">
                                  {unverifiedDeps.length > 0 && (
                                    <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                                  )}
                                  <ArrowRight className="w-3 h-3 shrink-0" />
                                  <span className="truncate">after {ref.depends_on.join(', ')}</span>
                                </span>
                              ) : (
                                <span>root step</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Two-Column Scope Boundary Tester + Active Plan Tasks */}
      {bundle && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Scope Boundary & Glob Tester */}
          <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F8FAFC]">
                Effective Scope Boundaries
              </h3>
              <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-0.5">
                Inherited from parent plans downward; child plans may narrow allow globs but never override parent deny rules.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-medium text-[#63635E] dark:text-[#94A3B8] mb-1.5">
                  Allowed globs
                </div>
                <div className="space-y-1 font-mono text-[12px] text-[#141413] dark:text-[#ECEFF4]">
                  {bundle.effectiveScope.allow.length > 0 ? (
                    bundle.effectiveScope.allow.map((g) => <div key={g}>{g}</div>)
                  ) : (
                    <div className="text-[#787872] dark:text-[#7D8590]">All non-denied paths</div>
                  )}
                </div>
              </div>
              <div>
                <div className="font-medium text-[#63635E] dark:text-[#94A3B8] mb-1.5">
                  Denied globs
                </div>
                <div className="space-y-1 font-mono text-[12px] text-rose-700 dark:text-rose-400">
                  {bundle.effectiveScope.deny.length > 0 ? (
                    bundle.effectiveScope.deny.map((g) => <div key={g}>{g}</div>)
                  ) : (
                    <div className="text-[#787872] dark:text-[#7D8590]">None</div>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E5E5E1] dark:border-[#232936] space-y-2.5">
              <label
                htmlFor="harness-scope-test-input"
                className="block text-xs font-medium text-[#141413] dark:text-[#ECEFF4]"
              >
                Test a file path against scope & skill globs
              </label>
              <input
                id="harness-scope-test-input"
                type="text"
                value={testPath}
                onChange={(e) => setTestPath(e.target.value)}
                placeholder="e.g. src/components/App.tsx"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-[#FAFAF9] dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA]"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {SAMPLE_TEST_PATHS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setTestPath(sample)}
                    className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                      testPath === sample
                        ? 'border-[#2563EB] dark:border-[#60A5FA] bg-[#2563EB]/10 text-[#1D4ED8] dark:text-[#93C5FD]'
                        : 'border-[#E5E5E1] dark:border-[#232936] text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
                    }`}
                  >
                    {sample}
                  </button>
                ))}
              </div>

              {scopeEvaluation && (
                <div
                  data-testid="scope-test-result"
                  className="pt-2 flex flex-col gap-1 text-xs"
                >
                  <div className="flex items-center gap-2 font-medium">
                    {scopeEvaluation.allowed ? (
                      <>
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Allowed by scope
                          {scopeEvaluation.matchedAllow ? ` (${scopeEvaluation.matchedAllow})` : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span className="text-rose-700 dark:text-rose-400">
                          Blocked by path_boundary
                          {scopeEvaluation.matchedDeny
                            ? ` — matches deny "${scopeEvaluation.matchedDeny}"`
                            : ' — outside allow globs'}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-[#63635E] dark:text-[#94A3B8] font-mono text-[11px]">
                    Glob-matched skills:{' '}
                    {scopeEvaluation.globSkills.length > 0
                      ? scopeEvaluation.globSkills.join(', ')
                      : 'none'}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Selected Plan Metadata & Tasks */}
          <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] p-5 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F8FAFC]">
                Tasks & Plan Type Contract
              </h3>
              <span className="text-xs font-mono tabular-nums text-[#63635E] dark:text-[#94A3B8]">
                {bundle.completedTaskCount}/{bundle.totalTaskCount} done
              </span>
            </div>

            <div className="text-xs text-[#63635E] dark:text-[#94A3B8] flex flex-wrap items-center gap-x-2 gap-y-1 font-mono">
              <span>kind: {bundle.plan.kind}</span>
              <span aria-hidden="true">·</span>
              <span>
                required sections:{' '}
                {bundle.planType.required_sections.length > 0
                  ? bundle.planType.required_sections.join(', ')
                  : 'none'}
              </span>
              {Object.keys(selectedPlan.ext).length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    ext:{' '}
                    {Object.entries(selectedPlan.ext)
                      .map(([k, v]) => `${k}=${String(v)}`)
                      .join(', ')}
                  </span>
                </>
              )}
            </div>

            {selectedPlan.tasks.length > 0 ? (
              <ul className="divide-y divide-[#EFEFEB] dark:divide-[#1E2532] border-t border-[#E5E5E1] dark:border-[#232936]">
                {selectedPlan.tasks.map((task) => (
                  <li
                    key={`${task.line}-${task.id ?? task.text}`}
                    className="py-2.5 flex items-start gap-2.5 text-xs"
                  >
                    {task.checked ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span
                        className={
                          task.checked
                            ? 'line-through text-[#787872] dark:text-[#7D8590]'
                            : 'text-[#141413] dark:text-[#ECEFF4]'
                        }
                      >
                        {task.id && (
                          <span className="font-mono font-semibold mr-1.5 text-[#2563EB] dark:text-[#60A5FA]">
                            [{task.id}]
                          </span>
                        )}
                        {task.text}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[#787872] dark:text-[#7D8590] shrink-0">
                      L{task.line}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#63635E] dark:text-[#94A3B8] pt-2 border-t border-[#E5E5E1] dark:border-[#232936]">
                This plan coordinates child subplans rather than direct task checkboxes.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Section 3: Architecture Diagram Preview (reusing MD Perfect Mermaid renderer) */}
      {selectedPlan.mermaidBlocks.length > 0 && (
        <section aria-label="Plan architecture diagrams" className="space-y-3">
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F8FAFC]">
            Plan Architecture Diagram
          </h3>
          {selectedPlan.mermaidBlocks.map((code, idx) => (
            <MermaidDiagram
              key={`${selectedPlan.id}-mermaid-${idx}`}
              diagramId={`harness-${selectedPlan.id}-${idx}`}
              code={code}
              theme={theme}
              palette={mermaidPalette}
              line={1}
            />
          ))}
        </section>
      )}
    </div>
  );
};
