# Portable Agent Harness — Schema Specification (`v1`)

This document is the normative reference for `.harness/` repositories (`schema_version: 1`).

---

## 1. Resolution & Inheritance Stack

Artifacts are loaded and composed strictly in this order (later layers refine or override earlier layers):

```text
1. Built-in defaults      (default "feature" plan type)
2. ~/.harness/            (global user profiles, portable skills, reusable gates, custom types)
3. .harness/              (repo-local manifest, types, gates, profiles, skills, plans)
4. types/<kind>.yaml      (required sections, default skills/gates, validated ext custom_fields)
5. parent plan → subplan  (inherits skills & requirements; strictly narrows scope.allow)
6. active profile         (selects skill_layers, max_active_tasks, gate schedule, extra_gates)
```

---

## 2. Manifest — `.harness/harness.yaml`

```yaml
schema_version: 1                 # Required. Must be 1.
project: my-app                   # Required. Non-empty project identifier.
active_plan: plans/001-plan.md    # Relative path under .harness/ OR plan ID.
default_profile: frontier         # Profile ID from profiles/*.yaml (overridable via HARNESS_PROFILE).

adapters:
  mcp:
    enabled: true
  cursor_rules:
    enabled: true
    output_dir: .cursor/rules
  agents_md:
    enabled: true
    output_file: AGENTS.md
  claude_md:
    enabled: false
    output_file: CLAUDE.md
```

---

## 3. Custom Plan Types — `.harness/types/<kind>.yaml`

Defines reusable plan/subplan archetypes (`epic`, `feature`, `bugfix`, `spike`, `migration`, or any custom domain type).

```yaml
kind: migration
description: Schema or storage migration requiring rollback safety
allowed_children: []              # Empty = no child kind restriction; non-empty restricts subplan kinds
default_skills:
  - typescript-strict
default_gates:
  - typecheck
  - path-boundary
  - human-approval
required_sections:                # Exact ATX headings that must exist and be non-empty in the plan body
  - "## Rollback Plan"
custom_fields:                    # Strictly validated against frontmatter `ext:` object
  downtime:
    type: enum                    # string | number | boolean | enum | string[]
    values: [none, maintenance]   # Required when type == enum
    required: true
  reversible:
    type: boolean
    required: true
```

### Validation Guarantees
- Any plan declaring `kind: <k>` must match a registered type (or built-in `feature`).
- Every heading in `required_sections` must exist and contain non-empty content.
- Every field in `custom_fields` is validated against `plan.ext`.

---

## 4. Plans & Subplans — `.harness/plans/*.md`

Plans are pure Markdown documents with YAML frontmatter.

```markdown
---
id: plan-010b                     # Unique plan ID across .harness/plans/
parent: epic-010                  # Optional parent plan ID
kind: migration                   # Registered type in .harness/types/
title: Migrate Workspace Schema
status: approved                  # draft | approved | in_progress | verified | archived
scope:
  allow:
    - src/utils/storageBarricade.ts
    - src/tests/storageBarricade.test.ts
  deny:
    - rust-engine/**
skills:
  - typescript-strict
phases:
  - id: migrate
    title: Schema Migration
    gates: [typecheck, unit-tests, path-boundary]
subplans:                         # Optional child DAG (typically on kind: epic)
  - id: plan-010c
    path: plans/010c-followup.md
    kind: feature
    depends_on: [plan-010b]
requirements:                     # Traceable non-functional / custom requirements
  - id: REQ-DATA-01
    category: compatibility
    statement: "Existing v1 stored documents must load without data loss"
    verified_by: [unit-tests]
    mandatory: true               # Mandatory requirement gates are auto-enforced
ext:                              # Validated against types/<kind>.yaml custom_fields
  downtime: none
  reversible: true
---

# Migrate Workspace Schema

## Rollback Plan
Revert to v1 fallback sanitizer if migration fails.

## Phase: migrate
- [ ] [T1] Add backward-compatible schema migration helper
- [ ] [T2] Add unit tests covering v1 payloads
```

