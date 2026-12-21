import { matchesAnyGlob, mergeScopes } from './globMatcher';
import type {
  GateDefinition,
  HarnessWorkspace,
  PlanDocument,
  PlanRequirement,
  ProfileDefinition,
  ResolvedPlanBundle,
  ResolvedSkillSlice,
  ScopeRule,
  SkillDocument,
  SkillLayer,
} from './types';
import { HARNESS_SCHEMA_VERSION } from './types';
import { BUILTIN_FEATURE_TYPE } from './validator';

export interface ResolveOptions {
  planId?: string;
  profileId?: string;
  touchedFiles?: string[];
  phaseId?: string;
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function findPlan(workspace: HarnessWorkspace, planIdOrPath?: string): PlanDocument {
  const target = planIdOrPath || workspace.manifest.active_plan;
  if (!target) {
    throw new Error('No plan specified and manifest.active_plan is empty.');
  }

  const direct = workspace.plans.get(target);
  if (direct) return direct;

  for (const plan of workspace.plans.values()) {
    if (plan.relativePath === target || plan.relativePath.endsWith(`/${target}`)) {
      return plan;
    }
  }

  throw new Error(`Plan "${target}" was not found in .harness/plans/.`);
}

export function findProfile(workspace: HarnessWorkspace, profileId?: string): ProfileDefinition {
  const envProfile =
    typeof process !== 'undefined' && process.env ? process.env.HARNESS_PROFILE : undefined;
  const target = profileId || envProfile || workspace.manifest.default_profile;
  if (!target) {
    throw new Error('No profile specified and manifest.default_profile is empty.');
  }
  const profile = workspace.profiles.get(target);
  if (!profile) {
    throw new Error(`Profile "${target}" was not found in profiles/.`);
  }
  return profile;
}

/**
 * Walks parent pointers from root ancestor down to the target plan (cycle-safe).
 */
function getPlanAncestry(workspace: HarnessWorkspace, plan: PlanDocument): PlanDocument[] {
  const chain: PlanDocument[] = [];
  const seen = new Set<string>();
  let current: PlanDocument | undefined = plan;

  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parent ? workspace.plans.get(current.parent) : undefined;
  }

  return chain;
}

/**
 * Finds sibling subplans in the parent's DAG that this plan depends on and are not yet verified.
 */
function findBlockingSubplans(workspace: HarnessWorkspace, plan: PlanDocument): string[] {
  if (!plan.parent) return [];
  const parentPlan = workspace.plans.get(plan.parent);
  if (!parentPlan) return [];

  const ref = parentPlan.subplans.find((sp) => sp.id === plan.id);
  if (!ref) return [];

  const blockers: string[] = [];
  for (const depId of ref.depends_on) {
    const depPlan = workspace.plans.get(depId);
    if (!depPlan || depPlan.status !== 'verified') {
      blockers.push(depId);
    }
  }
  return blockers;
}

function sliceSkillForProfile(
  skill: SkillDocument,
  allowedLayers: SkillLayer[],
  matchedReason: ResolvedSkillSlice['matchedReason'],
): ResolvedSkillSlice | null {
  const includedLayers: SkillLayer[] = [];
  const blocks: string[] = [];

  for (const layer of allowedLayers) {
    const heading = skill.layers[layer];
    const sectionText = skill.layerContents[layer];
    if (heading && sectionText) {
      includedLayers.push(layer);
      blocks.push(`${heading}\n${sectionText}`);
    }
  }

  // Fallback to full skill body if the skill doesn't use explicit layer headings
  if (blocks.length === 0 && Object.keys(skill.layerContents).length === 0 && skill.body.trim()) {
    blocks.push(skill.body.trim());
  }

  if (blocks.length === 0) return null;

  const content = blocks.join('\n\n');
  return {
    id: skill.id,
    summary: skill.summary,
    matchedReason,
    includedLayers,
    content,
    estimatedTokens: estimateTokens(content),
    truncated: false,
  };
}

/**
 * Resolves only the skills relevant to the target plan + touched files, sliced strictly
 * to the capability layers allowed by the active profile and bounded by `max_skill_tokens`.
 */
