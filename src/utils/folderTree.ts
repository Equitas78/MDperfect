import type { ScannedMarkdownEntry, WatchedFolder } from './desktopBridge';

export interface ScannedFolderGroup {
  folder: WatchedFolder;
  entries: ScannedMarkdownEntry[];
  hasHarnessOrSkills: boolean;
}

export interface FolderTreeNode {
  kind: 'dir' | 'file';
  name: string;
  fullKey: string;
  children?: FolderTreeNode[];
  entry?: ScannedMarkdownEntry;
}

const SKIP_SEGMENTS = new Set([
  'node_modules',
  '.git',
  'dist',
  'target',
  'build',
  '.next',
  '__pycache__',
]);

const SCANNABLE_MD_EXT = /\.(md|markdown|mdc)$/i;
const HARNESS_TEXT_EXT = /\.(yaml|yml|md|markdown|mdc|json|txt)$/i;
const MAX_BROWSER_SCAN_BYTES = 2 * 1024 * 1024;

export function detectFolderHasHarnessOrSkills(entries: ScannedMarkdownEntry[]): boolean {
  return entries.some(
    (entry) =>
      /(^|\/)SKILL\.md$/i.test(entry.relativePath) ||
      entry.extension === 'mdc' ||
      entry.relativePath.includes('.harness/') ||
      entry.rootName.toLowerCase().includes('harness') ||
      entry.rootName.toLowerCase().includes('cursor') ||
      entry.rootName.toLowerCase().includes('skills'),
  );
}

/**
 * Groups flat scanned entries by their watched folder root and applies optional query filtering.
 */
export function groupAndFilterScannedEntries(
  folders: WatchedFolder[],
  entries: ScannedMarkdownEntry[],
  query: string,
): ScannedFolderGroup[] {
  const q = query.trim().toLowerCase();
  const byRoot = new Map<string, ScannedMarkdownEntry[]>();

  for (const folder of folders) {
    byRoot.set(folder.path, []);
  }

  for (const entry of entries) {
    if (
      q &&
      !entry.filename.toLowerCase().includes(q) &&
      !entry.relativePath.toLowerCase().includes(q) &&
      !entry.rootName.toLowerCase().includes(q)
    ) {
      continue;
    }
    const list = byRoot.get(entry.rootPath) ?? [];
    list.push(entry);
    byRoot.set(entry.rootPath, list);
  }

  return folders.map((folder) => {
    const matched = byRoot.get(folder.path) ?? [];
    const allForRoot = entries.filter((e) => e.rootPath === folder.path);
    return {
      folder,
      entries: matched,
      hasHarnessOrSkills: detectFolderHasHarnessOrSkills(allForRoot),
    };
  });
}

/**
 * Builds a sorted directory/file hierarchy from relative paths under a single scanned root.
 */
export function buildFolderTree(entries: ScannedMarkdownEntry[]): FolderTreeNode[] {
  const rootChildren: FolderTreeNode[] = [];

  for (const entry of entries) {
    const parts = entry.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    let cursor = rootChildren;
    let accum = entry.rootPath;

    for (let i = 0; i < parts.length; i += 1) {
      const segment = parts[i];
      const isLeaf = i === parts.length - 1;
      accum = `${accum}/${segment}`;

      if (isLeaf) {
        cursor.push({
          kind: 'file',
          name: segment,
          fullKey: entry.path,
          entry,
        });
      } else {
        let dirNode = cursor.find((node) => node.kind === 'dir' && node.name === segment);
        if (!dirNode) {
          dirNode = {
            kind: 'dir',
            name: segment,
            fullKey: accum,
            children: [],
          };
          cursor.push(dirNode);
        }
        cursor = dirNode.children!;
      }
    }
  }

  const sortNodes = (nodes: FolderTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    for (const node of nodes) {
      if (node.children) sortNodes(node.children);
    }
  };

  sortNodes(rootChildren);
  return rootChildren;
}

export interface BrowserScannedFolderResult {
  folder: WatchedFolder;
  entries: ScannedMarkdownEntry[];
  fileContents: Record<string, string>;
  harnessFileMap: Record<string, string>;
}

/**
 * Browser fallback folder scanner for `<input webkitdirectory>` so users can scan
 * any local folder for `.md`/`.mdc` files in the web preview identically to MD-Perfect.exe.
 */
export async function scanBrowserFilesIntoFolder(
  files: File[],
): Promise<BrowserScannedFolderResult | null> {
  if (files.length === 0) return null;

  let rootName = 'Scanned Folder';
  const eligibleMd: Array<{ rel: string; file: File }> = [];
  const eligibleHarness: Array<{ rel: string; file: File }> = [];

  for (const file of files) {
    const rawRel = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
    const segments = rawRel.split('/').filter(Boolean);
    if (rootName === 'Scanned Folder' && segments.length > 1) {
      rootName = segments[0];
    }
    if (segments.some((seg) => SKIP_SEGMENTS.has(seg))) continue;
    if (file.size > MAX_BROWSER_SCAN_BYTES) continue;

    const rel = segments.length > 1 ? segments.slice(1).join('/') : rawRel;
    if (SCANNABLE_MD_EXT.test(rel)) {
      eligibleMd.push({ rel, file });
    }
    if (HARNESS_TEXT_EXT.test(rel)) {
      eligibleHarness.push({ rel, file });
    }
  }

  if (eligibleMd.length === 0 && eligibleHarness.length === 0) return null;

  const rootPath = `browser://${rootName}`;
  const folder: WatchedFolder = { path: rootPath, name: rootName };
  const fileContents: Record<string, string> = {};
  const harnessFileMap: Record<string, string> = {};
  const entries: ScannedMarkdownEntry[] = [];

  // Read all eligible text files in fast concurrent batches
  const uniqueByRel = new Map<string, File>();
  for (const item of [...eligibleMd, ...eligibleHarness]) {
    uniqueByRel.set(item.rel, item.file);
  }
  const allItems = Array.from(uniqueByRel.entries());
  const BATCH = 32;
  for (let i = 0; i < allItems.length; i += BATCH) {
    const batch = allItems.slice(i, i + BATCH);
    await Promise.all(
      batch.map(async ([rel, file]) => {
        try {
          const text = await file.text();
          harnessFileMap[rel] = text;
          if (SCANNABLE_MD_EXT.test(rel)) {
            const virtualPath = `${rootPath}/${rel}`;
            fileContents[virtualPath] = text;
            const extMatch = rel.match(/\.([^.]+)$/);
            entries.push({
              path: virtualPath,
              relativePath: rel,
              rootPath,
              rootName,
              filename: rel.split('/').pop() ?? rel,
              extension: (extMatch?.[1] ?? 'md').toLowerCase(),
              sizeBytes: file.size,
              modifiedMs: file.lastModified || Date.now(),
            });
          }
        } catch {
          // Ignore individual unreadable files
        }
      }),
    );
  }

  entries.sort((a, b) => a.relativePath.toLowerCase().localeCompare(b.relativePath.toLowerCase()));
  return { folder, entries, fileContents, harnessFileMap };
}