### Plan Invariants
- **DAG Acyclicity**: Cyclic `subplans[].depends_on` edges fail validation (`SUBPLAN_CYCLE`).
- **Dependency Gating**: If a subplan lists `depends_on: [X]` in its parent, `task_complete` blocks until plan `X` has `status: verified`.
- **Strict Scope Narrowing**: A child plan's `scope.allow` globs may only narrow (never widen) its parent's `scope`, and `scope.deny` rules are unioned downward (`SCOPE_WIDENING_FORBIDDEN`).
- **Task IDs**: Tasks under `## Phase: <phase_id>` use `- [ ] [T1] ...` so `task_complete` updates exact 1-indexed source lines deterministically.

---

## 5. Capability-Layered Skills — `.harness/skills/*.md`

A single skill document serves every model tier by slicing its Markdown sections according to the active profile's `skill_layers`.

```markdown
---
id: local-file-safety
version: 1
summary: Safe usage of File System Access API inside iframes and desktop hosts.
applies_to:                       # Glob patterns triggering automatic activation on touched files
  - src/utils/localFileBridge.ts
tags: [filesystem, safety]
gates: [typecheck]                # Gates auto-activated whenever this skill is active
layers:
  invariants: "## Invariants"
  guidance: "## Guidance"
  scaffolding: "## Scaffolding"
---

## Invariants
...

## Guidance
...

## Scaffolding
...
```

---

## 6. Executable Gates — `.harness/gates/*.yaml`

Gates are deterministic verification checks evaluated by `gateRunner.ts`.

### Common Fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique gate ID |
| `kind` | `enum` | `command` \| `path_boundary` \| `diff_budget` \| `human_approval` \| `custom` |
| `description` | `string` | Human-readable purpose |
| `when` | `GateTrigger[]` | Any of `on_edit`, `on_phase_complete`, `on_plan_complete` |
| `blocking` | `boolean` | Default `true`; blocking gates must pass before `task_complete` succeeds |
| `timeout_sec` | `number` | Execution timeout (default `60`) |
| `applies_to` | `string[]` | Optional globs; if modified files exist and none match, gate is skipped |

### Kind-Specific Fields

- **`command`**: `run: string` — passes when exit code is `0`.
- **`path_boundary`**: compares `git status` modified files against `bundle.effectiveScope` (`allow` / `deny`).
- **`diff_budget`**: `max_files?: number`, `max_lines_changed?: number` — fails if working-tree diff exceeds budget.
- **`human_approval`**: passes only when `.harness/state/receipts.json` contains a manual approval receipt (`harness approve <gate_id>`) matching the current working-tree fingerprint.
- **`custom`**: `run: string` — executes any script/binary that prints the **JSON Gate Protocol** to `stdout` and exits `0` on pass:

```json
{
  "pass": false,
  "summary": "Found 1 forbidden UI import inside headless core",
  "violations": [
    {
      "file": "harness/src/resolver.ts",
      "line": 3,
      "message": "Headless harness core must not import from src/components/"
    }
  ]
}
```

---

## 7. Agent Capability Profiles — `.harness/profiles/*.yaml`

```yaml
id: legacy
label: Legacy / Small-Context Coding Agent
tier: legacy                                     # frontier | standard | legacy
skill_layers: [invariants, guidance, scaffolding]
context:
  include_mermaid: true
  include_completed_phases: false
  max_skill_tokens: 4500                         # Deterministic token budget for sliced skills
execution:
  require_approval_before_edit: true
  max_active_tasks: 1                            # null = full active phase; N = cap pending tasks
  enforce_gates_at: [on_edit, on_phase_complete, on_plan_complete]
extra_gates:                                     # Tier-specific guardrails attached automatically
  - diff-budget-small
```

---

## 8. Gate Receipts Ledger — `.harness/state/receipts.json`

Gitignored runtime ledger storing the latest pass/fail receipt per gate keyed to the repository's SHA-256 working-tree fingerprint (`HEAD` + `git status --porcelain` + `git diff --numstat`):

```json
{
  "schema_version": 1,
  "receipts": {
    "typecheck": {
      "gateId": "typecheck",
      "treeFingerprint": "a1b2c3d4e5f67890",
      "pass": true,
      "summary": "Passed (812ms)",
      "timestamp": "2026-12-21T12:00:00.000Z"
    }
  }
}
```

Any subsequent code edit changes `treeFingerprint`, automatically invalidating stale receipts until `harness check` (or `harness approve`) is re-run.
