import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import {
  compileEnabledAdapters,
  resolvePlanBundle,
  type HarnessWorkspace,
} from '../../../harness/src/browser';
import { downloadTextFile } from '../../utils/browserDownload';

interface AdapterExportViewProps {
  workspace: HarnessWorkspace;
  selectedPlanId: string;
  selectedProfileId: string;
  onChangeProfile: (profileId: string) => void;
}

export const AdapterExportView: React.FC<AdapterExportViewProps> = ({
  workspace,
  selectedPlanId,
  selectedProfileId,
  onChangeProfile,
}) => {
  const [includeAllTargets, setIncludeAllTargets] = useState(false);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const profileList = useMemo(() => Array.from(workspace.profiles.values()), [workspace.profiles]);

  const generatedFiles = useMemo(() => {
    if (!selectedPlanId || !selectedProfileId) return [];
    try {
      const bundle = resolvePlanBundle(workspace, {
        planId: selectedPlanId,
        profileId: selectedProfileId,
      });
      return compileEnabledAdapters(workspace, bundle, {
        includeDisabledPreview: includeAllTargets,
      });
    } catch {
      return [];
    }
  }, [workspace, selectedPlanId, selectedProfileId, includeAllTargets]);

  const activeFile = generatedFiles[selectedFileIndex] ?? generatedFiles[0] ?? null;

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.relativePath);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = () => {
    if (!activeFile) return;
    const filename = activeFile.relativePath.split('/').pop() ?? 'harness-export.md';
    downloadTextFile(filename, activeFile.content, 'text/markdown;charset=utf-8');
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-5" data-testid="adapter-export-view">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#141413] dark:text-[#F8FAFC]">
            IDE & Coding Agent Adapter Export
          </h2>
          <p className="text-xs text-[#63635E] dark:text-[#94A3B8] mt-0.5">
            Preview and export read-only Cursor rules, AGENTS.md, and CLAUDE.md projections compiled from your portable .harness/ source.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Export target profile"
            value={selectedProfileId}
            onChange={(e) => onChangeProfile(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4]"
          >
            {profileList.map((p) => (
              <option key={p.id} value={p.id}>
                Profile: {p.label}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-[#63635E] dark:text-[#94A3B8] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeAllTargets}
              onChange={(e) => {
                setIncludeAllTargets(e.target.checked);
                setSelectedFileIndex(0);
              }}
              className="rounded border-[#DCDCD7] dark:border-[#2A3346] accent-[#2563EB]"
            />
            <span>Include CLAUDE.md preview</span>
          </label>
        </div>
      </div>

      {generatedFiles.length === 0 ? (
        <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] p-6 text-xs text-[#63635E] dark:text-[#94A3B8]">
          No adapters enabled in <code className="font-mono">harness.yaml</code>. Toggle “Include CLAUDE.md preview” above to preview all targets.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 items-start">
          {/* File list */}
          <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] text-[11px] font-semibold text-[#63635E] dark:text-[#94A3B8]">
              Compiled Files ({generatedFiles.length})
            </div>
            <div className="divide-y divide-[#EFEFEB] dark:divide-[#1E2532]">
              {generatedFiles.map((file, idx) => {
                const isSelected = activeFile?.relativePath === file.relativePath;
                return (
                  <button
                    key={file.relativePath}
                    type="button"
                    onClick={() => setSelectedFileIndex(idx)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-center gap-2 text-xs font-mono transition-colors ${
                      isSelected
                        ? 'bg-[#2563EB]/10 text-[#1D4ED8] dark:text-[#93C5FD] font-medium'
                        : 'text-[#3F3F3C] dark:text-[#CBD5E1] hover:bg-[#F7F7F5] dark:hover:bg-[#181E2A]'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{file.relativePath}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Code preview */}
          {activeFile && (
            <div className="rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#171C26] flex items-center justify-between gap-3">
                <span className="text-xs font-mono font-medium text-[#141413] dark:text-[#F8FAFC] truncate">
                  {activeFile.relativePath}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] transition-colors"
                  >
                    {copiedPath === activeFile.relativePath ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedPath === activeFile.relativePath ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-[#141413] dark:bg-[#ECEFF4] text-white dark:text-[#0E1116] hover:opacity-90 transition-opacity"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
              <pre className="p-4 text-[12px] leading-relaxed font-mono text-[#141413] dark:text-[#CBD5E1] overflow-auto max-h-[540px] whitespace-pre-wrap break-words">
                {activeFile.content}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
