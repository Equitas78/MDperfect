import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectFolderFormat,
  importCursorFolderToHarness,
  loadWorkspaceAuto,
  resolvePlanBundle,
  serializeSkillToPortableMarkdown,
} from '../src/browser';

test('auto-detects Cursor skills-cursor folder with nested SKILL.md, references, and .mdc rules', () => {
  const files: Record<string, string> = {
    'skills-cursor/create-rule/SKILL.md': [
      '---',
      'name: create-rule',
      'description: Create Cursor MDC rules for repository conventions',
      'globs: ".cursor/rules/*.mdc, src/**/*.ts"',
      '---',
      '# Create Rule',
      '',
      '## Core Rules',
      '- Always keep rule descriptions concise.',
      '',
      '## Detailed Workflow',
      '1. Inspect the repository conventions.',
      '2. Author minimal scoped rules.',
      '',
      '## Examples',
      'Example rule template here.',
    ].join('\n'),
    'skills-cursor/create-rule/references/schema.md': '# Rule Schema Reference\nDetailed schema notes.',
    'skills-cursor/create-rule/references/patterns.md': '# Rule Patterns\nCommon glob patterns.',
    'skills-cursor/react-ui/SKILL.md': [
      '---',
      'name: react-ui',
      'description: Build accessible React components',
      '---',
      '# React UI',
      'Use semantic native controls and clean state management.',
    ].join('\n'),
    'rules/typescript-strict.mdc': [
      '---',
      'description: Enforce strict TypeScript without any',
      'globs: "**/*.ts, **/*.tsx"',
      'alwaysApply: false',
      '---',
      '# Strict TypeScript',
      'Never use raw any types in public APIs.',
    ].join('\n'),
    'README.md': '# Top-level readme',
  };

  assert.equal(detectFolderFormat(files), 'cursor');

  const result = loadWorkspaceAuto(files, 'skills-cursor');
  assert.equal(result.importSummary.format, 'cursor');
  assert.equal(result.importSummary.importedSkillsCount, 2);
  assert.equal(result.importSummary.importedRulesCount, 1);
  assert.equal(result.importSummary.attachedReferencesCount, 2);
  assert.equal(result.workspace.skills.size, 3);
  assert.equal(
    result.workspace.issues.filter((i) => i.severity === 'error').length,
    0,
  );

  const createRule = result.workspace.skills.get('create-rule');
  assert.ok(createRule);
  assert.deepEqual(createRule.applies_to, ['.cursor/rules/*.mdc', 'src/**/*.ts']);
  assert.equal(result.skillReferences['create-rule']?.length, 2);
  assert.ok(createRule.layerContents.invariants?.includes('Always keep rule descriptions concise'));
  assert.ok(createRule.layerContents.scaffolding?.includes('Attached Reference Docs (2)'));

  const frontier = resolvePlanBundle(result.workspace, {
    planId: 'plan-imported',
    profileId: 'frontier',
  });
  const legacy = resolvePlanBundle(result.workspace, {
    planId: 'plan-imported',
    profileId: 'legacy',
  });
  assert.ok(legacy.skills.reduce((s, x) => s + x.estimatedTokens, 0) >= frontier.skills.reduce((s, x) => s + x.estimatedTokens, 0));

  const exportedMd = serializeSkillToPortableMarkdown(createRule);
  assert.ok(exportedMd.includes('id: create-rule'));
  assert.ok(exportedMd.includes('## Invariants'));
  assert.ok(exportedMd.includes('## Scaffolding'));
});

test('handles large 180+ file skills folder without dropping skills or failing validation', () => {
  const files: Record<string, string> = {};
  for (let i = 1; i <= 60; i += 1) {
    files[`skills-cursor/skill-${i}/SKILL.md`] = [
      '---',
      `name: skill-${i}`,
      `description: Portable workflow skill #${i}`,
      '---',
      `# Skill ${i}`,
      '',
      '## Rules',
      `- Must enforce rule ${i}`,
      '',
      '## Guide',
      `Detailed guidance for skill ${i}.`,
    ].join('\n');
    files[`skills-cursor/skill-${i}/references/ref-a.md`] = `Reference A for skill ${i}`;
    files[`skills-cursor/skill-${i}/references/ref-b.md`] = `Reference B for skill ${i}`;
  }

  assert.equal(Object.keys(files).length, 180);
  const result = importCursorFolderToHarness(files, 'skills-cursor');
  assert.equal(result.importSummary.totalScannedFiles, 180);
  assert.equal(result.workspace.skills.size, 60);
  assert.equal(result.importSummary.attachedReferencesCount, 120);
  assert.equal(
    result.workspace.issues.filter((i) => i.severity === 'error').length,
    0,
  );
});

test('handles full parent .cursor folder with unquoted globs: * and .cursor/plans/ without throwing', () => {
  const files: Record<string, string> = {
    'rules/global-rule.mdc': [
      '---',
      'description: Global rule: applies everywhere',
      'globs: *',
      'alwaysApply: true',
      '---',
      '# Global Rule',
      'Always keep code clean.',
    ].join('\n'),
    'rules/ts-rule.mdc': [
      '---',
      'description: TypeScript glob without quotes',
      'globs: **/*.ts, **/*.tsx',
      '---',
      '# TS Rule',
      'Avoid implicit any.',
    ].join('\n'),
    'plans/my-cursor-plan.md': '# Cursor Plan\nSome draft plan inside .cursor/plans.',
    'skills-cursor/agent-skill/SKILL.md': [
      '---',
      'name: agent-skill',
      'description: Nested Cursor skill',
      '---',
      '# Agent Skill',
      'Helpful workflow.',
    ].join('\n'),
    'mcp.json': '{"mcpServers":{}}',
  };

  assert.equal(detectFolderFormat(files), 'cursor');
  const result = loadWorkspaceAuto(files, '.cursor');
  assert.equal(result.importSummary.format, 'cursor');
  assert.equal(result.importSummary.importedRulesCount, 2);
  assert.equal(result.workspace.skills.get('global-rule')?.applies_to[0], '*');
  assert.deepEqual(result.workspace.skills.get('ts-rule')?.applies_to, ['**/*.ts', '**/*.tsx']);
  assert.ok(result.workspace.skills.has('agent-skill'));
  assert.equal(
    result.workspace.issues.filter((i) => i.severity === 'error').length,
    0,
  );
});
