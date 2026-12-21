export type HighlightTokenKind =
  | 'plain'
  | 'frontmatterDelim'
  | 'frontmatterKey'
  | 'frontmatterVal'
  | 'headingMarker'
  | 'headingText'
  | 'fence'
  | 'codeBlock'
  | 'mermaidBlock'
  | 'blockquote'
  | 'callout'
  | 'listMarker'
  | 'taskChecked'
  | 'taskUnchecked'
  | 'tablePipe'
  | 'strong'
  | 'emphasis'
  | 'strike'
  | 'highlight'
  | 'inlineCode'
  | 'linkLabel'
  | 'linkUrl'
  | 'htmlTag'
  | 'hr';

export interface HighlightSegment {
  kind: HighlightTokenKind;
  text: string;
}

const INLINE_PATTERN =
  /(`[^`\n]+`|==[^=\n]+==|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|!\[[^\]\n]*\]\([^)\n]*\)|\[[^\]\n]+\]\([^)\n]*\)|<\/?(?:span|mark)(?:\s+[^>\n]*)?>|\*[^*\s][^*\n]*\*)/g;

function tokenizeInlineLine(line: string): HighlightSegment[] {
  if (!line) return [];
  const segments: HighlightSegment[] = [];
  let lastIndex = 0;

  for (const match of line.matchAll(INLINE_PATTERN)) {
    const start = match.index ?? 0;
    const token = match[0];

    if (start > lastIndex) {
      segments.push({ kind: 'plain', text: line.slice(lastIndex, start) });
    }

    if (token.startsWith('`')) {
      segments.push({ kind: 'inlineCode', text: token });
    } else if (token.startsWith('==')) {
      segments.push({ kind: 'highlight', text: token });
    } else if (token.startsWith('**') || token.startsWith('__')) {
      segments.push({ kind: 'strong', text: token });
    } else if (token.startsWith('~~')) {
      segments.push({ kind: 'strike', text: token });
    } else if (token.startsWith('<')) {
      segments.push({ kind: 'htmlTag', text: token });
    } else if (token.startsWith('*')) {
      segments.push({ kind: 'emphasis', text: token });
    } else if (token.startsWith('![') || token.startsWith('[')) {
      const splitIdx = token.indexOf('](');
      if (splitIdx !== -1) {
        segments.push({ kind: 'linkLabel', text: token.slice(0, splitIdx + 1) });
        segments.push({ kind: 'linkUrl', text: token.slice(splitIdx + 1) });
      } else {
        segments.push({ kind: 'linkLabel', text: token });
      }
    } else {
      segments.push({ kind: 'plain', text: token });
    }

    lastIndex = start + token.length;
  }

  if (lastIndex < line.length) {
    segments.push({ kind: 'plain', text: line.slice(lastIndex) });
  }

  return segments;
}

function findFrontmatterClosingLine(lines: string[]): number {
  if (lines.length < 3 || lines[0].trim() !== '---') return -1;
  for (let i = 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '---' || trimmed === '...') {
      return i;
    }
  }
  return -1;
}

/**
 * Character-preserving Markdown tokenizer for the syntax-highlighted editor overlay.
 * Invariant: joining all segment texts on line `i` strictly equals `lines[i]`,
 * ensuring zero horizontal cursor drift against the underlying textarea.
 */
export function tokenizeMarkdownForEditor(source: string): HighlightSegment[][] {
  const lines = source.split('\n');
  const frontmatterEnd = findFrontmatterClosingLine(lines);
  const result: HighlightSegment[][] = [];

  let activeFence: { char: string; len: number; isMermaid: boolean } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // 1. YAML Frontmatter block
    if (frontmatterEnd !== -1 && i <= frontmatterEnd) {
      if (i === 0 || i === frontmatterEnd) {
        result.push([{ kind: 'frontmatterDelim', text: line }]);
      } else {
        const kv = line.match(/^(\s*[A-Za-z0-9_.-]+)(\s*:)(.*)$/);
        if (kv) {
          result.push([
            { kind: 'frontmatterKey', text: kv[1] },
            { kind: 'frontmatterDelim', text: kv[2] },
            { kind: 'frontmatterVal', text: kv[3] },
          ]);
        } else {
          result.push([{ kind: 'frontmatterVal', text: line }]);
        }
      }
      continue;
    }

    // 2. Inside fenced code / Mermaid block
    if (activeFence) {
      const closeRe = new RegExp(`^\\s{0,3}${activeFence.char}{${activeFence.len},}\\s*$`);
      if (closeRe.test(line)) {
        result.push([{ kind: 'fence', text: line }]);
        activeFence = null;
      } else {
        result.push([{ kind: activeFence.isMermaid ? 'mermaidBlock' : 'codeBlock', text: line }]);
      }
      continue;
    }

    // 3. Opening code / Mermaid fence
    const fenceMatch = line.match(/^(\s{0,3})(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const lang = (fenceMatch[3].trim().split(/\s+/)[0] ?? '').toLowerCase();
      activeFence = {
        char: fenceMatch[2][0],
        len: fenceMatch[2].length,
        isMermaid: lang === 'mermaid',
      };
      result.push([{ kind: 'fence', text: line }]);
      continue;
    }

    // 4. ATX Heading
    const headingMatch = line.match(/^(\s{0,3}#{1,6}\s+)(.*)$/);
    if (headingMatch) {
      result.push([
        { kind: 'headingMarker', text: headingMatch[1] },
        { kind: 'headingText', text: headingMatch[2] },
      ]);
      continue;
    }

    // 5. Thematic break
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      result.push([{ kind: 'hr', text: line }]);
      continue;
    }

    // 6. Blockquote / GFM Callout
    const calloutMatch = line.match(/^(\s{0,3}>\s*\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\])(.*)$/);
    if (calloutMatch) {
      result.push([
        { kind: 'callout', text: calloutMatch[1] },
        ...tokenizeInlineLine(calloutMatch[2]),
      ]);
      continue;
    }
    const quoteMatch = line.match(/^(\s{0,3}>\s?)(.*)$/);
    if (quoteMatch) {
      result.push([
        { kind: 'blockquote', text: quoteMatch[1] },
        ...tokenizeInlineLine(quoteMatch[2]),
      ]);
      continue;
    }

    // 7. Task list item
    const taskMatch = line.match(/^(\s*(?:[-*+]|\d+[.)])\s+)(\[[ xX]\])(.*)$/);
    if (taskMatch) {
      const isChecked = taskMatch[2].toLowerCase() === '[x]';
      result.push([
        { kind: 'listMarker', text: taskMatch[1] },
        { kind: isChecked ? 'taskChecked' : 'taskUnchecked', text: taskMatch[2] },
        ...tokenizeInlineLine(taskMatch[3]),
      ]);
      continue;
    }

    // 8. Standard list item
    const listMatch = line.match(/^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/);
    if (listMatch) {
      result.push([
        { kind: 'listMarker', text: listMatch[1] },
        ...tokenizeInlineLine(listMatch[2]),
      ]);
      continue;
    }

    // 9. Table row
    if (/^\s*\|/.test(line) && line.includes('|')) {
      const parts = line.split(/(\|)/);
      const segs: HighlightSegment[] = [];
      for (const part of parts) {
        if (!part) continue;
        if (part === '|') {
          segs.push({ kind: 'tablePipe', text: part });
        } else {
          segs.push(...tokenizeInlineLine(part));
        }
      }
      result.push(segs);
      continue;
    }

    // 10. Regular inline text
    result.push(tokenizeInlineLine(line));
  }

  return result;
}
