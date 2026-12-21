import React, { useMemo, useRef, useState } from 'react';
import {
  FileText,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Pencil,
  Check,
  X,
  ListTree,
  RotateCcw,
} from 'lucide-react';
import type { MarkdownDocument, OutlineItem } from '../engine/types';

interface WorkspaceSidebarProps {
  documents: MarkdownDocument[];
  activeDocId: string;
  outline: OutlineItem[];
  onSelectDoc: (id: string) => void;
  onCreateDoc: () => void;
  onRenameDoc: (id: string, title: string, filename: string) => void;
  onDeleteDoc: (id: string) => void;
  onImportFile: (filename: string, content: string) => void;
  onJumpToHeading: (item: OutlineItem) => void;
  onResetSamples: () => void;
  onCloseMobile?: () => void;
}

export const WorkspaceSidebar: React.FC<WorkspaceSidebarProps> = ({
  documents,
  activeDocId,
  outline,
  onSelectDoc,
  onCreateDoc,
  onRenameDoc,
  onDeleteDoc,
  onImportFile,
  onJumpToHeading,
  onResetSamples,
  onCloseMobile,
}) => {
  const [tab, setTab] = useState<'docs' | 'outline'>('docs');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (doc) =>
        doc.title.toLowerCase().includes(q) ||
        doc.filename.toLowerCase().includes(q) ||
        doc.content.toLowerCase().includes(q),
    );
  }, [documents, query]);

  const startRename = (doc: MarkdownDocument) => {
    setEditingId(doc.id);
    setDraftTitle(doc.title);
    setConfirmDeleteId(null);
  };

  const commitRename = (doc: MarkdownDocument) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      const slug = trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      onRenameDoc(doc.id, trimmed, `${slug || 'untitled'}.md`);
    }
    setEditingId(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportFile(file.name, text);
    e.target.value = '';
  };

  const wordCountOf = (text: string) => {
    const t = text.trim();
    return t ? t.split(/\s+/).length : 0;
  };

  return (
    <aside
      aria-label="Workspace navigation"
      className="flex flex-col h-full w-[268px] shrink-0 border-r border-[#E5E5E1] dark:border-[#232936] bg-[#F4F4F2] dark:bg-[#12161F]"
    >
      {/* Tab Switcher */}
      <div className="p-3 border-b border-[#E5E5E1] dark:border-[#232936]">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EAEAE6] dark:bg-[#0E1116]">
          <button
            type="button"
            onClick={() => setTab('docs')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'docs'
                ? 'bg-white dark:bg-[#1C2331] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Documents</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('outline')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === 'outline'
                ? 'bg-white dark:bg-[#1C2331] text-[#141413] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4]'
            }`}
          >
            <ListTree className="w-3.5 h-3.5" />
            <span>Outline</span>
          </button>
        </div>
      </div>

      {tab === 'docs' ? (
        <>
          {/* Actions + Search */}
          <div className="p-3 space-y-2.5 border-b border-[#E5E5E1] dark:border-[#232936]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCreateDoc}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New document</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Open local Markdown file"
                title="Open .md file"
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#171C26] text-[#3F3F3C] dark:text-[#CBD5E1] hover:bg-[#FAFAF9] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".md,.markdown,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8A8A84] dark:text-[#64748B] pointer-events-none" />
              <label htmlFor="sidebar-doc-search" className="sr-only">
                Filter documents
              </label>
              <input
                id="sidebar-doc-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter documents…"
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#DCDCD7] dark:border-[#232936] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] placeholder:text-[#8A8A84] dark:placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/35"
              />
            </div>
          </div>

          {/* Document List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredDocs.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-[#63635E] dark:text-[#94A3B8]">
                No documents match &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const isActive = doc.id === activeDocId;
                const isEditing = editingId === doc.id;
                const isConfirmingDelete = confirmDeleteId === doc.id;

                return (
                  <div
                    key={doc.id}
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
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(doc);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          autoFocus
                          aria-label="Document title"
                          className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[#2563EB] bg-white dark:bg-[#0E1116] text-[#141413] dark:text-[#ECEFF4] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(doc)}
                          aria-label="Save title"
                          className="p-1 text-emerald-600 dark:text-emerald-400 hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] rounded"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel rename"
                          className="p-1 text-[#63635E] dark:text-[#94A3B8] hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] rounded"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-1 p-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectDoc(doc.id);
                            onCloseMobile?.();
                          }}
                          className="flex-1 min-w-0 text-left"
                        >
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
                            <span className="truncate">{doc.filename}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">{wordCountOf(doc.content)}w</span>
                          </div>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => startRename(doc)}
                            aria-label={`Rename ${doc.title}`}
                            title="Rename"
                            className="p-1 rounded text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#F8FAFC] hover:bg-[#EAEAE6] dark:hover:bg-[#232C3D]"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          {documents.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteId(isConfirmingDelete ? null : doc.id)
                              }
                              aria-label={`Delete ${doc.title}`}
                              title="Delete"
                              className="p-1 rounded text-[#63635E] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-[#EAEAE6] dark:hover:bg-[#232C3D]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {isConfirmingDelete && (
                      <div className="px-2.5 pb-2 pt-1 flex items-center justify-between gap-2 text-[11px] border-t border-[#ECECE8] dark:border-[#232936]">
                        <span className="text-rose-700 dark:text-rose-300 font-medium">
                          Delete document?
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteDoc(doc.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-0.5 rounded bg-rose-600 text-white font-medium hover:bg-rose-700"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-0.5 rounded text-[#63635E] dark:text-[#94A3B8] hover:bg-[#EAEAE6] dark:hover:bg-[#232C3D]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 border-t border-[#E5E5E1] dark:border-[#232936] flex items-center justify-between text-[11px] text-[#787872] dark:text-[#7D8590]">
            <span className="tabular-nums">{documents.length} local files</span>
            <button
              type="button"
              onClick={onResetSamples}
              className="inline-flex items-center gap-1 hover:text-[#141413] dark:hover:text-[#ECEFF4] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restore samples</span>
            </button>
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto p-3">
          {outline.length === 0 ? (
            <div className="px-2 py-10 text-center text-xs text-[#63635E] dark:text-[#94A3B8]">
              Add Markdown headings (<code className="font-mono">#</code>,{' '}
              <code className="font-mono">##</code>) to populate the document outline.
            </div>
          ) : (
            <nav aria-label="Document outline" className="space-y-0.5">
              {outline.map((item) => {
                const indent = Math.max(0, item.level - 1) * 12;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onJumpToHeading(item);
                      onCloseMobile?.();
                    }}
                    style={{ paddingLeft: `${8 + indent}px` }}
                    className="w-full text-left pr-2 py-1.5 rounded-md text-xs text-[#3F3F3C] dark:text-[#CBD5E1] hover:text-[#141413] dark:hover:text-[#F8FAFC] hover:bg-[#EAEAE6] dark:hover:bg-[#1A212E] transition-colors flex items-baseline justify-between gap-2"
                  >
                    <span className={`truncate ${item.level === 1 ? 'font-semibold' : 'font-normal'}`}>
                      {item.text}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-[#9B9B94] dark:text-[#556075] shrink-0">
                      L{item.line}
                    </span>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      )}
    </aside>
  );
};
