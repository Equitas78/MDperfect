import type {
  MarkdownDocument,
  MermaidPalette,
  ReaderFont,
  ReadingWidth,
  ThemeMode,
  ViewMode,
} from '../engine/types';
import { dedupeStoredDocuments } from './documentSync';
import { normalizeMarkdownFilename } from './textUtils';

import type { RecentFileEntry } from './workspaceGroups';

export const STORAGE_KEYS = {
  docs: 'mdperfect.documents.v2',
  activeId: 'mdperfect.activeDocId.v2',
  prefs: 'mdperfect.preferences.v2',
  tabs: 'mdperfect.tabs.v1',
  recent: 'mdperfect.recent.v1',
} as const;

export const SPLIT_BOUNDS = {
  min: 25,
  max: 72,
  defaultRatio: 46,
  resetRatio: 50,
  keyboardStep: 3,
} as const;

export const NARROW_BREAKPOINT_PX = 768;

export interface WorkspacePreferences {
  theme: ThemeMode;
  viewMode: ViewMode;
  readingWidth: ReadingWidth;
  readerFont: ReaderFont;
  mermaidPalette: MermaidPalette;
  sidebarOpen: boolean;
  syncScroll: boolean;
  pinnedToc: boolean;
  splitRatio: number;
}

export const DEFAULT_PREFERENCES: WorkspacePreferences = {
  theme: 'light',
  viewMode: 'split',
  readingWidth: 'wide',
  readerFont: 'sans',
  mermaidPalette: 'cobalt',
  sidebarOpen: true,
  syncScroll: true,
  pinnedToc: true,
  splitRatio: SPLIT_BOUNDS.defaultRatio,
};

const VALID_THEMES: ReadonlySet<ThemeMode> = new Set(['light', 'dark']);
const VALID_VIEW_MODES: ReadonlySet<ViewMode> = new Set(['split', 'read', 'write', 'harness']);
const VALID_READING_WIDTHS: ReadonlySet<ReadingWidth> = new Set(['standard', 'wide', 'full']);
const VALID_READER_FONTS: ReadonlySet<ReaderFont> = new Set(['sans', 'serif']);
const VALID_MERMAID_PALETTES: ReadonlySet<MermaidPalette> = new Set([
  'cobalt',
  'forest',
  'warm',
  'vivid',
]);

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return SPLIT_BOUNDS.defaultRatio;
  const rounded = Math.round(ratio * 10) / 10;
  return clampNumber(rounded, SPLIT_BOUNDS.min, SPLIT_BOUNDS.max);
}

/**
 * Defensive barricade: validates and normalizes untrusted preference JSON
 * read from localStorage before it enters application state.
 */
export function sanitizePreferences(raw: unknown): WorkspacePreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;

  return {
    theme: VALID_THEMES.has(obj.theme as ThemeMode)
      ? (obj.theme as ThemeMode)
      : DEFAULT_PREFERENCES.theme,
    viewMode: VALID_VIEW_MODES.has(obj.viewMode as ViewMode)
      ? (obj.viewMode as ViewMode)
      : DEFAULT_PREFERENCES.viewMode,
    readingWidth: VALID_READING_WIDTHS.has(obj.readingWidth as ReadingWidth)
      ? (obj.readingWidth as ReadingWidth)
      : DEFAULT_PREFERENCES.readingWidth,
    readerFont: VALID_READER_FONTS.has(obj.readerFont as ReaderFont)
      ? (obj.readerFont as ReaderFont)
      : DEFAULT_PREFERENCES.readerFont,
    mermaidPalette: VALID_MERMAID_PALETTES.has(obj.mermaidPalette as MermaidPalette)
      ? (obj.mermaidPalette as MermaidPalette)
      : DEFAULT_PREFERENCES.mermaidPalette,
    sidebarOpen:
      typeof obj.sidebarOpen === 'boolean' ? obj.sidebarOpen : DEFAULT_PREFERENCES.sidebarOpen,
    syncScroll:
      typeof obj.syncScroll === 'boolean' ? obj.syncScroll : DEFAULT_PREFERENCES.syncScroll,
    pinnedToc:
      typeof obj.pinnedToc === 'boolean' ? obj.pinnedToc : DEFAULT_PREFERENCES.pinnedToc,
    splitRatio:
      typeof obj.splitRatio === 'number'
        ? clampSplitRatio(obj.splitRatio)
        : DEFAULT_PREFERENCES.splitRatio,
  };
}

