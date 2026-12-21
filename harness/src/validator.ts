import { isAllowPatternWithinParent } from './globMatcher';
import type {
  CustomFieldSpec,
  GateDefinition,
  HarnessWorkspace,
  PlanDocument,
  PlanTypeDefinition,
  ValidationIssue,
} from './types';
import { HARNESS_SCHEMA_VERSION } from './types';

export const BUILTIN_FEATURE_TYPE: PlanTypeDefinition = {
  kind: 'feature',
  description: 'Default software feature implementation plan',
  allowed_children: [],
  default_skills: [],
  default_gates: [],
  required_sections: [],
  custom_fields: {},
};

const VALID_PLAN_STATUSES = new Set(['draft', 'approved', 'in_progress', 'verified', 'archived']);
const VALID_GATE_KINDS = new Set([
  'command',
  'path_boundary',
  'diff_budget',
  'human_approval',
  'custom',
]);
const VALID_GATE_TRIGGERS = new Set(['on_edit', 'on_phase_complete', 'on_plan_complete']);
const VALID_AGENT_TIERS = new Set(['frontier', 'standard', 'legacy']);
const VALID_SKILL_LAYERS = new Set(['invariants', 'guidance', 'scaffolding']);

function validateCustomFieldValue(
  fieldName: string,
  value: unknown,
  spec: CustomFieldSpec,
  file: string,
  issues: ValidationIssue[],
): void {
  if (value === undefined || value === null) {
    if (spec.required) {
      issues.push({
        severity: 'error',
        code: 'EXT_FIELD_REQUIRED',
        file,
        message: `Missing required custom field "ext.${fieldName}".`,
      });
    }
    return;
  }

  switch (spec.type) {
    case 'string':
      if (typeof value !== 'string' || !value.trim()) {
        issues.push({
          severity: 'error',
          code: 'EXT_FIELD_TYPE',
          file,
          message: `Field "ext.${fieldName}" must be a non-empty string.`,
        });
      }
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        issues.push({
          severity: 'error',
          code: 'EXT_FIELD_TYPE',
          file,
          message: `Field "ext.${fieldName}" must be a finite number.`,
        });
      }
      break;
    case 'boolean':
      if (typeof value !== 'boolean') {
        issues.push({
          severity: 'error',
          code: 'EXT_FIELD_TYPE',
          file,
          message: `Field "ext.${fieldName}" must be a boolean.`,
        });
      }
      break;
    case 'enum':
      if (typeof value !== 'string' || !Array.isArray(spec.values) || !spec.values.includes(value)) {
        issues.push({
          severity: 'error',
          code: 'EXT_FIELD_ENUM',
          file,
          message: `Field "ext.${fieldName}" must be one of: ${(spec.values ?? []).join(', ')}.`,
        });
      }
      break;
    case 'string[]':
      if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
        issues.push({
          severity: 'error',
          code: 'EXT_FIELD_TYPE',
          file,
          message: `Field "ext.${fieldName}" must be an array of strings.`,
        });
      }
      break;
  }
}

function detectSubplanCycles(plan: PlanDocument, issues: ValidationIssue[]): void {
  const byId = new Map(plan.subplans.map((sp) => [sp.id, sp]));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (id: string, trail: string[]): void => {
    if (visiting.has(id)) {
      issues.push({
        severity: 'error',
        code: 'SUBPLAN_CYCLE',
        file: plan.relativePath,
        message: `Cyclic subplan dependency detected: ${[...trail, id].join(' -> ')}.`,
      });
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);

    const node = byId.get(id);
    if (node) {
      for (const dep of node.depends_on) {
        if (!byId.has(dep)) {
          issues.push({
            severity: 'error',
            code: 'SUBPLAN_UNKNOWN_DEP',
            file: plan.relativePath,
            message: `Subplan "${id}" depends on unknown sibling subplan "${dep}".`,
          });
        } else {
          dfs(dep, [...trail, id]);
        }
      }
    }

    visiting.delete(id);
    visited.add(id);
  };

  for (const sp of plan.subplans) {
    dfs(sp.id, []);
  }
}

function validateGateDefinition(gate: GateDefinition, issues: ValidationIssue[]): void {
  const file = `gates/${gate.id}.yaml`;
  if (!VALID_GATE_KINDS.has(gate.kind)) {
    issues.push({
      severity: 'error',
      code: 'GATE_INVALID_KIND',
      file,
      message: `Gate "${gate.id}" has unsupported kind "${gate.kind}".`,
    });
  }
  for (const trig of gate.when) {
    if (!VALID_GATE_TRIGGERS.has(trig)) {
      issues.push({
        severity: 'error',
        code: 'GATE_INVALID_TRIGGER',
        file,
        message: `Gate "${gate.id}" has invalid trigger "${trig}".`,
      });
    }
  }
  if ((gate.kind === 'command' || gate.kind === 'custom') && !gate.run?.trim()) {
    issues.push({
      severity: 'error',
      code: 'GATE_MISSING_RUN',
      file,
      message: `Gate "${gate.id}" (${gate.kind}) requires a non-empty "run" command.`,
    });
  }
  if (
    gate.kind === 'diff_budget' &&
    gate.max_files === undefined &&
    gate.max_lines_changed === undefined
  ) {
    issues.push({
      severity: 'error',
      code: 'GATE_EMPTY_BUDGET',
      file,
      message: `Gate "${gate.id}" (diff_budget) must define max_files and/or max_lines_changed.`,
    });
  }
}

