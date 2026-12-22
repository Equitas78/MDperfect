import type {
  GateDefinition,
  HarnessManifest,
  HarnessWorkspace,
  PlanDocument,
  ProfileDefinition,
  ReceiptLedger,
  SkillDocument,
  SkillLayer,
} from './types';
import { HARNESS_SCHEMA_VERSION } from './types';
import { BUILTIN_FEATURE_TYPE, validateWorkspace } from './validator';
import { parseMarkdownDocument } from './yamlFrontmatter';
import { loadHarnessFromFiles, type MemoryHarnessLoadResult } from './memoryLoader';

export interface WorkspaceImportSummary {
  format: 'harness' | 'cursor';
  totalScannedFiles: number;
  importedSkillsCount: number;
  importedRulesCount: number;
  attachedReferencesCount: number;
  ignoredFilesCount: number;
}

export interface AutoHarnessLoadResult extends MemoryHarnessLoadResult {
  importSummary: WorkspaceImportSummary;
  skillReferences: Record<string, Array<{ path: string; content: string }>>;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function asGlobList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((v): v is string => typeof v === 'string')
      .flatMap((v) => v.split(','))
      .map((v) => v.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function slugifyId(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\.(md|mdc|yaml|yml)$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'imported-skill';
}

function uniqueId(base: string, existing: Set<string>): string {
  if (!existing.has(base)) {
    existing.add(base);
    return base;
  }
  let n = 2;
  while (existing.has(`${base}-${n}`)) {
    n += 1;
  }
  const next = `${base}-${n}`;
  existing.add(next);
  return next;
}

function normalizePosix(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

function dirnameOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? '' : relPath.slice(0, idx);
}

function basenameOf(relPath: string): string {
  const idx = relPath.lastIndexOf('/');
  return idx === -1 ? relPath : relPath.slice(idx + 1);
}

function extractFirstSummaryLine(body: string, fallback: string): string {
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('```') && !line.startsWith('---'));
  const first = lines[0];
  if (!first) return fallback;
  return first.length > 180 ? `${first.slice(0, 177)}...` : first;
}

function buildSmartLayers(
  parsed: ReturnType<typeof parseMarkdownDocument>,
  summary: string,
  attachedRefs: Array<{ path: string; content: string }>,
): {
  layers: Partial<Record<SkillLayer, string>>;
  layerContents: Partial<Record<SkillLayer, string>>;
} {
  const layers: Partial<Record<SkillLayer, string>> = {};
  const layerContents: Partial<Record<SkillLayer, string>> = {};

  // 1. Preserve native Portable Harness headings if already structured
  const hasNativeLayers =
    Boolean(parsed.sections['## Invariants']) ||
    Boolean(parsed.sections['## Guidance']) ||
    Boolean(parsed.sections['## Scaffolding']);

  if (hasNativeLayers) {
    if (parsed.sections['## Invariants']) {
      layers.invariants = '## Invariants';
      layerContents.invariants = parsed.sections['## Invariants'];
    }
    if (parsed.sections['## Guidance']) {
      layers.guidance = '## Guidance';
      layerContents.guidance = parsed.sections['## Guidance'];
    }
    if (parsed.sections['## Scaffolding']) {
      layers.scaffolding = '## Scaffolding';
      layerContents.scaffolding = parsed.sections['## Scaffolding'];
    }
    return { layers, layerContents };
  }

  // 2. Otherwise slice standard Cursor / Agent SKILL.md into progressive layers
  const sectionEntries = Object.entries(parsed.sections).filter(([h]) => h.startsWith('## '));
  const bodyTrimmed = parsed.body.trim();

  if (sectionEntries.length >= 2) {
    const [firstHeading, firstBody] = sectionEntries[0];
    layers.invariants = firstHeading;
    layerContents.invariants = `${firstHeading}\n\n${firstBody}`.trim();

    const middleSections = sectionEntries.slice(1, Math.max(2, sectionEntries.length - 1));
    const tailSections =
      sectionEntries.length >= 3 ? sectionEntries.slice(sectionEntries.length - 1) : [];

    if (middleSections.length > 0) {
      layers.guidance = '## Guidance';
      layerContents.guidance = middleSections
        .map(([h, content]) => `${h}\n\n${content}`.trim())
        .join('\n\n');
    }

    const scaffoldParts: string[] = tailSections.map(([h, content]) => `${h}\n\n${content}`.trim());
    if (attachedRefs.length > 0) {
      const refIndex = attachedRefs
        .map((r) => `- \`${r.path}\` (${r.content.split(/\r?\n/).length} lines)`)
        .join('\n');
      scaffoldParts.push(`### Attached Reference Docs (${attachedRefs.length})\n\n${refIndex}`);
    }
    if (scaffoldParts.length > 0) {
      layers.scaffolding = '## Scaffolding';
      layerContents.scaffolding = scaffoldParts.join('\n\n');
    }
  } else {
    // Single-block or flat .mdc rule: concise invariant slice + full guidance + ref scaffolding
    const lines = bodyTrimmed.split(/\r?\n/);
    const concise = lines.slice(0, 18).join('\n').trim() || summary;
    layers.invariants = '## Invariants';
    layerContents.invariants = concise;

    if (lines.length > 18) {
      layers.guidance = '## Guidance';
      layerContents.guidance = lines.slice(18).join('\n').trim();
    }

    if (attachedRefs.length > 0) {
      layers.scaffolding = '## Scaffolding';
      layerContents.scaffolding = attachedRefs
        .map((r) => `### Reference: ${r.path}\n\n${r.content.slice(0, 1200).trim()}`)
        .join('\n\n');
    }
  }

  return { layers, layerContents };
}

function createDefaultProfiles(): Map<string, ProfileDefinition> {
  const list: ProfileDefinition[] = [
    {
      id: 'frontier',
      label: 'Frontier Reasoning Agent',
      tier: 'frontier',
      skill_layers: ['invariants'],
      context: {
        include_mermaid: true,
        include_completed_phases: false,
        max_skill_tokens: 2400,
      },
      execution: {
        require_approval_before_edit: false,
        max_active_tasks: null,
        enforce_gates_at: ['on_phase_complete', 'on_plan_complete'],
      },
      extra_gates: [],
      source: 'repo',
    },
    {
      id: 'standard',
      label: 'Standard Coding Agent',
      tier: 'standard',
      skill_layers: ['invariants', 'guidance'],
      context: {
        include_mermaid: true,
        include_completed_phases: false,
        max_skill_tokens: 4000,
      },
      execution: {
        require_approval_before_edit: false,
        max_active_tasks: 2,
        enforce_gates_at: ['on_phase_complete', 'on_plan_complete'],
      },
      extra_gates: [],
      source: 'repo',
    },
    {
      id: 'legacy',
      label: 'Legacy / Small-Context Coding Agent',
      tier: 'legacy',
      skill_layers: ['invariants', 'guidance', 'scaffolding'],
      context: {
        include_mermaid: false,
        include_completed_phases: false,
        max_skill_tokens: 6000,
      },
      execution: {
        require_approval_before_edit: true,
        max_active_tasks: 1,
        enforce_gates_at: ['on_edit', 'on_phase_complete', 'on_plan_complete'],
      },
      extra_gates: ['diff-budget-small'],
      source: 'repo',
    },
  ];
  return new Map(list.map((p) => [p.id, p]));
}

function createDefaultGates(): Map<string, GateDefinition> {
  const list: GateDefinition[] = [
    {
      id: 'path-boundary',
      kind: 'path_boundary',
      description: 'Enforce active plan scope.allow and scope.deny glob boundaries',
      when: ['on_edit', 'on_phase_complete', 'on_plan_complete'],
      blocking: true,
      timeout_sec: 15,
      applies_to: [],
      source: 'repo',
    },
    {
      id: 'typecheck',
      kind: 'command',
      description: 'Verify TypeScript or project build checks before completing a phase',
      when: ['on_phase_complete', 'on_plan_complete'],
      blocking: true,
      timeout_sec: 120,
      applies_to: [],
      run: 'npm run lint',
      source: 'repo',
    },
    {
      id: 'diff-budget-small',
      kind: 'diff_budget',
      description: 'Cap diff size per edit cycle to prevent uncontrolled refactors on weaker agents',
      when: ['on_edit'],
      blocking: true,
      timeout_sec: 15,
      applies_to: [],
      max_files: 4,
      max_lines_changed: 250,
      source: 'repo',
    },
  ];
  return new Map(list.map((g) => [g.id, g]));
}

/**
 * Determines whether a folder of uploaded/picked files is a native `.harness/` workspace
 * or an IDE skills/rules folder (e.g., `.cursor/`, `skills-cursor/`, `.claude/skills/`).
 */
export function detectFolderFormat(inputFiles: Record<string, string>): 'harness' | 'cursor' {
  const keys = Object.keys(inputFiles).map(normalizePosix);
  const hasManifest = keys.some(
    (k) => k === 'harness.yaml' || k.endsWith('/harness.yaml') || k.includes('.harness/harness.yaml'),
  );
  if (hasManifest) return 'harness';

  // Only treat as native .harness without manifest when canonical YAML config dirs exist;
  // do NOT trigger on `plans/*.md` alone because `.cursor/` also has `.cursor/plans/`.
  const hasCanonicalHarnessYaml = keys.some((k) =>
    /(^|\/)(profiles|gates|types)\/[^/]+\.(yaml|yml)$/i.test(k),
  );
  if (hasCanonicalHarnessYaml) return 'harness';

  return 'cursor';
}

/**
 * Converts a Cursor `.cursor/`, `skills-cursor/`, `.cursor/rules/`, or generic Agent Skills
 * directory into a fully validated, portable HarnessWorkspace so every cockpit view
 * (Skills Library, Plan & DAG, Profile Diff, Validator & Gates, Export) works immediately.
 */
export function importCursorFolderToHarness(
  inputFiles: Record<string, string>,
  folderLabel = 'cursor-skills',
): AutoHarnessLoadResult {
  const normalized: Record<string, string> = {};
  for (const [rawKey, content] of Object.entries(inputFiles)) {
    const clean = normalizePosix(rawKey);
    if (clean) normalized[clean] = content;
  }

  const allPaths = Object.keys(normalized).sort();
  const totalScannedFiles = allPaths.length;

  // 1. Identify all SKILL.md roots so sibling files (references/*.md, examples/*.md, etc.) attach cleanly
  const skillMdPaths = allPaths.filter((p) => /(^|\/)SKILL\.md$/i.test(p));
  const skillRootDirs = skillMdPaths.map((p) => dirnameOf(p)).sort((a, b) => b.length - a.length);

  const refsBySkillDir = new Map<string, Array<{ path: string; content: string }>>();
  const consumedAsRef = new Set<string>();

  for (const relPath of allPaths) {
    if (/(^|\/)SKILL\.md$/i.test(relPath)) continue;
    if (!/\.(md|mdc|txt|yaml|yml|json)$/i.test(relPath)) continue;

    // Find deepest matching SKILL.md directory owning this companion file
    const ownerDir = skillRootDirs.find((dir) => dir.length > 0 && relPath.startsWith(`${dir}/`));
    if (ownerDir) {
      const list = refsBySkillDir.get(ownerDir) ?? [];
      list.push({ path: relPath.slice(ownerDir.length + 1), content: normalized[relPath] });
      refsBySkillDir.set(ownerDir, list);
      consumedAsRef.add(relPath);
    }
  }

  const skills = new Map<string, SkillDocument>();
  const skillReferences: Record<string, Array<{ path: string; content: string }>> = {};
  const rawFiles: Record<string, string> = {};
  const usedIds = new Set<string>();

  let importedSkillsCount = 0;
  let importedRulesCount = 0;
  let attachedReferencesCount = consumedAsRef.size;
  let ignoredFilesCount = 0;

  // 2. Import all SKILL.md files
  for (const relPath of skillMdPaths) {
    const rawText = normalized[relPath];
    const parsed = parseMarkdownDocument(rawText, { lenient: true });
    const fm = parsed.frontmatter;
    const dir = dirnameOf(relPath);
    const folderName = basenameOf(dir) || 'skill';
    const baseId = slugifyId(asString(fm.id) || asString(fm.name) || folderName);
    const id = uniqueId(baseId, usedIds);
    const summary =
      asString(fm.summary) ||
      asString(fm.description) ||
      extractFirstSummaryLine(parsed.body, `Imported skill from ${relPath}`);

    const appliesTo = [...asGlobList(fm.applies_to), ...asGlobList(fm.globs)];
    const attachedRefs = refsBySkillDir.get(dir) ?? [];
    const { layers, layerContents } = buildSmartLayers(parsed, summary, attachedRefs);

    const tags = new Set<string>(['cursor-skill']);
    if (Array.isArray(fm.tags)) {
      for (const t of fm.tags) {
        if (typeof t === 'string' && t.trim()) tags.add(t.trim());
      }
    }
    if (fm.alwaysApply === true) tags.add('always-apply');
    if (attachedRefs.length > 0) tags.add(`${attachedRefs.length}-refs`);

    skills.set(id, {
      id,
      version: typeof fm.version === 'number' ? fm.version : 1,
      summary,
      filePath: relPath,
      applies_to: Array.from(new Set(appliesTo)),
      tags: Array.from(tags),
      gates: [],
      layers,
      layerContents,
      body: parsed.body,
      source: 'repo',
    });

    skillReferences[id] = attachedRefs;
    rawFiles[relPath] = rawText;
    importedSkillsCount += 1;
  }

  // 3. Import all .mdc rule files and standalone .md files not already consumed as references
  for (const relPath of allPaths) {
    if (/(^|\/)SKILL\.md$/i.test(relPath)) continue;
    if (consumedAsRef.has(relPath)) continue;

    const isMdc = /\.mdc$/i.test(relPath);
    const isMd = /\.md$/i.test(relPath);
    if (!isMdc && !isMd) {
      ignoredFilesCount += 1;
      continue;
    }

    // Skip top-level README.md noise only if we already found real skills/rules
    if (
      isMd &&
      /^readme\.md$/i.test(basenameOf(relPath)) &&
      (skillMdPaths.length > 0 || allPaths.some((p) => /\.mdc$/i.test(p)))
    ) {
      ignoredFilesCount += 1;
      continue;
    }

    const rawText = normalized[relPath];
    const parsed = parseMarkdownDocument(rawText, { lenient: true });
    const fm = parsed.frontmatter;
    const baseName = basenameOf(relPath);
    const baseId = slugifyId(asString(fm.id) || asString(fm.name) || baseName);
    const id = uniqueId(baseId, usedIds);
    const summary =
      asString(fm.summary) ||
      asString(fm.description) ||
      extractFirstSummaryLine(parsed.body, `Imported ${isMdc ? 'Cursor rule' : 'Markdown skill'} from ${relPath}`);

    const appliesTo = [...asGlobList(fm.applies_to), ...asGlobList(fm.globs)];
    const { layers, layerContents } = buildSmartLayers(parsed, summary, []);

    const tags = new Set<string>([isMdc ? 'cursor-rule' : 'markdown-skill']);
    if (fm.alwaysApply === true) tags.add('always-apply');
    if (Array.isArray(fm.tags)) {
      for (const t of fm.tags) {
        if (typeof t === 'string' && t.trim()) tags.add(t.trim());
      }
    }

    skills.set(id, {
      id,
      version: typeof fm.version === 'number' ? fm.version : 1,
      summary,
      filePath: relPath,
      applies_to: Array.from(new Set(appliesTo)),
      tags: Array.from(tags),
      gates: [],
      layers,
      layerContents,
      body: parsed.body,
      source: 'repo',
    });

    skillReferences[id] = [];
    rawFiles[relPath] = rawText;
    if (isMdc) {
      importedRulesCount += 1;
    } else {
      importedSkillsCount += 1;
    }
  }

  // 4. Bootstrap portable profiles, gates, and an inspection plan referencing top skills
  const profiles = createDefaultProfiles();
  const gates = createDefaultGates();
  const types = new Map([[BUILTIN_FEATURE_TYPE.kind, BUILTIN_FEATURE_TYPE]]);

  const allSkillIds = Array.from(skills.keys());
  const attachedPlanSkills = allSkillIds.slice(0, 8);
  const planRelativePath = 'plans/imported-cursor-workspace.md';
  const planBody = [
    `# Imported Workspace: ${folderLabel}`,
    '',
    `Automatically imported **${skills.size} portable skills** (${importedSkillsCount} skills, ${importedRulesCount} Cursor rules, ${attachedReferencesCount} attached reference docs) from \`${folderLabel}\`.`,
    '',
    '## Context',
    `This starter harness plan binds the first ${attachedPlanSkills.length} imported skills so you can immediately compare **Frontier vs. Legacy** token budgets in **Profile Diff** and preview compiled rules in **Export**, while all **${skills.size} skills** remain searchable in the **Skills** tab.`,
    '',
    '## Tasks',
    '- [x] [T1] Import Cursor skills and rules into portable Harness schema v1',
    '- [ ] [T2] Review skill invariants vs. guidance layers for Frontier and Legacy profiles',
    '- [ ] [T3] Export portable `.harness/skills/*.md` or compiled Cursor `.mdc` rules',
  ].join('\n');

  const parsedPlan = parseMarkdownDocument(planBody);
  const starterPlan: PlanDocument = {
    id: 'plan-imported',
    kind: 'feature',
    title: `Imported Skills Workspace (${folderLabel})`,
    status: 'in_progress',
    filePath: `.harness/${planRelativePath}`,
    relativePath: planRelativePath,
    scope: {
      allow: ['**/*'],
      deny: ['node_modules/**', '.git/**'],
    },
    skills: attachedPlanSkills,
    phases: [
      {
        id: 'migrate',
        title: 'Inspect & Adapt Imported Skills',
        gates: ['path-boundary', 'typecheck'],
      },
    ],
    subplans: [],
    requirements: [
      {
        id: 'REQ-IMPORT-01',
        category: 'portability',
        statement: `Imported ${skills.size} skills from ${folderLabel} with progressive Frontier/Standard/Legacy slicing`,
        verified_by: ['path-boundary'],
        mandatory: true,
      },
    ],
    ext: {},
    body: parsedPlan.body,
    sections: parsedPlan.sections,
    mermaidBlocks: parsedPlan.mermaidBlocks,
    tasks: parsedPlan.tasks,
  };

  rawFiles[planRelativePath] = planBody;

  const manifest: HarnessManifest = {
    schema_version: HARNESS_SCHEMA_VERSION,
    project: slugifyId(folderLabel),
    active_plan: planRelativePath,
    default_profile: 'frontier',
    adapters: {
      cursor_rules: { enabled: true, output_dir: '.cursor/rules' },
      agents_md: { enabled: true, output_file: 'AGENTS.md' },
      claude_md: { enabled: false, output_file: 'CLAUDE.md' },
    },
  };

  const workspace: HarnessWorkspace = {
    repoRoot: folderLabel,
    harnessDir: folderLabel,
    manifest,
    types,
    plans: new Map([[starterPlan.id, starterPlan]]),
    skills,
    gates,
    profiles,
    issues: [],
  };

  workspace.issues = validateWorkspace(workspace);
  const receipts: ReceiptLedger = { schema_version: HARNESS_SCHEMA_VERSION, receipts: {} };

  return {
    workspace,
    receipts,
    rawFiles,
    skillReferences,
    importSummary: {
      format: 'cursor',
      totalScannedFiles,
      importedSkillsCount,
      importedRulesCount,
      attachedReferencesCount,
      ignoredFilesCount,
    },
  };
}

/**
 * Auto-detects whether the provided in-memory file map is a native `.harness/` workspace
 * or a Cursor / Agent Skills directory and loads it cleanly.
 */
export function loadWorkspaceAuto(
  inputFiles: Record<string, string>,
  label = 'workspace',
): AutoHarnessLoadResult {
  const format = detectFolderFormat(inputFiles);
  if (format === 'harness') {
    const loaded = loadHarnessFromFiles(inputFiles, label);
    return {
      ...loaded,
      skillReferences: {},
      importSummary: {
        format: 'harness',
        totalScannedFiles: Object.keys(inputFiles).length,
        importedSkillsCount: loaded.workspace.skills.size,
        importedRulesCount: 0,
        attachedReferencesCount: 0,
        ignoredFilesCount: 0,
      },
    };
  }
  return importCursorFolderToHarness(inputFiles, label);
}

/**
 * Serializes any SkillDocument (including imported Cursor skills) into a clean,
 * ready-to-save Portable Agent Harness `.harness/skills/<id>.md` file.
 */
export function serializeSkillToPortableMarkdown(skill: SkillDocument): string {
  const lines: string[] = [
    '---',
    `id: ${skill.id}`,
    `version: ${skill.version}`,
    `summary: ${JSON.stringify(skill.summary)}`,
  ];

  if (skill.applies_to.length > 0) {
    lines.push('applies_to:');
    for (const glob of skill.applies_to) {
      lines.push(`  - ${JSON.stringify(glob)}`);
    }
  }

  if (skill.tags.length > 0) {
    lines.push(`tags: [${skill.tags.map((t) => JSON.stringify(t)).join(', ')}]`);
  }

  lines.push('layers:');
  lines.push('  invariants: "## Invariants"');
  lines.push('  guidance: "## Guidance"');
  lines.push('  scaffolding: "## Scaffolding"');
  lines.push('---', '');

  lines.push(`# ${skill.id}`, '');
  lines.push('## Invariants', '');
  lines.push(skill.layerContents.invariants?.trim() || skill.summary, '');

  if (skill.layerContents.guidance?.trim()) {
    lines.push('## Guidance', '');
    lines.push(skill.layerContents.guidance.trim(), '');
  }

  if (skill.layerContents.scaffolding?.trim()) {
    lines.push('## Scaffolding', '');
    lines.push(skill.layerContents.scaffolding.trim(), '');
  }

  return lines.join('\n').trimEnd() + '\n';
}
