import type { InlineNode } from '../types';
import { parseSafeStyleColors } from '../colors/sanitizeColor';
import { sanitizeHref } from './sanitize';

interface InlineMatch {
  node: InlineNode;
  nextIndex: number;
}

function findMatchingBracket(
  text: string,
  openIndex: number,
  openChar: string,
  closeChar: string,
): number {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i++;
      continue;
    }
    if (text[i] === openChar) depth++;
    else if (text[i] === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseLinkDestination(raw: string): { url: string; title?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { url: '' };
  const titleMatch = trimmed.match(/^(\S+)\s+["']([^"']*)["']$/);
  if (titleMatch) {
    return { url: titleMatch[1].replace(/^<|>$/g, ''), title: titleMatch[2] };
  }
  return { url: trimmed.replace(/^<|>$/g, '') };
}

function tryParseCodeSpan(text: string, i: number): InlineMatch | null {
  let ticks = 1;
  while (i + ticks < text.length && text[i + ticks] === '`') ticks++;
  const delimiter = '`'.repeat(ticks);
  const closeIdx = text.indexOf(delimiter, i + ticks);
  if (closeIdx === -1) return null;

  let codeVal = text.slice(i + ticks, closeIdx);
  if (
    codeVal.length >= 2 &&
    codeVal.startsWith(' ') &&
    codeVal.endsWith(' ') &&
    codeVal.trim().length > 0
  ) {
    codeVal = codeVal.slice(1, -1);
  }
  return { node: { type: 'code', value: codeVal }, nextIndex: closeIdx + ticks };
}

function tryParseBracketedConstruct(text: string, i: number): InlineMatch | null {
  const ch = text[i];

  // Image: ![alt](src "title")
  if (ch === '!' && text[i + 1] === '[') {
    const closeBracket = findMatchingBracket(text, i + 1, '[', ']');
    if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
      const closeParen = findMatchingBracket(text, closeBracket + 1, '(', ')');
      if (closeParen !== -1) {
        const alt = text.slice(i + 2, closeBracket);
        const { url, title } = parseLinkDestination(text.slice(closeBracket + 2, closeParen));
        return {
          node: { type: 'image', src: sanitizeHref(url), alt, title },
          nextIndex: closeParen + 1,
        };
      }
    }
  }

  // Footnote reference: [^label]
  if (ch === '[' && text[i + 1] === '^') {
    const closeBracket = text.indexOf(']', i + 2);
    if (closeBracket !== -1 && text[closeBracket + 1] !== ':') {
      const label = text.slice(i + 2, closeBracket).trim();
      if (label && !/\s/.test(label)) {
        return { node: { type: 'footnoteRef', label }, nextIndex: closeBracket + 1 };
      }
    }
  }

  // Link: [label](url "title")
  if (ch === '[') {
    const closeBracket = findMatchingBracket(text, i, '[', ']');
    if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
      const closeParen = findMatchingBracket(text, closeBracket + 1, '(', ')');
      if (closeParen !== -1) {
        const inner = text.slice(i + 1, closeBracket);
        const { url, title } = parseLinkDestination(text.slice(closeBracket + 2, closeParen));
        return {
          node: {
            type: 'link',
            href: sanitizeHref(url),
            title,
            children: parseInline(inner),
          },
          nextIndex: closeParen + 1,
        };
      }
    }
  }

  return null;
}

function tryParseAngleConstruct(text: string, i: number): InlineMatch | null {
  const rest = text.slice(i);

  const autoMatch = rest.match(/^<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/i);
  if (autoMatch) {
    const url = autoMatch[1];
    return {
      node: {
        type: 'link',
        href: sanitizeHref(url),
        children: [{ type: 'text', value: url.replace(/^mailto:/i, '') }],
      },
      nextIndex: i + autoMatch[0].length,
    };
  }

  const markMatch = rest.match(/^<mark(?:\s+[^>]*?)?>([\s\S]*?)<\/mark>/i);
  if (markMatch) {
    const openTagEnd = rest.indexOf('>');
    const openTag = rest.slice(0, openTagEnd + 1);
    const styleAttr = openTag.match(/\bstyle\s*=\s*["']([^"']*)["']/i)?.[1];
    const parsedColors = styleAttr ? parseSafeStyleColors(styleAttr) : {};
    return {
      node: {
        type: 'highlight',
        color: parsedColors.color,
        background: parsedColors.background,
        children: parseInline(markMatch[1]),
      },
      nextIndex: i + markMatch[0].length,
    };
  }

  const spanMatch = rest.match(/^<span\s+([^>]*)>([\s\S]*?)<\/span>/i);
  if (spanMatch) {
    const styleAttr = spanMatch[1].match(/\bstyle\s*=\s*["']([^"']*)["']/i)?.[1];
    const parsedColors = styleAttr ? parseSafeStyleColors(styleAttr) : {};
    if (parsedColors.color || parsedColors.background) {
      return {
        node: {
          type: 'styledText',
          color: parsedColors.color,
          background: parsedColors.background,
          children: parseInline(spanMatch[2]),
        },
        nextIndex: i + spanMatch[0].length,
      };
    }
  }

  return null;
}

