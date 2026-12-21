import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import type {
  AgentTier,
  CustomFieldSpec,
  GateDefinition,
  GateKind,
  GateTrigger,
  HarnessManifest,
  HarnessWorkspace,
  PlanDocument,
  PlanPhaseSpec,
  PlanRequirement,
  PlanStatus,
  PlanTypeDefinition,
  ProfileDefinition,
  ScopeRule,
  SkillDocument,
  SkillLayer,
  SubplanReference,
  ValidationIssue,
} from './types';
import { HARNESS_SCHEMA_VERSION } from './types';
import { BUILTIN_FEATURE_TYPE, validateWorkspace } from './validator';
import { parseMarkdownDocument } from './yamlFrontmatter';

export interface LoadHarnessOptions {
  /** Override the global ~/.harness directory (useful for isolated tests or CI). */
  globalHarnessDir?: string | null;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function asScopeRule(raw: unknown): ScopeRule {
  if (!raw || typeof raw !== 'object') return { allow: [], deny: [] };
  const obj = raw as Record<string, unknown>;
  return {
    allow: asStringArray(obj.allow),
    deny: asStringArray(obj.deny),
  };
}

function listFilesWithExt(dirPath: string, exts: string[]): string[] {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && exts.some((ext) => entry.name.endsWith(ext)))
    .map((entry) => path.join(dirPath, entry.name))
    .sort();
}

function readYamlObject(
  filePath: string,
  relLabel: string,
  issues: ValidationIssue[],
): Record<string, unknown> | null {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = parseYaml(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      issues.push({
        severity: 'error',
        code: 'YAML_NOT_OBJECT',
        file: relLabel,
        message: `Expected YAML mapping object in ${relLabel}.`,
      });
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    issues.push({
      severity: 'error',
      code: 'YAML_PARSE_ERROR',
      file: relLabel,
      message: `Failed to parse YAML: ${err instanceof Error ? err.message : String(err)}`,
    });
    return null;
  }
}

function loadPlanTypeFile(filePath: string, issues: ValidationIssue[]): PlanTypeDefinition | null {
  const relLabel = `types/${path.basename(filePath)}`;
  const raw = readYamlObject(filePath, relLabel, issues);
  if (!raw) return null;

  const kind = asString(raw.kind, path.basename(filePath, path.extname(filePath)));
  const rawFields =
    raw.custom_fields && typeof raw.custom_fields === 'object'
      ? (raw.custom_fields as Record<string, unknown>)
      : {};
  const custom_fields: Record<string, CustomFieldSpec> = {};
  for (const [key, val] of Object.entries(rawFields)) {
    if (val && typeof val === 'object') {
      const f = val as Record<string, unknown>;
      custom_fields[key] = {
        type: asString(f.type, 'string') as CustomFieldSpec['type'],
        required: f.required === true,
        values: asStringArray(f.values),
        description: asString(f.description) || undefined,
      };
    }
  }

  return {
    kind,
    description: asString(raw.description),
    allowed_children: asStringArray(raw.allowed_children),
    default_skills: asStringArray(raw.default_skills),
    default_gates: asStringArray(raw.default_gates),
    required_sections: asStringArray(raw.required_sections),
    custom_fields,
  };
}

function loadGateFile(
  filePath: string,
  source: 'global' | 'repo',
  issues: ValidationIssue[],
): GateDefinition | null {
  const relLabel = `gates/${path.basename(filePath)}`;
  const raw = readYamlObject(filePath, relLabel, issues);
  if (!raw) return null;

  const id = asString(raw.id, path.basename(filePath, path.extname(filePath)));
  return {
    id,
    kind: asString(raw.kind, 'command') as GateKind,
    description: asString(raw.description),
    when: asStringArray(raw.when) as GateTrigger[],
    blocking: raw.blocking !== false,
    timeout_sec: typeof raw.timeout_sec === 'number' && raw.timeout_sec > 0 ? raw.timeout_sec : 60,
    applies_to: asStringArray(raw.applies_to),
    run: asString(raw.run) || undefined,
    max_files: typeof raw.max_files === 'number' ? raw.max_files : undefined,
    max_lines_changed: typeof raw.max_lines_changed === 'number' ? raw.max_lines_changed : undefined,
    source,
  };
}