/**
 * Validates the entire loaded HarnessWorkspace: manifest, gates, profiles, skills,
 * plan types, custom_fields, required_sections, subplan DAGs, and scope narrowing.
 */
export function validateWorkspace(workspace: HarnessWorkspace): ValidationIssue[] {
  const issues: ValidationIssue[] = [...workspace.issues];
  const { manifest, types, plans, skills, gates, profiles } = workspace;

  // 1. Manifest
  if (manifest.schema_version !== HARNESS_SCHEMA_VERSION) {
    issues.push({
      severity: 'error',
      code: 'MANIFEST_SCHEMA_VERSION',
      file: 'harness.yaml',
      message: `Unsupported schema_version "${String(manifest.schema_version)}". Expected ${HARNESS_SCHEMA_VERSION}.`,
    });
  }
  if (!manifest.project.trim()) {
    issues.push({
      severity: 'error',
      code: 'MANIFEST_MISSING_PROJECT',
      file: 'harness.yaml',
      message: 'Manifest must specify a non-empty "project" name.',
    });
  }
  if (manifest.default_profile && !profiles.has(manifest.default_profile)) {
    issues.push({
      severity: 'error',
      code: 'MANIFEST_UNKNOWN_PROFILE',
      file: 'harness.yaml',
      message: `Default profile "${manifest.default_profile}" was not found in profiles/.`,
    });
  }
  const activePlanFound = Array.from(plans.values()).some(
    (p) => p.relativePath === manifest.active_plan || p.id === manifest.active_plan,
  );
  if (manifest.active_plan && !activePlanFound) {
    issues.push({
      severity: 'error',
      code: 'MANIFEST_UNKNOWN_PLAN',
      file: 'harness.yaml',
      message: `Active plan "${manifest.active_plan}" was not found in plans/.`,
    });
  }

  // 2. Gates
  for (const gate of gates.values()) {
    validateGateDefinition(gate, issues);
  }

  // 3. Profiles
  for (const profile of profiles.values()) {
    const file = `profiles/${profile.id}.yaml`;
    if (!VALID_AGENT_TIERS.has(profile.tier)) {
      issues.push({
        severity: 'error',
        code: 'PROFILE_INVALID_TIER',
        file,
        message: `Profile "${profile.id}" has invalid tier "${profile.tier}".`,
      });
    }
    for (const layer of profile.skill_layers) {
      if (!VALID_SKILL_LAYERS.has(layer)) {
        issues.push({
          severity: 'error',
          code: 'PROFILE_INVALID_LAYER',
          file,
          message: `Profile "${profile.id}" references unknown skill layer "${layer}".`,
        });
      }
    }
    for (const gateId of profile.extra_gates) {
      if (!gates.has(gateId)) {
        issues.push({
          severity: 'error',
          code: 'PROFILE_UNKNOWN_GATE',
          file,
          message: `Profile "${profile.id}" references unknown extra gate "${gateId}".`,
        });
      }
    }
  }

  // 4. Skills
  for (const skill of skills.values()) {
    const file = `skills/${skill.id}.md`;
    for (const gateId of skill.gates) {
      if (!gates.has(gateId)) {
        issues.push({
          severity: 'error',
          code: 'SKILL_UNKNOWN_GATE',
          file,
          message: `Skill "${skill.id}" references unknown gate "${gateId}".`,
        });
      }
    }
    for (const [layerName, heading] of Object.entries(skill.layers)) {
      if (heading && !skill.layerContents[layerName as keyof typeof skill.layerContents]) {
        issues.push({
          severity: 'warning',
          code: 'SKILL_EMPTY_LAYER',
          file,
          message: `Skill "${skill.id}" declares layer "${layerName}" (${heading}), but that heading is missing or empty.`,
        });
      }
    }
  }

  // 5. Plan Types
  for (const planType of types.values()) {
    const file = `types/${planType.kind}.yaml`;
    for (const skillId of planType.default_skills) {
      if (!skills.has(skillId)) {
        issues.push({
          severity: 'error',
          code: 'TYPE_UNKNOWN_SKILL',
          file,
          message: `Plan type "${planType.kind}" references unknown default skill "${skillId}".`,
        });
      }
    }
    for (const gateId of planType.default_gates) {
      if (!gates.has(gateId)) {
        issues.push({
          severity: 'error',
          code: 'TYPE_UNKNOWN_GATE',
          file,
          message: `Plan type "${planType.kind}" references unknown default gate "${gateId}".`,
        });
      }
    }
  }

  // 6. Plans (type conformance, sections, custom fields, gates, skills, subplans, scope narrowing)
  for (const plan of plans.values()) {
    if (!VALID_PLAN_STATUSES.has(plan.status)) {
      issues.push({
        severity: 'error',
        code: 'PLAN_INVALID_STATUS',
        file: plan.relativePath,
        message: `Plan "${plan.id}" has invalid status "${plan.status}".`,
      });
    }

    const planType = types.get(plan.kind);
    if (!planType) {
      issues.push({
        severity: 'error',
        code: 'PLAN_UNKNOWN_KIND',
        file: plan.relativePath,
        message: `Plan "${plan.id}" uses unregistered kind "${plan.kind}". Define it in .harness/types/${plan.kind}.yaml.`,
      });
    } else {
      for (const requiredHeading of planType.required_sections) {
        if (!(requiredHeading in plan.sections) || !plan.sections[requiredHeading].trim()) {
          issues.push({
            severity: 'error',
            code: 'PLAN_MISSING_SECTION',
            file: plan.relativePath,
            message: `Plan "${plan.id}" (${plan.kind}) is missing required section "${requiredHeading}".`,
          });
        }
      }

      for (const [fieldName, spec] of Object.entries(planType.custom_fields)) {
        validateCustomFieldValue(fieldName, plan.ext[fieldName], spec, plan.relativePath, issues);
      }

      for (const sp of plan.subplans) {
        if (planType.allowed_children.length > 0 && !planType.allowed_children.includes(sp.kind)) {
          issues.push({
            severity: 'error',
            code: 'SUBPLAN_DISALLOWED_KIND',
            file: plan.relativePath,
            message: `Plan type "${plan.kind}" does not allow child subplan kind "${sp.kind}" (allowed: ${planType.allowed_children.join(', ')}).`,
          });
        }
        const childPlan = plans.get(sp.id);
        if (!childPlan) {
          issues.push({
            severity: 'error',
            code: 'SUBPLAN_NOT_FOUND',
            file: plan.relativePath,
            message: `Referenced subplan "${sp.id}" (${sp.path}) was not found.`,
          });
        } else if (childPlan.kind !== sp.kind) {
          issues.push({
            severity: 'error',
            code: 'SUBPLAN_KIND_MISMATCH',
            file: plan.relativePath,
            message: `Subplan "${sp.id}" declared as kind "${sp.kind}" in parent, but file declares "${childPlan.kind}".`,
          });
        }
      }
    }

    detectSubplanCycles(plan, issues);

    // Reference integrity for skills, phases, requirements
    for (const skillId of plan.skills) {
      if (!skills.has(skillId)) {
        issues.push({
          severity: 'error',
          code: 'PLAN_UNKNOWN_SKILL',
          file: plan.relativePath,
          message: `Plan "${plan.id}" references unknown skill "${skillId}".`,
        });
      }
    }
    for (const phase of plan.phases) {
      for (const gateId of phase.gates) {
        if (!gates.has(gateId)) {
          issues.push({
            severity: 'error',
            code: 'PHASE_UNKNOWN_GATE',
            file: plan.relativePath,
            message: `Phase "${phase.id}" in plan "${plan.id}" references unknown gate "${gateId}".`,
          });
        }
      }
    }
    for (const req of plan.requirements) {
      for (const gateId of req.verified_by) {
        if (!gates.has(gateId)) {
          issues.push({
            severity: 'error',
            code: 'REQUIREMENT_UNKNOWN_GATE',
            file: plan.relativePath,
            message: `Requirement "${req.id}" references unknown gate "${gateId}".`,
          });
        }
      }
    }

    // Parent inheritance & strict scope narrowing
    if (plan.parent) {
      const parentPlan = plans.get(plan.parent);
      if (!parentPlan) {
        issues.push({
          severity: 'error',
          code: 'PLAN_UNKNOWN_PARENT',
          file: plan.relativePath,
          message: `Subplan "${plan.id}" references unknown parent plan "${plan.parent}".`,
        });
      } else {
        for (const allowPat of plan.scope.allow) {
          if (!isAllowPatternWithinParent(allowPat, parentPlan.scope)) {
            issues.push({
              severity: 'error',
              code: 'SCOPE_WIDENING_FORBIDDEN',
              file: plan.relativePath,
              message: `Subplan "${plan.id}" scope pattern "${allowPat}" widens beyond parent "${parentPlan.id}" scope.`,
            });
          }
        }
      }
    }
  }

  return issues;
}
