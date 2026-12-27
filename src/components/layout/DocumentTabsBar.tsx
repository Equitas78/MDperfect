import React from 'react';
import { Pin, PinOff, X } from 'lucide-react';
import type { MarkdownDocument } from '../../engine/types';

interface DocumentTabsBarProps {
  documents: MarkdownDocument[];
  openTabIds: string[];
  pinnedDocIds: string[];
  activeDocId: string;
  linkedDocIds: Set<string>;
  externalUpdatedDocIds: Set<string>;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onTogglePinTab: (id: string) => void;
  onCloseUnpinnedTabs: () => void;
}

export const DocumentTabsBar: React.FC<DocumentTabsBarProps> = ({
  documents,
  openTabIds,
  pinnedDocIds,
  activeDocId,
  linkedDocIds,
  externalUpdatedDocIds,
  onSelectTab,
  onCloseTab,
  onTogglePinTab,
  onCloseUnpinnedTabs,
}) => {
  const docById = new Map(documents.map((d) => [d.id, d]));
  const pinnedSet = new Set(pinnedDocIds);
  const resolvedTabs = openTabIds
    .map((id) => docById.get(id))
    .filter((doc): doc is MarkdownDocument => Boolean(doc));

  if (resolvedTabs.length === 0) return null;

  const unpinnedCount = resolvedTabs.filter((doc) => !pinnedSet.has(doc.id)).length;
  const canCleanUp =
    (pinnedSet.size > 0 && unpinnedCount > 0) || (pinnedSet.size === 0 && unpinnedCount > 1);

  return (
    <div
      role="tablist"
      aria-label="Open documents"
      data-testid="document-tabs-bar"
      className="no-print h-[38px] shrink-0 flex items-center justify-between gap-2 px-2 border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F2F2EE] dark:bg-[#11151D]"
    >
      <div className="flex-1 flex items-center gap-1 overflow-x-auto min-w-0 py-1">
        {resolvedTabs.map((doc) => {
          const isActive = doc.id === activeDocId;
          const isPinned = pinnedSet.has(doc.id);
          const isLinked = linkedDocIds.has(doc.id);
          const hasExternalUpdate = externalUpdatedDocIds.has(doc.id);
          const canClose = !isPinned && resolvedTabs.length > 1;

          return (
            <div
              key={doc.id}
              role="tab"
              aria-selected={isActive}
              data-testid={`doc-tab-${doc.id}`}
              onAuxClick={(e) => {
                if (e.button === 1 && canClose) {
                  e.preventDefault();
                  onCloseTab(doc.id);
                }
              }}
              className={`group relative inline-flex items-center gap-1.5 h-[28px] pl-2.5 pr-1.5 rounded-md text-xs transition-colors shrink-0 max-w-[210px] border ${
                isActive
                  ? 'bg-white dark:bg-[#1C2331] text-[#141413] dark:text-[#F8FAFC] border-[#DCDCD7] dark:border-[#2C3649] shadow-xs font-medium'
                  : 'bg-transparent text-[#63635E] dark:text-[#94A3B8] border-transparent hover:bg-[#EAEAE6]/80 dark:hover:bg-[#181F2C] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectTab(doc.id)}
                title={doc.sourcePath ? `${doc.title}\n${doc.sourcePath}` : doc.title}
                className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-left focus:outline-none"
              >
                {hasExternalUpdate ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#2563EB] dark:bg-[#60A5FA] shrink-0"
                    title="Updated on disk"
                  />
                ) : isLinked ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500/85 shrink-0"
                    title="Linked to local disk file"
                  />
                ) : null}
                <span className="truncate">{doc.title}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePinTab(doc.id);
                }}
                aria-label={isPinned ? `Unpin ${doc.title}` : `Pin ${doc.title}`}
                title={isPinned ? 'Unpin tab' : 'Pin tab'}
                className={`p-0.5 rounded transition-opacity shrink-0 ${
                  isPinned
                    ? 'text-[#2563EB] dark:text-[#60A5FA] opacity-100 hover:bg-[#2563EB]/10'
                    : 'text-[#8A8A84] dark:text-[#64748B] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[#141413] dark:hover:text-[#ECEFF4]'
                }`}
              >
                {isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
              </button>

              {canClose && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(doc.id);
                  }}
                  aria-label={`Close tab ${doc.title}`}
                  title="Close tab"
                  className="p-0.5 rounded text-[#8A8A84] dark:text-[#64748B] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[#E5E5E1] dark:hover:bg-[#2A3446] hover:text-[#141413] dark:hover:text-[#F8FAFC] transition-opacity shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {canCleanUp && (
        <button
          type="button"
          onClick={onCloseUnpinnedTabs}
          title="Close all unpinned tabs"
          className="px-2 py-1 text-[11px] font-medium rounded-md text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#F8FAFC] hover:bg-[#EAEAE6] dark:hover:bg-[#1B2332] transition-colors whitespace-nowrap shrink-0"
        >
          Close unpinned
        </button>
      )}
    </div>
  );
};