function loadProfileFile(
  filePath: string,
  source: 'global' | 'repo',
  issues: ValidationIssue[],
): ProfileDefinition | null {
  const relLabel = `profiles/${path.basename(filePath)}`;
  const raw = readYamlObject(filePath, relLabel, issues);
  if (!raw) return null;

  const id = asString(raw.id, path.basename(filePath, path.extname(filePath)));
  const ctx =
    raw.context && typeof raw.context === 'object' ? (raw.context as Record<string, unknown>) : {};
  const exec =
    raw.execution && typeof raw.execution === 'object'
      ? (raw.execution as Record<string, unknown>)
      : {};

  return {
    id,
    label: asString(raw.label, id),
    tier: asString(raw.tier, 'standard') as AgentTier,
    skill_layers: asStringArray(raw.skill_layers) as SkillLayer[],
    context: {
      include_mermaid: ctx.include_mermaid !== false,
      include_completed_phases: ctx.include_completed_phases === true,
      max_skill_tokens:
        typeof ctx.max_skill_tokens === 'number' && ctx.max_skill_tokens > 0
          ? ctx.max_skill_tokens
          : 3000,
    },
    execution: {
      require_approval_before_edit: exec.require_approval_before_edit === true,
      max_active_tasks:
        typeof exec.max_active_tasks === 'number' && exec.max_active_tasks > 0
          ? exec.max_active_tasks
          : null,
      enforce_gates_at: asStringArray(exec.enforce_gates_at) as GateTrigger[],
    },
    extra_gates: asStringArray(raw.extra_gates),
    source,
  };
}

function loadSkillFile(
  filePath: string,
  source: 'global' | 'repo',
  issues: ValidationIssue[],
): SkillDocument | null {
  const relLabel = `skills/${path.basename(filePath)}`;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = parseMarkdownDocument(raw);
    const fm = parsed.frontmatter;
    const id = asString(fm.id, path.basename(filePath, '.md'));

    const rawLayers =
      fm.layers && typeof fm.layers === 'object'
        ? (fm.layers as Record<string, unknown>)
        : {
            invariants: '## Invariants',
            guidance: '## Guidance',
            scaffolding: '## Scaffolding',
          };

    const layers: Partial<Record<SkillLayer, string>> = {};
    const layerContents: Partial<Record<SkillLayer, string>> = {};

    for (const layerKey of ['invariants', 'guidance', 'scaffolding'] as const) {
      const heading = asString(rawLayers[layerKey]);
      if (heading) {
        layers[layerKey] = heading;
        if (parsed.sections[heading]) {
          layerContents[layerKey] = parsed.sections[heading];
        }
      }
    }

    return {
      id,
      version: typeof fm.version === 'number' ? fm.version : 1,
      summary: asString(fm.summary),
      filePath,
      applies_to: asStringArray(fm.applies_to),
      tags: asStringArray(fm.tags),
      gates: asStringArray(fm.gates),
      layers,
      layerContents,
      body: parsed.body,
      source,
    };
  } catch (err) {
    issues.push({
      severity: 'error',
      code: 'SKILL_READ_ERROR',
      file: relLabel,
      message: `Failed to read skill: ${err instanceof Error ? err.message : String(err)}`,
    });
    return null;
  }
}

function loadPlanFile(
  filePath: string,
  harnessDir: string,
  issues: ValidationIssue[],
): PlanDocument | null {
  const relativePath = path.relative(harnessDir, filePath).replace(/\\/g, '/');
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = parseMarkdownDocument(raw);
    const fm = parsed.frontmatter;

    const id = asString(fm.id, path.basename(filePath, '.md'));
    const phases: PlanPhaseSpec[] = Array.isArray(fm.phases)
      ? fm.phases
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
          .map((p) => ({
            id: asString(p.id),
            title: asString(p.title, asString(p.id)),
            gates: asStringArray(p.gates),
          }))
          .filter((p) => p.id.length > 0)
      : [];

    const subplans: SubplanReference[] = Array.isArray(fm.subplans)
      ? fm.subplans
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s) => ({
            id: asString(s.id),
            path: asString(s.path),
            kind: asString(s.kind, 'feature'),
            depends_on: asStringArray(s.depends_on),
          }))
          .filter((s) => s.id.length > 0)
      : [];

    const requirements: PlanRequirement[] = Array.isArray(fm.requirements)
      ? fm.requirements
          .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
          .map((r) => ({
            id: asString(r.id),
            category: asString(r.category, 'general'),
            statement: asString(r.statement),
            verified_by: asStringArray(r.verified_by),
            mandatory: r.mandatory !== false,
          }))
          .filter((r) => r.id.length > 0 && r.statement.length > 0)
      : [];

    const ext =
      fm.ext && typeof fm.ext === 'object' && !Array.isArray(fm.ext)
        ? (fm.ext as Record<string, unknown>)
        : {};

    return {
      id,
      kind: asString(fm.kind, 'feature'),
      title: asString(fm.title, id),
      status: asString(fm.status, 'draft') as PlanStatus,
      parent: asString(fm.parent) || undefined,
      filePath,
      relativePath,
      scope: asScopeRule(fm.scope),
      skills: asStringArray(fm.skills),
      phases,
      subplans,
      requirements,
      ext,
      body: parsed.body,
      sections: parsed.sections,
      mermaidBlocks: parsed.mermaidBlocks,
      tasks: parsed.tasks,
    };
  } catch (err) {
    issues.push({
      severity: 'error',
      code: 'PLAN_READ_ERROR',
      file: relativePath,
      message: `Failed to read plan: ${err instanceof Error ? err.message : String(err)}`,
    });
    return null;
  }
}

