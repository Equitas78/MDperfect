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
  ReceiptLedger,
  ScopeRule,
  SkillDocument,
  SkillLayer,
  SubplanReference,
  ValidationIssue,
} from './types';
import { HARNESS_SCHEMA_VERSION } from './types';
import { BUILTIN_FEATURE_TYPE, validateWorkspace } from './validator';
import { parseMarkdownDocument } from './yamlFrontmatter';

export interface MemoryHarnessLoadResult {
  workspace: HarnessWorkspace;
  receipts: ReceiptLedger;
  rawFiles: Record<string, string>;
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

function normalizeHarnessRelativePath(rawKey: string): string {
  const posix = rawKey.replace(/\\/g, '/').replace(/^\/+/, '');
  const marker = '.harness/';
  const idx = posix.lastIndexOf(marker);
  if (idx !== -1) {
    return posix.slice(idx + marker.length);
  }
  return posix;
}

function stripExt(filename: string): string {
  return filename.replace(/\.(yaml|yml|md|json)$/i, '');
}

function basenameOf(relPath: string): string {
  const parts = relPath.split('/');
  return parts[parts.length - 1] ?? relPath;
}

function parseYamlRecord(
  rawText: string,
  relLabel: string,
  issues: ValidationIssue[],
): Record<string, unknown> | null {
  try {
    const parsed = parseYaml(rawText);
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

/**
 * Pure, browser-safe in-memory HarnessWorkspace loader.
 * Accepts a map of file paths (relative to `.harness/` or containing `.harness/`) -> raw text,
 * and produces a fully validated HarnessWorkspace + parsed ReceiptLedger with zero Node APIs.
 */
export function loadHarnessFromFiles(
  inputFiles: Record<string, string>,
  repoLabel = 'workspace',
): MemoryHarnessLoadResult {
  const normalizedFiles: Record<string, string> = {};
  for (const [key, content] of Object.entries(inputFiles)) {
    const rel = normalizeHarnessRelativePath(key);
    if (rel) normalizedFiles[rel] = content;
  }

  const issues: ValidationIssue[] = [];
  const types = new Map<string, PlanTypeDefinition>([[BUILTIN_FEATURE_TYPE.kind, BUILTIN_FEATURE_TYPE]]);
  const plans = new Map<string, PlanDocument>();
  const skills = new Map<string, SkillDocument>();
  const gates = new Map<string, GateDefinition>();
  const profiles = new Map<string, ProfileDefinition>();
  let receipts: ReceiptLedger = { schema_version: HARNESS_SCHEMA_VERSION, receipts: {} };

  const sortedPaths = Object.keys(normalizedFiles).sort();

  for (const relPath of sortedPaths) {
    const rawText = normalizedFiles[relPath];

    if (/^types\/[^/]+\.(yaml|yml)$/i.test(relPath)) {
      const raw = parseYamlRecord(rawText, relPath, issues);
      if (!raw) continue;
      const kind = asString(raw.kind, stripExt(basenameOf(relPath)));
      const rawFields =
        raw.custom_fields && typeof raw.custom_fields === 'object'
          ? (raw.custom_fields as Record<string, unknown>)
          : {};
      const custom_fields: Record<string, CustomFieldSpec> = {};
      for (const [k, v] of Object.entries(rawFields)) {
        if (v && typeof v === 'object') {
          const f = v as Record<string, unknown>;
          custom_fields[k] = {
            type: asString(f.type, 'string') as CustomFieldSpec['type'],
            required: f.required === true,
            values: asStringArray(f.values),
            description: asString(f.description) || undefined,
          };
        }
      }
      types.set(kind, {
        kind,
        description: asString(raw.description),
        allowed_children: asStringArray(raw.allowed_children),
        default_skills: asStringArray(raw.default_skills),
        default_gates: asStringArray(raw.default_gates),
        required_sections: asStringArray(raw.required_sections),
        custom_fields,
      });
      continue;
    }

    if (/^gates\/[^/]+\.(yaml|yml)$/i.test(relPath)) {
      const raw = parseYamlRecord(rawText, relPath, issues);
      if (!raw) continue;
      const id = asString(raw.id, stripExt(basenameOf(relPath)));
      gates.set(id, {
        id,
        kind: asString(raw.kind, 'command') as GateKind,
        description: asString(raw.description),
        when: asStringArray(raw.when) as GateTrigger[],
        blocking: raw.blocking !== false,
        timeout_sec: typeof raw.timeout_sec === 'number' && raw.timeout_sec > 0 ? raw.timeout_sec : 60,
        applies_to: asStringArray(raw.applies_to),
        run: asString(raw.run) || undefined,
        max_files: typeof raw.max_files === 'number' ? raw.max_files : undefined,
        max_lines_changed:
          typeof raw.max_lines_changed === 'number' ? raw.max_lines_changed : undefined,
        source: 'repo',
      });
      continue;
    }

    if (/^profiles\/[^/]+\.(yaml|yml)$/i.test(relPath)) {
      const raw = parseYamlRecord(rawText, relPath, issues);
      if (!raw) continue;
      const id = asString(raw.id, stripExt(basenameOf(relPath)));
      const ctx =
        raw.context && typeof raw.context === 'object' ? (raw.context as Record<string, unknown>) : {};
      const exec =
        raw.execution && typeof raw.execution === 'object'
          ? (raw.execution as Record<string, unknown>)
          : {};
      profiles.set(id, {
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
        source: 'repo',
      });
      continue;
    }

    if (/^skills\/[^/]+\.md$/i.test(relPath)) {
      try {
        const parsed = parseMarkdownDocument(rawText);
        const fm = parsed.frontmatter;
        const id = asString(fm.id, stripExt(basenameOf(relPath)));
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
        skills.set(id, {
          id,
          version: typeof fm.version === 'number' ? fm.version : 1,
          summary: asString(fm.summary),
          filePath: `.harness/${relPath}`,
          applies_to: asStringArray(fm.applies_to),
          tags: asStringArray(fm.tags),
          gates: asStringArray(fm.gates),
          layers,
          layerContents,
          body: parsed.body,
          source: 'repo',
        });
      } catch (err) {
        issues.push({
          severity: 'error',
          code: 'SKILL_PARSE_ERROR',
          file: relPath,
          message: `Failed to parse skill: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
      continue;
    }

    if (/^plans\/[^/]+\.md$/i.test(relPath)) {
      try {
        const parsed = parseMarkdownDocument(rawText);
        const fm = parsed.frontmatter;
        const id = asString(fm.id, stripExt(basenameOf(relPath)));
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

        plans.set(id, {
          id,
          kind: asString(fm.kind, 'feature'),
          title: asString(fm.title, id),
          status: asString(fm.status, 'draft') as PlanStatus,
          parent: asString(fm.parent) || undefined,
          filePath: `.harness/${relPath}`,
          relativePath: relPath,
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
        });
      } catch (err) {
        issues.push({
          severity: 'error',
          code: 'PLAN_PARSE_ERROR',
          file: relPath,
          message: `Failed to parse plan: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
      continue;
    }

    if (relPath === 'state/receipts.json') {
      try {
        const parsed = JSON.parse(rawText) as Partial<ReceiptLedger>;
        if (parsed && typeof parsed.receipts === 'object' && parsed.receipts) {
          receipts = { schema_version: HARNESS_SCHEMA_VERSION, receipts: parsed.receipts };
        }
      } catch {
        // Ignore malformed optional receipts file
      }
    }
  }

  let manifest: HarnessManifest = {
    schema_version: HARNESS_SCHEMA_VERSION,
    project: '',
    active_plan: '',
    default_profile: '',
    adapters: {},
  };

  if (!normalizedFiles['harness.yaml']) {
    issues.push({
      severity: 'error',
      code: 'MANIFEST_NOT_FOUND',
      file: 'harness.yaml',
      message: 'Missing required harness.yaml manifest inside .harness/ folder.',
    });
  } else {
    const raw = parseYamlRecord(normalizedFiles['harness.yaml'], 'harness.yaml', issues);
    if (raw) {
      manifest = {
        schema_version: (raw.schema_version as 1) ?? HARNESS_SCHEMA_VERSION,
        project: asString(raw.project),
        active_plan: asString(raw.active_plan),
        default_profile: asString(raw.default_profile),
        adapters:
          raw.adapters && typeof raw.adapters === 'object'
            ? (raw.adapters as HarnessManifest['adapters'])
            : {},
      };
    }
  }

  const workspace: HarnessWorkspace = {
    repoRoot: repoLabel,
    harnessDir: `${repoLabel}/.harness`,
    manifest,
    types,
    plans,
    skills,
    gates,
    profiles,
    issues,
  };

  workspace.issues = validateWorkspace(workspace);
  return { workspace, receipts, rawFiles: normalizedFiles };
}
