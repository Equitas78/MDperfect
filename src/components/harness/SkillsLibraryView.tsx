import React, { useMemo, useState } from 'react';
import { Download, ExternalLink, FileText, Search, Sparkles } from 'lucide-react';
import {
  serializeSkillToPortableMarkdown,
  type HarnessWorkspace,
  type SkillDocument,
  type SkillLayer,
} from '../../../harness/src/browser';
import { downloadTextFile } from '../../utils/browserDownload';

interface SkillsLibraryViewProps {
  workspace: HarnessWorkspace;
  rawFiles: Record<string, string>;
  skillReferences: Record<string, Array<{ path: string; content: string }>>;
  selectedProfileId: string;
  onChangeProfile: (profileId: string) => void;
  onOpenFileInEditor: (title: string, filename: string, content: string) => void;
}

type SkillFilter = 'all' | 'skill' | 'rule' | 'scoped';

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function sliceSkillForLayers(skill: SkillDocument, requestedLayers: SkillLayer[]): {
  includedLayers: SkillLayer[];
  content: string;
  tokens: number;
} {
  const includedLayers: SkillLayer[] = [];
  const parts: string[] = [];

  for (const layer of requestedLayers) {
    const text = skill.layerContents[layer]?.trim();
    if (text) {
      includedLayers.push(layer);
      parts.push(text);
    }
  }

  const content = parts.length > 0 ? parts.join('\n\n') : skill.body.trim();
  return {
    includedLayers,
    content,
    tokens: estimateTokens(content),
  };
}

