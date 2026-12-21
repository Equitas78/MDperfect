/**
 * Portable Agent Harness — Core Schema Types (v1)
 *
 * Pure, headless data contracts shared by the validator, resolver, gate runner,
 * adapter compilers, CLI, MCP server, and any external visual cockpit (such as MD Perfect).
 * Zero UI or IDE dependencies.
 */

export const HARNESS_SCHEMA_VERSION = 1 as const;

export type AgentTier = 'frontier' | 'standard' | 'legacy';
export type SkillLayer = 'invariants' | 'guidance' | 'scaffolding';
export type PlanStatus = 'draft' | 'approved' | 'in_progress' | 'verified' | 'archived';
export type GateTrigger = 'on_edit' | 'on_phase_complete' | 'on_plan_complete';
export type GateKind = 'command' | 'path_boundary' | 'diff_budget' | 'human_approval' | 'custom';

export interface ScopeRule {
  allow: string[];
  deny: string[];
}

export interface AdapterConfig {
  mcp?: {
    enabled: boolean;
  };
  cursor_rules?: {
    enabled: boolean;
    output_dir: string;
  };
  agents_md?: {
    enabled: boolean;
    output_file: string;
  };
  claude_md?: {
    enabled: boolean;
    output_file: string;
  };
}

export interface HarnessManifest {
  schema_version: 1;
  project: string;
  active_plan: string;
  default_profile: string;
  adapters: AdapterConfig;
}

export type CustomFieldPrimitive = 'string' | 'number' | 'boolean' | 'enum' | 'string[]';

export interface CustomFieldSpec {
  type: CustomFieldPrimitive;
  required?: boolean;
  values?: string[];
  description?: string;
}

export interface PlanTypeDefinition {
  kind: string;
  description: string;
  allowed_children: string[];
  default_skills: string[];
  default_gates: string[];
  required_sections: string[];
  custom_fields: Record<string, CustomFieldSpec>;
}

export interface PlanRequirement {
  id: string;
  category: string;
  statement: string;
  verified_by: string[];
  mandatory: boolean;
}

export interface PlanPhaseSpec {
  id: string;
  title: string;
  gates: string[];
}

export interface SubplanReference {
  id: string;
  path: string;
  kind: string;
  depends_on: string[];
}

export interface ParsedPlanTask {
  id: string | null;
  phaseId: string | null;
  text: string;
  checked: boolean;
  line: number;
}

export interface PlanDocument {
  id: string;
  kind: string;
  title: string;
  status: PlanStatus;
  parent?: string;
  filePath: string;
  relativePath: string;
  scope: ScopeRule;
  skills: string[];
  phases: PlanPhaseSpec[];
  subplans: SubplanReference[];
  requirements: PlanRequirement[];
  ext: Record<string, unknown>;
  body: string;
  sections: Record<string, string>;
  mermaidBlocks: string[];
  tasks: ParsedPlanTask[];
}

export interface SkillDocument {
  id: string;
  version: number;
  summary: string;
  filePath: string;
  applies_to: string[];
  tags: string[];
  gates: string[];
  layers: Partial<Record<SkillLayer, string>>;
  layerContents: Partial<Record<SkillLayer, string>>;
  body: string;
  source: 'global' | 'repo';
}

export interface GateDefinition {
  id: string;
  kind: GateKind;
  description: string;
  when: GateTrigger[];
  blocking: boolean;
  timeout_sec: number;
  applies_to: string[];
  run?: string;
  max_files?: number;
  max_lines_changed?: number;
  source: 'global' | 'repo';
}

export interface ProfileDefinition {
  id: string;
  label: string;
  tier: AgentTier;
  skill_layers: SkillLayer[];
  context: {
    include_mermaid: boolean;
    include_completed_phases: boolean;
    max_skill_tokens: number;
  };
  execution: {
    require_approval_before_edit: boolean;
    max_active_tasks: number | null;
    enforce_gates_at: GateTrigger[];
  };
  extra_gates: string[];
  source: 'global' | 'repo';
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  file: string;
  message: string;
}

export interface HarnessWorkspace {
  repoRoot: string;
  harnessDir: string;
  manifest: HarnessManifest;
  types: Map<string, PlanTypeDefinition>;
  plans: Map<string, PlanDocument>;
  skills: Map<string, SkillDocument>;
  gates: Map<string, GateDefinition>;
  profiles: Map<string, ProfileDefinition>;
  issues: ValidationIssue[];
}

export interface ResolvedSkillSlice {
  id: string;
  summary: string;
  matchedReason: 'plan' | 'plan_type' | 'parent_plan' | 'glob';
  includedLayers: SkillLayer[];
  content: string;
  estimatedTokens: number;
  truncated: boolean;
}

export interface ResolvedPlanBundle {
  schema_version: 1;
  project: string;
  profile: ProfileDefinition;
  plan: {
    id: string;
    kind: string;
    title: string;
    status: PlanStatus;
    parent?: string;
    relativePath: string;
  };
  planType: PlanTypeDefinition;
  effectiveScope: ScopeRule;
  activePhase: PlanPhaseSpec | null;
  pendingTasks: ParsedPlanTask[];
  completedTaskCount: number;
  totalTaskCount: number;
  blockedBySubplans: string[];
  requirements: PlanRequirement[];
  mermaidBlocks: string[];
  skills: ResolvedSkillSlice[];
  gates: GateDefinition[];
}

export interface GateViolation {
  file?: string;
  line?: number;
  message: string;
}

export interface GateExecutionResult {
  gateId: string;
  kind: GateKind;
  blocking: boolean;
  pass: boolean;
  summary: string;
  durationMs: number;
  violations: GateViolation[];
  rawOutput?: string;
}

export interface GateReceipt {
  gateId: string;
  treeFingerprint: string;
  pass: boolean;
  summary: string;
  timestamp: string;
  approvedBy?: string;
}

export interface ReceiptLedger {
  schema_version: 1;
  receipts: Record<string, GateReceipt>;
}