function loadManifest(harnessDir: string, issues: ValidationIssue[]): HarnessManifest {
  const manifestPath = path.join(harnessDir, 'harness.yaml');
  if (!fs.existsSync(manifestPath)) {
    issues.push({
      severity: 'error',
      code: 'MANIFEST_NOT_FOUND',
      file: 'harness.yaml',
      message: `Missing required manifest at ${manifestPath}.`,
    });
    return {
      schema_version: HARNESS_SCHEMA_VERSION,
      project: '',
      active_plan: '',
      default_profile: '',
      adapters: {},
    };
  }

  const raw = readYamlObject(manifestPath, 'harness.yaml', issues);
  if (!raw) {
    return {
      schema_version: HARNESS_SCHEMA_VERSION,
      project: '',
      active_plan: '',
      default_profile: '',
      adapters: {},
    };
  }

  const adapters =
    raw.adapters && typeof raw.adapters === 'object'
      ? (raw.adapters as HarnessManifest['adapters'])
      : {};

  return {
    schema_version: (raw.schema_version as 1) ?? HARNESS_SCHEMA_VERSION,
    project: asString(raw.project),
    active_plan: asString(raw.active_plan),
    default_profile: asString(raw.default_profile),
    adapters,
  };
}

/**
 * Loads a Portable Agent Harness workspace using the layered merge stack:
 * 1. Built-in default plan type ("feature")
 * 2. Optional global user harness (~/.harness) for portable skills, gates, profiles, types
 * 3. Repository-local .harness/ (overrides global definitions cleanly by ID)
 */
export function loadHarnessWorkspace(
  repoRoot: string,
  options: LoadHarnessOptions = {},
): HarnessWorkspace {
  const resolvedRoot = path.resolve(repoRoot);
  const harnessDir = path.join(resolvedRoot, '.harness');
  const globalDir =
    options.globalHarnessDir === undefined
      ? path.join(os.homedir(), '.harness')
      : options.globalHarnessDir;

  const issues: ValidationIssue[] = [];
  const types = new Map<string, PlanTypeDefinition>([[BUILTIN_FEATURE_TYPE.kind, BUILTIN_FEATURE_TYPE]]);
  const plans = new Map<string, PlanDocument>();
  const skills = new Map<string, SkillDocument>();
  const gates = new Map<string, GateDefinition>();
  const profiles = new Map<string, ProfileDefinition>();

  const loadLayer = (dir: string, source: 'global' | 'repo') => {
    if (!fs.existsSync(dir)) return;

    for (const file of listFilesWithExt(path.join(dir, 'types'), ['.yaml', '.yml'])) {
      const def = loadPlanTypeFile(file, issues);
      if (def) types.set(def.kind, def);
    }
    for (const file of listFilesWithExt(path.join(dir, 'gates'), ['.yaml', '.yml'])) {
      const def = loadGateFile(file, source, issues);
      if (def) gates.set(def.id, def);
    }
    for (const file of listFilesWithExt(path.join(dir, 'profiles'), ['.yaml', '.yml'])) {
      const def = loadProfileFile(file, source, issues);
      if (def) profiles.set(def.id, def);
    }
    for (const file of listFilesWithExt(path.join(dir, 'skills'), ['.md'])) {
      const def = loadSkillFile(file, source, issues);
      if (def) skills.set(def.id, def);
    }
  };

  if (globalDir && globalDir !== harnessDir) {
    loadLayer(globalDir, 'global');
  }
  loadLayer(harnessDir, 'repo');

  for (const file of listFilesWithExt(path.join(harnessDir, 'plans'), ['.md'])) {
    const plan = loadPlanFile(file, harnessDir, issues);
    if (plan) plans.set(plan.id, plan);
  }

  const manifest = loadManifest(harnessDir, issues);

  const workspace: HarnessWorkspace = {
    repoRoot: resolvedRoot,
    harnessDir,
    manifest,
    types,
    plans,
    skills,
    gates,
    profiles,
    issues,
  };

  workspace.issues = validateWorkspace(workspace);
  return workspace;
}
