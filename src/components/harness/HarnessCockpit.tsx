import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FolderOpen, Loader2, RotateCcw } from 'lucide-react';
import { loadWorkspaceAuto, type PlanDocument } from '../../../harness/src/browser';
import type { MermaidPalette, ThemeMode } from '../../engine/types';
import {
  desktopPickAndAddFolder,
  desktopScanFolderContents,
  isDesktopApp,
} from '../../utils/desktopBridge';
import {
  loadBuiltInRepoHarness,
  loadHarnessFromFileList,
  pickLocalHarnessDirectory,
  supportsNativeDirectoryPicker,
  type LoadedHarnessSource,
} from '../../utils/harnessBrowserBridge';
import { AdapterExportView } from './AdapterExportView';
import { PlanDagView } from './PlanDagView';
import { ProfileDiffView } from './ProfileDiffView';
import { SkillsLibraryView } from './SkillsLibraryView';
import { ValidatorAndGatesView } from './ValidatorAndGatesView';

type CockpitTab = 'dag' | 'skills' | 'diff' | 'gates' | 'export';

interface HarnessCockpitProps {
  theme: ThemeMode;
  mermaidPalette: MermaidPalette;
  externalSource?: LoadedHarnessSource | null;
  onOpenPlanInEditor: (title: string, filename: string, content: string) => void;
}

