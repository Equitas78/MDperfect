# Portable Agent Harness (`harness/`)

A **headless, repo-native planner, skill layerer, and executable guardrail engine** designed to make your engineering specs, skills, and verification harnesses portable across any coding agent (**Cursor**, **Claude Code**, **Codex**, **Windsurf**, or local models)—and instantly adaptable between **frontier** and **legacy** model tiers.

> **Zero UI or IDE coupling:** `harness/` has zero imports from React, Vite, or MD Perfect. Any visual cockpit (such as MD Perfect) consumes this core as a read/write client rather than owning harness logic.

---

## Why This Exists

1. **Timeless Plans**: Plans describe *what* to build, Mermaid architecture, scope boundaries, phases, and objective requirements—never cluttered with model-specific babysitting.
2. **One Skill, Multiple Agent Tiers**: Each skill is split into three capability layers (`Invariants`, `Guidance`, `Scaffolding`). Profiles slice only what each agent tier needs:
   - `frontier` → `Invariants` only + phase/plan gates
   - `standard` → `Invariants` + `Guidance` + phase/plan gates
   - `legacy` → `Invariants` + `Guidance` + `Scaffolding` + per-edit gates + `diff-budget-small`
3. **Executable Guardrails, Not Wishful Prose**: Gates run real shell commands, enforce `git diff` file-scope boundaries (`path_boundary`), cap diff size (`diff_budget`), pause for human sign-off (`human_approval`), or execute any custom script speaking the JSON Gate Protocol (`custom`). Tasks cannot be marked complete without fresh passing gate receipts for the current working tree.
4. **Infinitely Extendable Without Patching Core**: Add custom plan/subplan types (`migration`, `bugfix`, `spike`, `security-audit`, etc.) via `.harness/types/*.yaml` with custom validated `ext` fields and required Markdown sections.

---

## Quick Start

### 1. Validate `.harness/`

```bash
npx tsx harness/src/cli.ts validate
```

### 2. Preview Resolved Context by Agent Profile

Compare how the exact same plan adapts between a frontier reasoning model and a smaller/older model:

```bash
# Minimal invariants + full phase tasks
npx tsx harness/src/cli.ts resolve --profile=frontier

# Full scaffolding + 1 active task at a time + diff-budget gate
npx tsx harness/src/cli.ts resolve --profile=legacy

# Machine-readable JSON bundle (with glob-matched skills for touched files)
npx tsx harness/src/cli.ts resolve --profile=standard --files=src/engine/parser/blockParser.ts --json
```

### 3. Run Executable Gates & Complete Tasks

```bash
# Run all applicable blocking gates and write receipts to .harness/state/receipts.json
npx tsx harness/src/cli.ts check --when=on_phase_complete

# Record manual sign-off for a human_approval gate (e.g. migrations)
npx tsx harness/src/cli.ts approve human-approval --by=joe

# Mark task [T3] complete (strictly rejected unless blocking gate receipts match current git tree)
npx tsx harness/src/cli.ts complete T3
```

### 4. Sync Generated IDE Adapters (Optional)

For agents or workflows that rely on static repo files, compile read-only projections from `.harness/`:

```bash
npx tsx harness/src/cli.ts sync --profile=frontier
```

This generates stamped, read-only files according to `manifest.adapters` (e.g. `.cursor/rules/harness-*.mdc`, `AGENTS.md`, or `CLAUDE.md`).

---

## Connecting via MCP (Recommended Live Integration)

Instead of regenerating static rule files, connect Cursor, Claude Code, Windsurf, or Codex directly to the built-in stdio MCP server:

```json
{
  "mcpServers": {
    "portable-harness": {
      "command": "npx",
      "args": ["tsx", "harness/src/cli.ts", "mcp", "--repo", "."]
    }
  }
}
```

### Exposed MCP Tools

| Tool | Purpose |
| :--- | :--- |
| `plan_resolve` | Returns the active phase, pending tasks (capped by profile), scope boundaries, traceable requirements, Mermaid blocks, capability-sliced skills, and active gates. |
| `skills_resolve` | Returns only the skills matching the active plan + `touched_files[]`, sliced to the profile's `skill_layers`. |
| `gate_run` | Runs blocking/advisory gates for `on_edit`, `on_phase_complete`, or `on_plan_complete` and writes signed receipts. |
| `task_complete` | Checks off `- [ ] [T#]` → `- [x] [T#]` in the real plan file **only if** all blocking gates have fresh passing receipts for the current git working tree. |

---

## Global Portability (`~/.harness/` → `.harness/`)

The loader automatically merges your personal global harness directory (`~/.harness/`) beneath the repository's `.harness/` directory:

1. **Built-in default** (`feature` plan type)
2. **`~/.harness/`** — your personal portable agent profiles, universal skills, and standard gates shared across every repository
3. **`.harness/`** — repository-specific overrides, custom plan types, and active plans

Repository entries cleanly override global entries by ID.

---

## Running Harness Unit Tests

```bash
npx tsx --test harness/tests/*.test.ts
```

---

## Module Overview

```text
harness/
├── README.md                  # Usage guide, CLI commands, and MCP setup
├── SCHEMA.md                  # Normative v1 Schema Reference & JSON Gate Protocol
├── src/
│   ├── types.ts               # Core TypeScript contracts (v1)
│   ├── yamlFrontmatter.ts     # YAML 1.2 frontmatter, heading slicer, Mermaid & task parser
│   ├── globMatcher.ts         # Zero-dependency glob matching & scope-narrowing enforcement
│   ├── validator.ts           # Strict schema, custom_fields, required_sections & DAG cycle validator
│   ├── loader.ts              # Layered ~/.harness -> .harness workspace loader
│   ├── resolver.ts            # Deterministic plan + parent + type + skill-layer + profile resolver
│   ├── gateRunner.ts          # Command, path_boundary, diff_budget, human_approval & custom JSON gates
│   ├── taskUpdater.ts         # Receipt-enforced Markdown task completion
│   ├── adapters.ts            # Read-only compilers for Cursor .mdc, AGENTS.md, and CLAUDE.md
│   ├── mcpServer.ts           # Stdio JSON-RPC 2.0 MCP server
│   ├── cli.ts                 # Executable CLI entrypoint
│   └── index.ts               # Public programmatic API
└── tests/                     # Deterministic node:test suite
```

See **[`SCHEMA.md`](./SCHEMA.md)** for the complete normative specification of every file format, inheritance invariant, and custom extension point.