export function resolveSkillsForContext(
  workspace: HarnessWorkspace,
  profile: ProfileDefinition,
  ancestry: PlanDocument[],
  touchedFiles: string[],
): { slices: ResolvedSkillSlice[]; skillGateIds: string[] } {
  const targetPlan = ancestry[ancestry.length - 1];
  const planType = workspace.types.get(targetPlan.kind) ?? BUILTIN_FEATURE_TYPE;

  const selected = new Map<string, ResolvedSkillSlice['matchedReason']>();

  // 1. Plan type defaults
  for (const skillId of planType.default_skills) {
    selected.set(skillId, 'plan_type');
  }
  // 2. Parent plan inherited skills
  for (let i = 0; i < ancestry.length - 1; i++) {
    for (const skillId of ancestry[i].skills) {
      if (!selected.has(skillId)) selected.set(skillId, 'parent_plan');
    }
  }
  // 3. Target plan explicit skills
  for (const skillId of targetPlan.skills) {
    selected.set(skillId, 'plan');
  }
  // 4. Glob-matched skills against touchedFiles
  if (touchedFiles.length > 0) {
    for (const skill of workspace.skills.values()) {
      if (selected.has(skill.id) || skill.applies_to.length === 0) continue;
      if (touchedFiles.some((file) => matchesAnyGlob(file, skill.applies_to))) {
        selected.set(skill.id, 'glob');
      }
    }
  }

  const slices: ResolvedSkillSlice[] = [];
  const skillGateIds = new Set<string>();
  let usedTokens = 0;
  const maxTokens = profile.context.max_skill_tokens;

  for (const [skillId, reason] of selected.entries()) {
    const skill = workspace.skills.get(skillId);
    if (!skill) continue;

    for (const gateId of skill.gates) {
      skillGateIds.add(gateId);
    }

    const slice = sliceSkillForProfile(skill, profile.skill_layers, reason);
    if (!slice) continue;

    const remaining = maxTokens - usedTokens;
    if (remaining <= 0) {
      break;
    }

    if (slice.estimatedTokens <= remaining) {
      slices.push(slice);
      usedTokens += slice.estimatedTokens;
    } else {
      const maxChars = Math.max(80, remaining * 4);
      const clipped = `${slice.content.slice(0, maxChars).trimEnd()}\n…[truncated to profile token budget]`;
      slices.push({
        ...slice,
        content: clipped,
        estimatedTokens: estimateTokens(clipped),
        truncated: true,
      });
      usedTokens = maxTokens;
      break;
    }
  }

  return { slices, skillGateIds: Array.from(skillGateIds) };
}

/**
 * Deterministically composes the complete execution bundle for a given plan and agent profile.
 * Pure function: performs zero filesystem writes or process execution.
 */
export function resolvePlanBundle(
  workspace: HarnessWorkspace,
  options: ResolveOptions = {},
): ResolvedPlanBundle {
  const plan = findPlan(workspace, options.planId);
  const profile = findProfile(workspace, options.profileId);
  const planType = workspace.types.get(plan.kind) ?? BUILTIN_FEATURE_TYPE;
  const ancestry = getPlanAncestry(workspace, plan);

  // Merge scope from root ancestor down to child (narrowing allow, unioning deny)
  let effectiveScope: ScopeRule = { allow: [], deny: [] };
  for (const node of ancestry) {
    effectiveScope = mergeScopes(effectiveScope, node.scope);
  }

  // Merge requirements (child overrides parent on identical requirement ID)
  const reqMap = new Map<string, PlanRequirement>();
  for (const node of ancestry) {
    for (const req of node.requirements) {
      reqMap.set(req.id, req);
    }
  }
  const requirements = Array.from(reqMap.values());

  // Determine active phase (explicit phaseId, or first phase with unchecked tasks, or first phase)
  let activePhase = options.phaseId
    ? plan.phases.find((p) => p.id === options.phaseId) ?? null
    : null;

  if (!activePhase && plan.phases.length > 0) {
    activePhase =
      plan.phases.find((phase) =>
        plan.tasks.some((task) => task.phaseId === phase.id && !task.checked),
      ) ?? plan.phases[plan.phases.length - 1];
  }

  // Pending tasks (scoped to active phase if phases exist, capped by profile.execution.max_active_tasks)
  const allUnchecked = plan.tasks.filter((task) => !task.checked);
  const phaseUnchecked = activePhase
    ? allUnchecked.filter((task) => task.phaseId === activePhase.id || task.phaseId === null)
    : allUnchecked;

  const taskCap = profile.execution.max_active_tasks;
  const pendingTasks = taskCap ? phaseUnchecked.slice(0, taskCap) : phaseUnchecked;

  // Skills
  const { slices: skills, skillGateIds } = resolveSkillsForContext(
    workspace,
    profile,
    ancestry,
    options.touchedFiles ?? [],
  );

  // Gates: planType defaults + active phase + skill gates + mandatory requirement gates + profile extra_gates
  const gateIdSet = new Set<string>([
    ...planType.default_gates,
    ...(activePhase ? activePhase.gates : []),
    ...skillGateIds,
    ...profile.extra_gates,
  ]);
  for (const req of requirements) {
    if (req.mandatory) {
      for (const gateId of req.verified_by) {
        gateIdSet.add(gateId);
      }
    }
  }

  const gates: GateDefinition[] = [];
  for (const gateId of gateIdSet) {
    const gate = workspace.gates.get(gateId);
    if (gate) gates.push(gate);
  }

  const blockedBySubplans = findBlockingSubplans(workspace, plan);

  return {
    schema_version: HARNESS_SCHEMA_VERSION,
    project: workspace.manifest.project,
    profile,
    plan: {
      id: plan.id,
      kind: plan.kind,
      title: plan.title,
      status: plan.status,
      parent: plan.parent,
      relativePath: plan.relativePath,
    },
    planType,
    effectiveScope,
    activePhase,
    pendingTasks,
    completedTaskCount: plan.tasks.filter((t) => t.checked).length,
    totalTaskCount: plan.tasks.length,
    blockedBySubplans,
    requirements,
    mermaidBlocks: profile.context.include_mermaid ? plan.mermaidBlocks : [],
    skills,
    gates,
  };
}