export const SkillsLibraryView: React.FC<SkillsLibraryViewProps> = ({
  workspace,
  rawFiles,
  skillReferences,
  selectedProfileId,
  onChangeProfile,
  onOpenFileInEditor,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SkillFilter>('all');
  const [selectedSkillId, setSelectedSkillId] = useState<string>('');
  const [activeRefPath, setActiveRefPath] = useState<string | null>(null);

  const allSkills = useMemo(
    () => Array.from(workspace.skills.values()).sort((a, b) => a.id.localeCompare(b.id)),
    [workspace.skills],
  );
  const profileList = useMemo(() => Array.from(workspace.profiles.values()), [workspace.profiles]);
  const activeProfile =
    workspace.profiles.get(selectedProfileId) ?? profileList[0] ?? null;

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allSkills.filter((skill) => {
      const isRule = skill.tags.includes('cursor-rule') || /\.mdc$/i.test(skill.filePath);
      if (filter === 'rule' && !isRule) return false;
      if (filter === 'skill' && isRule) return false;
      if (filter === 'scoped' && skill.applies_to.length === 0) return false;

      if (!q) return true;
      return (
        skill.id.toLowerCase().includes(q) ||
        skill.summary.toLowerCase().includes(q) ||
        skill.filePath.toLowerCase().includes(q) ||
        skill.applies_to.some((g) => g.toLowerCase().includes(q)) ||
        skill.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allSkills, query, filter]);

  const activeSkill = useMemo(() => {
    const found = filteredSkills.find((s) => s.id === selectedSkillId);
    return found ?? filteredSkills[0] ?? null;
  }, [filteredSkills, selectedSkillId]);

  const attachedRefs = activeSkill ? (skillReferences[activeSkill.id] ?? []) : [];
  const selectedRef = activeRefPath
    ? attachedRefs.find((r) => r.path === activeRefPath) ?? null
    : null;

  const slicePreview = useMemo(() => {
    if (!activeSkill) return null;
    const layers: SkillLayer[] = activeProfile?.skill_layers ?? [
      'invariants',
      'guidance',
      'scaffolding',
    ];
    return sliceSkillForLayers(activeSkill, layers);
  }, [activeSkill, activeProfile]);

  const handleOpenSkill = (skill: SkillDocument) => {
    const raw =
      rawFiles[skill.filePath] ??
      rawFiles[skill.filePath.replace(/^\.harness\//, '')] ??
      serializeSkillToPortableMarkdown(skill);
    const filename = skill.filePath.split('/').pop() ?? `${skill.id}.md`;
    onOpenFileInEditor(skill.id, filename, raw);
  };

  const handleExportPortableSkill = (skill: SkillDocument) => {
    const content = serializeSkillToPortableMarkdown(skill);
    downloadTextFile(`${skill.id}.md`, content, 'text/markdown;charset=utf-8');
  };

  const ruleCount = useMemo(
    () =>
      allSkills.filter((s) => s.tags.includes('cursor-rule') || /\.mdc$/i.test(s.filePath)).length,
    [allSkills],
  );
  const scopedCount = useMemo(
    () => allSkills.filter((s) => s.applies_to.length > 0).length,
    [allSkills],
  );

  if (allSkills.length === 0) {
    return (
      <div className="max-w-[1360px] mx-auto px-6 py-10 text-sm text-[#63635E] dark:text-[#94A3B8]">
        No skills found in this workspace. Open a <code className="font-mono">.harness/</code> or{' '}
        <code className="font-mono">.cursor/skills</code> folder to inspect portable skills and rules.
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-5" data-testid="skills-library-view">
      {/* Header & Search Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#141413] dark:text-[#F8FAFC]">
            Portable Skills Library
          </h2>
          <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-0.5">
            Browse imported skills and Cursor rules, inspect progressive Frontier vs. Legacy token slicing, or export as portable .harness/skills files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#787872] dark:text-[#7D8590] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search skills"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${allSkills.length} skills, globs, tags…`}
              className="w-64 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div
            role="group"
            aria-label="Filter skills"
            className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EFEFEB] dark:bg-[#141820] border border-[#E5E5E1]/80 dark:border-[#232936] text-xs"
          >
            {(
              [
                ['all', `All (${allSkills.length})`],
                ['skill', `Skills (${allSkills.length - ruleCount})`],
                ['rule', `Rules (${ruleCount})`],
                ['scoped', `Scoped (${scopedCount})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`px-2 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                  filter === id
                    ? 'bg-white dark:bg-[#212A3A] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                    : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-5 items-start">
        {/* Left: Scrollable Skill List */}
        <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden flex flex-col max-h-[640px]">
          <div className="px-3.5 py-2.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] flex items-center justify-between text-[11px] font-semibold text-[#63635E] dark:text-[#94A3B8]">
            <span>Showing {filteredSkills.length} of {allSkills.length}</span>
            <span className="font-mono font-normal">tokens (full)</span>
          </div>

          {filteredSkills.length === 0 ? (
            <div className="p-6 text-xs text-[#63635E] dark:text-[#94A3B8]">
              No skills match “{query}”.
            </div>
          ) : (
            <div className="overflow-y-auto divide-y divide-[#EFEFEB] dark:divide-[#1E2532]">
              {filteredSkills.map((skill) => {
                const isSelected = activeSkill?.id === skill.id;
                const refsCount = skillReferences[skill.id]?.length ?? 0;
                const isRule = skill.tags.includes('cursor-rule') || /\.mdc$/i.test(skill.filePath);
                return (
                  <button
                    key={skill.id}
                    type="button"
                    data-testid={`skill-item-${skill.id}`}
                    onClick={() => {
                      setSelectedSkillId(skill.id);
                      setActiveRefPath(null);
                    }}
                    className={`w-full text-left px-3.5 py-3 transition-colors ${
                      isSelected
                        ? 'bg-[#2563EB]/[0.08] dark:bg-[#60A5FA]/[0.12]'
                        : 'hover:bg-[#F7F7F5] dark:hover:bg-[#181E2A]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-mono font-semibold truncate ${
                          isSelected
                            ? 'text-[#1D4ED8] dark:text-[#93C5FD]'
                            : 'text-[#141413] dark:text-[#F8FAFC]'
                        }`}
                      >
                        {skill.id}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[#787872] dark:text-[#7D8590] shrink-0">
                        ~{estimateTokens(skill.body)}t
                      </span>
                    </div>
                    <p className="text-[11px] text-[#63635E] dark:text-[#94A3B8] mt-1 line-clamp-2 leading-relaxed">
                      {skill.summary}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-mono text-[#787872] dark:text-[#7D8590]">
                      <span>{isRule ? 'rule (.mdc)' : 'skill'}</span>
                      {skill.applies_to.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{skill.applies_to.length} globs</span>
                        </>
                      )}
                      {refsCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{refsCount} refs</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Skill Inspector & Profile Slice Preview */}
        {activeSkill && slicePreview && (
          <div className="space-y-4 min-w-0">
            <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden">
              {/* Top Skill Meta Header */}
              <div className="px-5 py-4 border-b border-[#E5E5E1] dark:border-[#232936] flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#63635E] dark:text-[#94A3B8]">
                    <Sparkles className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                    <span className="truncate">{activeSkill.filePath}</span>
                  </div>
                  <h3 className="text-base font-semibold text-[#141413] dark:text-[#F8FAFC] mt-1">
                    {activeSkill.id}
                  </h3>
                  <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-1 leading-relaxed">
                    {activeSkill.summary}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#63635E] dark:text-[#94A3B8]">
                    <span>
                      applies_to:{' '}
                      {activeSkill.applies_to.length > 0
                        ? activeSkill.applies_to.join(', ')
                        : 'explicit / global'}
                    </span>
                    {activeSkill.tags.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>tags: {activeSkill.tags.join(', ')}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenSkill(activeSkill)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in editor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportPortableSkill(activeSkill)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#141413] dark:bg-[#ECEFF4] text-white dark:text-[#0E1116] hover:opacity-90 transition-opacity"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export .harness skill</span>
                  </button>
                </div>
              </div>

              {/* Profile Slice Bar */}
              <div className="px-5 py-2.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-[#63635E] dark:text-[#94A3B8]">
                    Agent profile slice:
                  </span>
                  <select
                    aria-label="Skill preview profile"
                    value={activeProfile?.id ?? ''}
                    onChange={(e) => onChangeProfile(e.target.value)}
                    className="px-2 py-1 text-xs font-medium rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#F8FAFC]"
                  >
                    {profileList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({p.skill_layers.join(' + ')})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="text-[11px] font-mono tabular-nums text-[#63635E] dark:text-[#94A3B8] flex items-center gap-2">
                  <span>layers: {slicePreview.includedLayers.join(' + ') || 'full body'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#141413] dark:text-[#ECEFF4] font-medium">
                    ~{slicePreview.tokens} tokens
                  </span>
                </div>
              </div>

              {/* Sliced Content Preview */}
              <pre className="p-5 text-[12px] leading-relaxed font-mono text-[#141413] dark:text-[#CBD5E1] overflow-auto max-h-[420px] whitespace-pre-wrap break-words">
                {selectedRef ? selectedRef.content : slicePreview.content}
              </pre>
            </div>

            {/* Attached Reference Files (for nested Cursor SKILL.md folders with references/*.md) */}
            {attachedRefs.length > 0 && (
              <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#141413] dark:text-[#F8FAFC]">
                    Attached Reference Docs ({attachedRefs.length})
                  </span>
                  {selectedRef && (
                    <button
                      type="button"
                      onClick={() => setActiveRefPath(null)}
                      className="text-xs text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                    >
                      Back to skill slice
                    </button>
                  )}
                </div>
                <div className="divide-y divide-[#EFEFEB] dark:divide-[#1E2532] max-h-[200px] overflow-y-auto">
                  {attachedRefs.map((ref) => {
                    const isViewing = selectedRef?.path === ref.path;
                    return (
                      <div
                        key={ref.path}
                        className={`px-4 py-2 flex items-center justify-between gap-3 text-xs ${
                          isViewing ? 'bg-[#2563EB]/[0.07] dark:bg-[#60A5FA]/[0.1]' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveRefPath(isViewing ? null : ref.path)}
                          className="flex items-center gap-2 font-mono text-left text-[#141413] dark:text-[#ECEFF4] hover:text-[#2563EB] dark:hover:text-[#60A5FA] truncate"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
                          <span className="truncate">{ref.path}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenFileInEditor(
                              `${activeSkill.id} / ${ref.path}`,
                              ref.path.split('/').pop() ?? 'reference.md',
                              ref.content,
                            )
                          }
                          className="text-[11px] font-medium text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#F8FAFC] shrink-0"
                        >
                          Open
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