function tryParseDelimitedInline(text: string, i: number): InlineMatch | null {
  // Extended highlight: ==text==
  if (text.startsWith('==', i) && text[i + 2] && text[i + 2] !== ' ' && text[i + 2] !== '=') {
    const closeIdx = text.indexOf('==', i + 2);
    if (closeIdx !== -1 && text[closeIdx - 1] !== ' ') {
      return {
        node: { type: 'highlight', children: parseInline(text.slice(i + 2, closeIdx)) },
        nextIndex: closeIdx + 2,
      };
    }
  }

  // Bold + Italic: ***text*** or ___text___
  if ((text.startsWith('***', i) || text.startsWith('___', i)) && text[i + 3] && text[i + 3] !== ' ') {
    const marker = text.slice(i, i + 3);
    const closeIdx = text.indexOf(marker, i + 3);
    if (closeIdx !== -1 && text[closeIdx - 1] !== ' ') {
      return {
        node: {
          type: 'strong',
          children: [{ type: 'emphasis', children: parseInline(text.slice(i + 3, closeIdx)) }],
        },
        nextIndex: closeIdx + 3,
      };
    }
  }

  // Bold: **text** or __text__
  if ((text.startsWith('**', i) || text.startsWith('__', i)) && text[i + 2] && text[i + 2] !== ' ') {
    const marker = text.slice(i, i + 2);
    const closeIdx = text.indexOf(marker, i + 2);
    if (closeIdx !== -1 && text[closeIdx - 1] !== ' ') {
      return {
        node: { type: 'strong', children: parseInline(text.slice(i + 2, closeIdx)) },
        nextIndex: closeIdx + 2,
      };
    }
  }

  // Strikethrough: ~~text~~
  if (text.startsWith('~~', i) && text[i + 2] && text[i + 2] !== ' ') {
    const closeIdx = text.indexOf('~~', i + 2);
    if (closeIdx !== -1 && text[closeIdx - 1] !== ' ') {
      return {
        node: { type: 'strikethrough', children: parseInline(text.slice(i + 2, closeIdx)) },
        nextIndex: closeIdx + 2,
      };
    }
  }

  return null;
}

function tryParseEmphasis(text: string, i: number): InlineMatch | null {
  const ch = text[i];
  if ((ch !== '*' && ch !== '_') || !text[i + 1] || text[i + 1] === ' ' || text[i + 1] === ch) {
    return null;
  }

  const prevChar = i > 0 ? text[i - 1] : '';
  if (ch === '_' && /[\p{L}\p{N}]/u.test(prevChar)) return null;

  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === '\\') {
      j++;
      continue;
    }
    if (text[j] === ch && text[j - 1] !== ' ' && text[j + 1] !== ch) {
      const nextChar = text[j + 1] ?? '';
      if (ch !== '_' || !/[\p{L}\p{N}]/u.test(nextChar)) {
        return {
          node: { type: 'emphasis', children: parseInline(text.slice(i + 1, j)) },
          nextIndex: j + 1,
        };
      }
    }
  }
  return null;
}

function tryParseBareUrl(text: string, i: number): InlineMatch | null {
  const ch = text[i];
  if (
    (ch !== 'h' && ch !== 'H') ||
    (!text.startsWith('https://', i) && !text.startsWith('http://', i))
  ) {
    return null;
  }

  const prevChar = i > 0 ? text[i - 1] : '';
  if (prevChar && !/[\s(]/.test(prevChar)) return null;

  const match = text.slice(i).match(/^https?:\/\/[^\s<>)[\]]+/);
  if (!match) return null;

  let url = match[0];
  while (/[.,;:!?]$/.test(url)) {
    url = url.slice(0, -1);
  }
  return {
    node: { type: 'link', href: sanitizeHref(url), children: [{ type: 'text', value: url }] },
    nextIndex: i + url.length,
  };
}

export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let buf = '';

  const flushText = () => {
    if (buf) {
      nodes.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!|>~]/.test(text[i + 1])) {
      buf += text[i + 1];
      i += 2;
      continue;
    }

    if (ch === '\n') {
      flushText();
      nodes.push({ type: 'lineBreak' });
      i++;
      continue;
    }

    const matched =
      (ch === '`' && tryParseCodeSpan(text, i)) ||
      ((ch === '!' || ch === '[') && tryParseBracketedConstruct(text, i)) ||
      (ch === '<' && tryParseAngleConstruct(text, i)) ||
      tryParseDelimitedInline(text, i) ||
      tryParseEmphasis(text, i) ||
      tryParseBareUrl(text, i) ||
      null;

    if (matched) {
      flushText();
      nodes.push(matched.node);
      i = matched.nextIndex;
      continue;
    }

    buf += ch;
    i++;
  }

  flushText();
  return nodes;
}
