import { parse as parseYaml } from 'yaml';
import type { ParsedPlanTask } from './types';

export interface ParsedMarkdownFile {
  frontmatter: Record<string, unknown>;
  body: string;
  bodyStartLine: number; // 1-indexed line number where body begins
  sections: Record<string, string>;
  mermaidBlocks: string[];
  tasks: ParsedPlanTask[];
}

function sanitizeCursorFrontmatterYaml(yamlSlice: string): string {
  return yamlSlice
    .split('\n')
    .map((line) => {
      // Quote unquoted YAML values starting with glob wildcards (e.g. `globs: *` or `globs: **/*.ts`)
      // which strict YAML 1.2 otherwise misinterprets as an alias (`*alias`).
      const kvMatch = line.match(/^(\s*[A-Za-z0-9_-]+\s*:\s*)(\*.*)$/);
      if (kvMatch) {
        return `${kvMatch[1]}${JSON.stringify(kvMatch[2].trim())}`;
      }
      // Quote unquoted list items starting with wildcard (`  - *.ts` or `  - **/*.tsx`)
      const listMatch = line.match(/^(\s*-\s+)(\*.*)$/);
      if (listMatch) {
        return `${listMatch[1]}${JSON.stringify(listMatch[2].trim())}`;
      }
      // Quote unquoted description/summary lines that contain extra colons (`description: Foo: bar`)
      const colonValueMatch = line.match(/^(\s*(?:description|summary|title|name|globs)\s*:\s*)([^"'[\]{}|>].*:\s+.*)$/i);
      if (colonValueMatch) {
        return `${colonValueMatch[1]}${JSON.stringify(colonValueMatch[2].trim())}`;
      }
      return line;
    })
    .join('\n');
}

function fallbackKeyValueFrontmatter(yamlSlice: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const rawLine of yamlSlice.split('\n')) {
    const match = rawLine.match(/^\s*([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    const val = match[2].trim();
    if (!val) continue;
    if (val === 'true') {
      result[key] = true;
    } else if (val === 'false') {
      result[key] = false;
    } else if (/^-?\d+(\.\d+)?$/.test(val)) {
      result[key] = Number(val);
    } else if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      result[key] = val.slice(1, -1);
    } else {
      result[key] = val;
    }
  }
  return result;
}

function parseFrontmatterBlock(yamlSlice: string, lenient: boolean): Record<string, unknown> {
  try {
    const parsed = parseYaml(yamlSlice);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch (err) {
    if (!lenient) throw err;
  }

  try {
    const sanitized = sanitizeCursorFrontmatterYaml(yamlSlice);
    const parsed = parseYaml(sanitized);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fall back to permissive key-value extraction so one quirky .mdc file never blocks import
  }

  return fallbackKeyValueFrontmatter(yamlSlice);
}

/**
 * Extracts YAML frontmatter delimited by `---` on line 1 and a closing `---` or `...`
 * using a full YAML 1.2 parser, plus slices Markdown sections, Mermaid blocks, and
 * phase-scoped task items with exact 1-indexed source line numbers.
 */
export function parseMarkdownDocument(
  rawSource: string,
  options?: { lenient?: boolean },
): ParsedMarkdownFile {
  const normalized = rawSource.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const lenient = options?.lenient === true;

  let frontmatter: Record<string, unknown> = {};
  let bodyStartIndex = 0;

  if (lines.length >= 3 && lines[0].trim() === '---') {
    let closingIdx = -1;
    for (let i = 1; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (trimmed === '---' || trimmed === '...') {
        closingIdx = i;
        break;
      }
    }

    if (closingIdx !== -1) {
      const yamlSlice = lines.slice(1, closingIdx).join('\n');
      frontmatter = parseFrontmatterBlock(yamlSlice, lenient);
      bodyStartIndex = closingIdx + 1;
    }
  }

  const bodyLines = lines.slice(bodyStartIndex);
  const body = bodyLines.join('\n').trimStart();
  const sections = extractHeadingSections(bodyLines);
  const mermaidBlocks = extractMermaidBlocks(bodyLines);
  const tasks = extractPlanTasks(bodyLines, bodyStartIndex);

  return {
    frontmatter,
    body,
    bodyStartLine: bodyStartIndex + 1,
    sections,
    mermaidBlocks,
    tasks,
  };
}

/**
 * Splits a Markdown body into a map keyed by exact ATX heading lines (e.g. "## Invariants"),
 * capturing all content up to the next heading of equal or higher rank.
 */
export function extractHeadingSections(lines: string[]): Record<string, string> {
  const sections: Record<string, string> = {};
  const headings: Array<{ key: string; level: number; lineIdx: number }> = [];

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceChar = fenceMatch[1][0];
        fenceLen = fenceMatch[1].length;
      } else if (fenceMatch[1][0] === fenceChar && fenceMatch[1].length >= fenceLen) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (headingMatch) {
      const key = `${headingMatch[1]} ${headingMatch[2].trim()}`;
      headings.push({ key, level: headingMatch[1].length, lineIdx: i });
    }
  }

  for (let h = 0; h < headings.length; h++) {
    const current = headings[h];
    let endIdx = lines.length;
    for (let next = h + 1; next < headings.length; next++) {
      if (headings[next].level <= current.level) {
        endIdx = headings[next].lineIdx;
        break;
      }
    }
    sections[current.key] = lines
      .slice(current.lineIdx + 1, endIdx)
      .join('\n')
      .trim();
  }

  return sections;
}

export function extractMermaidBlocks(lines: string[]): string[] {
  const blocks: string[] = [];
  let inMermaid = false;
  let fenceChar = '';
  let fenceLen = 0;
  let buffer: string[] = [];

  for (const line of lines) {
    if (!inMermaid) {
      const open = line.match(/^\s{0,3}(`{3,}|~{3,})\s*mermaid\b/i);
      if (open) {
        inMermaid = true;
        fenceChar = open[1][0];
        fenceLen = open[1].length;
        buffer = [];
      }
    } else {
      const closeRe = new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(line)) {
        blocks.push(buffer.join('\n').trim());
        inMermaid = false;
        buffer = [];
      } else {
        buffer.push(line);
      }
    }
  }

  return blocks;
}

/**
 * Extracts `- [ ] [T1] Task text` checkboxes along with their enclosing `## Phase: <id>`
 * header and 1-indexed line number in the full file.
 */
export function extractPlanTasks(bodyLines: string[], baseLineOffset: number): ParsedPlanTask[] {
  const tasks: ParsedPlanTask[] = [];
  let currentPhaseId: string | null = null;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceChar = fenceMatch[1][0];
        fenceLen = fenceMatch[1].length;
      } else if (fenceMatch[1][0] === fenceChar && fenceMatch[1].length >= fenceLen) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const phaseHeader = line.match(/^#{2,3}\s+Phase:\s*([A-Za-z0-9_.-]+)/i);
    if (phaseHeader) {
      currentPhaseId = phaseHeader[1].trim();
      continue;
    }

    const taskMatch = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      const checked = taskMatch[1].toLowerCase() === 'x';
      const rawText = taskMatch[2].trim();
      const idMatch = rawText.match(/^\[([A-Za-z0-9_.-]+)\]\s+(.*)$/);
      tasks.push({
        id: idMatch ? idMatch[1] : null,
        phaseId: currentPhaseId,
        text: idMatch ? idMatch[2].trim() : rawText,
        checked,
        line: baseLineOffset + i + 1,
      });
    }
  }

  return tasks;
}
