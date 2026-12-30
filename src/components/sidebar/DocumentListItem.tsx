import React, { useMemo } from 'react';
import { Check, HardDrive, Pencil, X } from 'lucide-react';
import type { MarkdownDocument } from '../../engine/types';
import { extractFrontmatter } from '../../engine/parser/frontmatterParser';
import { countWords } from '../../utils/textUtils';

interface DocumentListItemProps {
  doc: MarkdownDocument;
  isActive: boolean;
  isDiskLinked?: boolean;
  isEditing: boolean;
  draftTitle: string;
  isConfirmingDelete: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onStartRename: () => void;
  onChangeDraftTitle: (value: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onToggleDeleteConfirm: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

export const DocumentListItem: React.FC<DocumentListItemProps> = ({
  doc,
  isActive,
  isDiskLinked = false,
  isEditing,
  draftTitle,
  isConfirmingDelete,
  canDelete,
  onSelect,
  onStartRename,
  onChangeDraftTitle,
  onCommitRename,
  onCancelRename,
  onToggleDeleteConfirm,
  onConfirmDelete,
  onCancelDelete,
}) => {
  const bodyWordCount = useMemo(() => {
    const lines = doc.content.replace(/\r\n?/g, '\n').split('\n');
    const { bodyStartIndex } = extractFrontmatter(lines);
    const body = bodyStartIndex > 0 ? lines.slice(bodyStartIndex).join('\n') : doc.content;
    return countWords(body);
  }, [doc.content]);

  return (
    <div
      className={`group rounded-lg transition-colors ${
        isActive
          ? 'bg-white dark:bg-[#1A212E] border border-[#E2E2DC] dark:border-[#2A3346]'
          : 'border border-transparent hover:bg-[#EAEAE6]/75 dark:hover:bg-[#181E2A]'
      }`}
    >
      {isEditing ? (
        <div className="p-2 flex items-center gap-1">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => onChangeDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommitRename();
              if (e.key === 'Escape') onCancelRename();
            }}
            autoFocus
            aria-label="Document title"
            className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[#2563EB] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] focus:outline-none"
          />
          <button
            type="button"
            onClick={onCommitRename}
            aria-label="Save title"
            className="p-1 text-emerald-600 dark:text-emerald-400 hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] rounded"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onCancelRename}
            aria-label="Cancel rename"
            className="p-1 text-[#63635E] dark:text-[#94A3B8] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-1 p-2">
          <button type="button" onClick={onSelect} className="flex-1 min-w-0 text-left">
            <div
              className={`text-[13px] font-medium truncate ${
                isActive
                  ? 'text-[#141413] dark:text-[#F8FAFC]'
                  : 'text-[#3F3F3C] dark:text-[#CBD5E1]'
              }`}
            >
              {doc.title}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#787872] dark:text-[#7D8590] font-mono tabular-nums truncate">
              {isDiskLinked && (
                <HardDrive
                  className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0"
                  aria-label="Linked to local disk file"
                />
              )}
              <span className="truncate">{doc.filename}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">{bodyWordCount}w</span>
            </div>
          </button>

          <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={onStartRename}
              aria-label={`Rename ${doc.title}`}
              title="Rename"
              className="p-1 rounded text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#F8FAFC] hover:bg-[#EAEAE6] dark:hover:bg-[#232C3D]"
            >
              <Pencil className="w-3 h-3" />
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={onToggleDeleteConfirm}
                aria-label={`Remove ${doc.title} from sidebar`}
                title="Remove from sidebar (keeps file on disk)"
                className="p-1 rounded text-[#63635E] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-[#EAEAE6] dark:hover:bg-[#232C3D]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {isConfirmingDelete && (
        <div className="px-2.5 pb-2 pt-1.5 flex items-center justify-between gap-2 text-[11px] border-t border-[#ECECE8] dark:border-[#232936]">
          <div className="min-w-0">
            <div className="text-[#141413] dark:text-[#ECEFF4] font-medium">
              Remove from sidebar?
            </div>
            <div className="text-[10px] text-[#787872] dark:text-[#7D8590]">
              File on disk stays untouched.
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onConfirmDelete}
              className="px-2 py-0.5 rounded bg-rose-600 text-white font-medium hover:bg-rose-700"
            >
              Remove
            </button>
            <button
              type="button"
              onClick={onCancelDelete}
              className="px-2 py-0.5 rounded text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#232C3D]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