function isValidStoredDocument(candidate: unknown): candidate is MarkdownDocument {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const doc = candidate as Record<string, unknown>;
  return (
    typeof doc.id === 'string' &&
    doc.id.trim().length > 0 &&
    typeof doc.title === 'string' &&
    typeof doc.filename === 'string' &&
    typeof doc.content === 'string' &&
    typeof doc.updatedAt === 'number' &&
    Number.isFinite(doc.updatedAt)
  );
}

/**
 * Defensive barricade: filters corrupted records from stored documents and
 * falls back to seed documents if no valid records remain.
 */
export function sanitizeStoredDocuments(
  raw: unknown,
  fallback: MarkdownDocument[],
): MarkdownDocument[] {
  if (!Array.isArray(raw)) return fallback;
  if (raw.length === 0) return [];
  const seenIds = new Set<string>();
  const valid: MarkdownDocument[] = [];

  for (const item of raw) {
    if (!isValidStoredDocument(item)) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    const rawSourcePath = (item as { sourcePath?: unknown }).sourcePath;
    const sourcePath =
      typeof rawSourcePath === 'string' && rawSourcePath.trim().length > 0
        ? rawSourcePath.trim()
        : undefined;
    valid.push({
      id: item.id,
      title: item.title.trim() || 'Untitled Document',
      filename: normalizeMarkdownFilename(item.filename),
      content: item.content,
      updatedAt: item.updatedAt,
      ...(sourcePath ? { sourcePath } : {}),
    });
  }

  const deduped = dedupeStoredDocuments(valid);
  return deduped.length > 0 ? deduped : fallback;
}

export function loadStoredDocuments(fallback: MarkdownDocument[]): MarkdownDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.docs);
    if (!raw) return fallback;
    return sanitizeStoredDocuments(JSON.parse(raw), fallback);
  } catch {
    return fallback;
  }
}

export function loadStoredPreferences(): WorkspacePreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.prefs);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function loadStoredActiveDocId(fallbackId: string): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.activeId);
    if (saved && saved.trim().length > 0) return saved;
  } catch {
    // Storage unavailable in restricted browser context
  }
  return fallbackId;
}

export function loadStoredTabState(): { openTabIds: string[]; pinnedDocIds: string[] } {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.tabs);
    if (!raw) return { openTabIds: [], pinnedDocIds: [] };
    const parsed = JSON.parse(raw) as { openTabIds?: unknown; pinnedDocIds?: unknown };
    return {
      openTabIds: Array.isArray(parsed?.openTabIds)
        ? parsed.openTabIds.filter((id): id is string => typeof id === 'string')
        : [],
      pinnedDocIds: Array.isArray(parsed?.pinnedDocIds)
        ? parsed.pinnedDocIds.filter((id): id is string => typeof id === 'string')
        : [],
    };
  } catch {
    return { openTabIds: [], pinnedDocIds: [] };
  }
}

export function loadStoredRecentFiles(): RecentFileEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.recent);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentFileEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as RecentFileEntry).id === 'string' &&
          typeof (item as RecentFileEntry).title === 'string' &&
          typeof (item as RecentFileEntry).filename === 'string' &&
          typeof (item as RecentFileEntry).repoLabel === 'string' &&
          typeof (item as RecentFileEntry).lastOpenedAt === 'number',
      )
      .slice(0, 12);
  } catch {
    return [];
  }
}

export function persistStorageItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}