export const HarnessCockpit: React.FC<HarnessCockpitProps> = ({
  theme,
  mermaidPalette,
  externalSource,
  onOpenPlanInEditor,
}) => {
  const [source, setSource] = useState<LoadedHarnessSource>(
    () => externalSource ?? loadBuiltInRepoHarness(),
  );
  const [activeTab, setActiveTab] = useState<CockpitTab>(() =>
    externalSource?.loaded.importSummary.format === 'cursor' ? 'skills' : 'dag',
  );
  const [isLoadingFolder, setIsLoadingFolder] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [showImportNotice, setShowImportNotice] = useState(
    () => externalSource?.loaded.importSummary.format === 'cursor',
  );
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!externalSource) return;
    setSource(externalSource);
    if (externalSource.loaded.importSummary.format === 'cursor') {
      setActiveTab('skills');
      setShowImportNotice(true);
    } else {
      setShowImportNotice(false);
    }
  }, [externalSource]);

  const { workspace, receipts, rawFiles, importSummary, skillReferences } = source.loaded;
  const planList = useMemo(() => Array.from(workspace.plans.values()), [workspace.plans]);
  const profileList = useMemo(() => Array.from(workspace.profiles.values()), [workspace.profiles]);

  const defaultPlanId = useMemo(() => {
    const byManifest = planList.find(
      (p) => p.relativePath === workspace.manifest.active_plan || p.id === workspace.manifest.active_plan,
    );
    return byManifest?.id ?? planList[0]?.id ?? '';
  }, [planList, workspace.manifest.active_plan]);

  const [selectedPlanId, setSelectedPlanId] = useState<string>(defaultPlanId);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    workspace.manifest.default_profile || profileList[0]?.id || '',
  );

  const effectivePlanId = workspace.plans.has(selectedPlanId) ? selectedPlanId : defaultPlanId;
  const effectiveProfileId = workspace.profiles.has(selectedProfileId)
    ? selectedProfileId
    : workspace.manifest.default_profile || profileList[0]?.id || '';

  const errorCount = workspace.issues.filter((i) => i.severity === 'error').length;

  const applyLoadedSource = (loadedSource: LoadedHarnessSource) => {
    setSource(loadedSource);
    const summary = loadedSource.loaded.importSummary;
    if (summary.format === 'cursor') {
      setActiveTab('skills');
      setShowImportNotice(true);
    } else {
      setShowImportNotice(false);
    }
  };

  const handleOpenFolder = () => {
    setFolderError(null);

    // Native MD-Perfect.exe Windows folder picker with zero browser sandbox restrictions
    if (isDesktopApp()) {
      setIsLoadingFolder(true);
      void desktopPickAndAddFolder()
        .then(async (picked) => {
          if (!picked) return;
          const fileMap = await desktopScanFolderContents(picked.path);
          if (Object.keys(fileMap).length === 0) {
            setFolderError(
              `No .md, .mdc, .yaml, or .json files found in "${picked.name}".`,
            );
            return;
          }
          const loaded = loadWorkspaceAuto(fileMap, picked.name);
          applyLoadedSource({
            sourceKind: 'local',
            sourceLabel: picked.name,
            loaded,
          });
        })
        .catch((err) => {
          setFolderError(err instanceof Error ? err.message : 'Unable to scan selected folder.');
        })
        .finally(() => {
          setIsLoadingFolder(false);
        });
      return;
    }

    // Synchronous fallback for iframes and browsers without File System Access API
    // so the browser preserves user-gesture activation on the hidden directory input.
    if (!supportsNativeDirectoryPicker()) {
      folderInputRef.current?.click();
      return;
    }

    setIsLoadingFolder(true);
    void pickLocalHarnessDirectory()
      .then((result) => {
        if (result.status === 'ok') {
          applyLoadedSource(result.source);
        } else if (result.status === 'unsupported') {
          folderInputRef.current?.click();
        } else if (result.status === 'error') {
          setFolderError(result.message);
        }
      })
      .finally(() => {
        setIsLoadingFolder(false);
      });
  };

  const handleFallbackFolderInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    // Snapshot into a plain array BEFORE resetting e.target.value, because Chromium's
    // e.target.files is a live FileList that empties immediately when value is cleared.
    const fileArray = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileArray.length === 0) return;

    setFolderError(null);
    setIsLoadingFolder(true);
    try {
      const loaded = await loadHarnessFromFileList(fileArray);
      if (!loaded) {
        setFolderError(
          'No supported .md, .mdc, .yaml, or .json files were found in the selected folder.',
        );
        return;
      }
      if (loaded.loaded.workspace.skills.size === 0 && loaded.loaded.workspace.plans.size === 0) {
        setFolderError(
          `Scanned ${loaded.loaded.importSummary.totalScannedFiles} files in "${loaded.sourceLabel}", but found no Harness plans or Cursor skills/rules.`,
        );
        return;
      }
      applyLoadedSource(loaded);
    } catch (err) {
      setFolderError(err instanceof Error ? err.message : 'Unable to read selected folder.');
    } finally {
      setIsLoadingFolder(false);
    }
  };

  const handleResetToRepo = () => {
    setFolderError(null);
    setShowImportNotice(false);
    setSource(loadBuiltInRepoHarness());
    setActiveTab('dag');
  };

  const handleOpenPlanDoc = (plan: PlanDocument) => {
    const rawContent = rawFiles[plan.relativePath] ?? plan.body;
    const filename = plan.relativePath.split('/').pop() ?? `${plan.id}.md`;
    onOpenPlanInEditor(plan.title, filename, rawContent);
  };

  return (
    <section
      aria-label="Portable Agent Harness cockpit"
      data-testid="harness-cockpit"
      className="flex-1 h-full min-w-0 flex flex-col overflow-hidden bg-[#FAFAF9] dark:bg-[#0E1116]"
    >
      {/* Hidden webkitdirectory fallback input */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        data-testid="harness-folder-input"
        onChange={(e) => void handleFallbackFolderInput(e)}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Harness Control Bar */}
      <div className="no-print h-[44px] shrink-0 px-4 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#FAFAF9] dark:bg-[#0E1116] flex items-center justify-between gap-4 overflow-x-auto">
        <div className="flex items-center gap-3 shrink-0">
          {/* Sub-view segmented control */}
          <div
            role="tablist"
            aria-label="Harness cockpit sections"
            className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EFEFEB] dark:bg-[#141820] border border-[#E5E5E1]/80 dark:border-[#232936]"
          >
            {(
              [
                ['dag', 'Plan & DAG'],
                ['skills', `Skills (${workspace.skills.size})`],
                ['diff', 'Profile Diff'],
                ['gates', 'Validator & Gates'],
                ['export', 'Export'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={activeTab === tabId}
                onClick={() => setActiveTab(tabId)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tabId
                    ? 'bg-white dark:bg-[#212A3A] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                    : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Active plan selector */}
          {planList.length > 0 && (
            <select
              aria-label="Active harness plan"
              value={effectivePlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="px-2.5 py-1 text-xs font-mono rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4] max-w-[220px]"
            >
              {planList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} ({p.kind})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Right: Unboxed metadata summary + Open local folder (.harness or .cursor/skills) */}
        <div className="flex items-center gap-3 shrink-0 text-xs">
          <div className="hidden xl:flex items-center gap-2 font-mono tabular-nums text-[#63635E] dark:text-[#94A3B8]">
            <span>{source.sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                errorCount === 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }
            >
              {errorCount} errors
            </span>
            <span aria-hidden="true">·</span>
            <span>{workspace.skills.size} skills</span>
            <span aria-hidden="true">·</span>
            <span>{workspace.plans.size} plans</span>
          </div>

          {source.sourceKind === 'local' && (
            <button
              type="button"
              onClick={handleResetToRepo}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#F8FAFC] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Repo .harness</span>
            </button>
          )}

          <button
            type="button"
            disabled={isLoadingFolder}
            onClick={handleOpenFolder}
            title="Open a .harness/, .cursor/, or skills-cursor folder"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#141413] dark:text-[#ECEFF4] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {isLoadingFolder ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5" />
            )}
            <span>{isLoadingFolder ? 'Scanning folder…' : 'Open folder'}</span>
          </button>
        </div>
      </div>

      {/* Auto-Import Confirmation Banner for Cursor / Agent Skills folders */}
      {showImportNotice && importSummary.format === 'cursor' && (
        <div
          data-testid="cursor-import-banner"
          className="px-6 py-2.5 bg-emerald-50/80 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              Imported <strong>{workspace.skills.size} portable skills</strong>
              {importSummary.importedRulesCount > 0
                ? ` (${importSummary.importedRulesCount} Cursor .mdc rules)`
                : ''}
              {importSummary.attachedReferencesCount > 0
                ? ` and ${importSummary.attachedReferencesCount} attached reference docs`
                : ''}{' '}
              from <code className="font-mono">{source.sourceLabel}</code> (
              {importSummary.totalScannedFiles} files scanned).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowImportNotice(false)}
            className="text-emerald-700 dark:text-emerald-300 underline font-medium shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {folderError && (
        <div className="px-6 py-2.5 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
          <span>{folderError}</span>
          <button
            type="button"
            onClick={() => setFolderError(null)}
            className="underline font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Scrollable Cockpit Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {activeTab === 'dag' && (
          <PlanDagView
            workspace={workspace}
            selectedPlanId={effectivePlanId}
            selectedProfileId={effectiveProfileId}
            theme={theme}
            mermaidPalette={mermaidPalette}
            onSelectPlan={setSelectedPlanId}
            onOpenPlanInEditor={handleOpenPlanDoc}
          />
        )}

        {activeTab === 'skills' && (
          <SkillsLibraryView
            workspace={workspace}
            rawFiles={rawFiles}
            skillReferences={skillReferences}
            selectedProfileId={effectiveProfileId}
            onChangeProfile={setSelectedProfileId}
            onOpenFileInEditor={onOpenPlanInEditor}
          />
        )}

        {activeTab === 'diff' && (
          <ProfileDiffView workspace={workspace} selectedPlanId={effectivePlanId} />
        )}

        {activeTab === 'gates' && (
          <ValidatorAndGatesView
            workspace={workspace}
            receipts={receipts}
            selectedPlanId={effectivePlanId}
            selectedProfileId={effectiveProfileId}
            onChangeProfile={setSelectedProfileId}
          />
        )}

        {activeTab === 'export' && (
          <AdapterExportView
            workspace={workspace}
            selectedPlanId={effectivePlanId}
            selectedProfileId={effectiveProfileId}
            onChangeProfile={setSelectedProfileId}
          />
        )}
      </div>
    </section>
  );
};
