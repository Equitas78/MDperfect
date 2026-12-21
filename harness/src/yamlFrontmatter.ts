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

/**
 * Extracts YAML frontmatter delimited by `---` on line 1 and a closing `---` or `...`
 * using a full YAML 1.2 parser, plus slices Markdown sections, Mermaid blocks, and
 * phase-scoped task items with exact 1-indexed source line numbers.
 */
export function parseMarkdownDocument(rawSource: string): ParsedMarkdownFile {
  const normalized = rawSource.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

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
      const parsed = parseYaml(yamlSlice);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        frontmatter = parsed as Record<string, unknown>;
      }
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
