import React, { useEffect, useMemo } from 'react';
import { GitCompareArrows, RotateCcw, X } from 'lucide-react';
import { computeLineDiff } from '../../utils/lineDiff';

export interface ExternalDocumentSnapshot {
  before: string;
  after: string;
  updatedAt: number;
}

interface ExternalUpdateBannerProps {
  snapshot: ExternalDocumentSnapshot;
  onViewDiff: () => void;
  onDismiss: () => void;
}

export const ExternalUpdateBanner: React.FC<ExternalUpdateBannerProps> = ({
  snapshot,
  onViewDiff,
  onDismiss,
}) => {
  const summary = useMemo(
    () => computeLineDiff(snapshot.before, snapshot.after, 1),
    [snapshot.before, snapshot.after],
  );

  if (!summary.changed) return null;

  return (
    <div
      role="status"
      data-testid="external-update-banner"
      className="no-print h-[36px] shrink-0 flex items-center justify-between gap-3 px-4 border-b border-blue-200/90 dark:border-blue-500/25 bg-blue-50/75 dark:bg-blue-950/35 text-xs"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <GitCompareArrows className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
        <span className="font-medium text-[#1E3A8A] dark:text-[#BFDBFE] truncate">
          Updated on disk
        </span>
        <span className="font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
          +{summary.addedCount}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-rose-700 dark:text-rose-400 shrink-0">
          -{summary.removedCount}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onViewDiff}
          className="px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
        >
          View diff
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss external update notice"
          title="Dismiss"
          className="p-1 rounded-md text-[#1E3A8A]/70 dark:text-[#93C5FD]/80 hover:bg-blue-200/50 dark:hover:bg-blue-900/40 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

interface ExternalDiffModalProps {
  filename: string;
  snapshot: ExternalDocumentSnapshot;
  onRestorePrevious: () => void;
  onClose: () => void;
}

export const ExternalDiffModal: React.FC<ExternalDiffModalProps> = ({
  filename,
  snapshot,
  onRestorePrevious,
  onClose,
}) => {
  const diff = useMemo(
    () => computeLineDiff(snapshot.before, snapshot.after, 3),
    [snapshot.before, snapshot.after],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`External changes in ${filename}`}
      data-testid="external-diff-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[82vh] flex flex-col rounded-xl border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#111620] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#141820] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <GitCompareArrows className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
            <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F8FAFC] truncate">
              Changes from disk · <span className="font-mono font-normal">{filename}</span>
            </h2>
            <span className="font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
              +{diff.addedCount}
            </span>
            <span className="font-mono text-xs tabular-nums text-rose-700 dark:text-rose-400 shrink-0">
              -{diff.removedCount}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRestorePrevious}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#181F2C] text-[#3F3F3C] dark:text-[#CBD5E1] hover:bg-[#F4F4F2] dark:hover:bg-[#1F293B] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore previous</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close diff viewer"
              className="p-1.5 rounded-lg text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2635] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Diff Body */}
        <div className="flex-1 overflow-auto font-mono text-xs leading-relaxed">
          {diff.hunks.length === 0 ? (
            <div className="p-8 text-center text-[#63635E] dark:text-[#94A3B8] font-sans text-sm">
              No textual differences remain.
            </div>
          ) : (
            diff.hunks.map((hunk) => (
              <div key={hunk.id} className="border-b border-[#E5E5E1] dark:border-[#1E2635] last:border-b-0">
                <div className="px-4 py-1.5 bg-[#F4F4F2] dark:bg-[#161C27] text-[11px] text-[#63635E] dark:text-[#94A3B8] select-none">
                  @@ Line {hunk.oldStart} → {hunk.newStart} @@
                </div>
                <div>
                  {hunk.lines.map((line, idx) => {
                    const rowClass =
                      line.kind === 'added'
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-200'
                        : line.kind === 'removed'
                          ? 'bg-rose-50/90 dark:bg-rose-950/35 text-rose-950 dark:text-rose-200'
                          : 'text-[#3F3F3C] dark:text-[#CBD5E1]';
                    const marker =
                      line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' ';

                    return (
                      <div key={`${hunk.id}-${idx}`} className={`flex ${rowClass}`}>
                        <span className="w-11 px-2 py-0.5 text-right select-none text-[11px] opacity-55 tabular-nums shrink-0 border-r border-black/5 dark:border-white/5">
                          {line.oldLine ?? ''}
                        </span>
                        <span className="w-11 px-2 py-0.5 text-right select-none text-[11px] opacity-55 tabular-nums shrink-0 border-r border-black/5 dark:border-white/5">
                          {line.newLine ?? ''}
                        </span>
                        <span className="w-6 py-0.5 text-center select-none font-semibold shrink-0">
                          {marker}
                        </span>
                        <span className="flex-1 py-0.5 pr-4 whitespace-pre-wrap break-words">
                          {line.text || ' '}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
