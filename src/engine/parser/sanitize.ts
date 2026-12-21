import type { InlineNode } from '../types';
import { assertNever } from '../../utils/assertNever';

export function sanitizeHref(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '#';
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('#') ||
    lower.startsWith('/') ||
    lower.startsWith('./') ||
    lower.startsWith('../')
  ) {
    return trimmed;
  }
  return '#';
}

export function slugifyHeading(text: string, counts: Map<string, number>): string {
  const base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slug = base || 'section';
  const prev = counts.get(slug) ?? 0;
  counts.set(slug, prev + 1);
  return prev === 0 ? slug : `${slug}-${prev}`;
}

export function flattenInlineText(nodes: InlineNode[]): string {
  let out = '';
  for (const node of nodes) {
    switch (node.type) {
      case 'text':
      case 'code':
        out += node.value;
        break;
      case 'strong':
      case 'emphasis':
      case 'strikethrough':
      case 'highlight':
      case 'styledText':
      case 'link':
        out += flattenInlineText(node.children);
        break;
      case 'image':
        out += node.alt;
        break;
      case 'footnoteRef':
        out += `[${node.label}]`;
        break;
      case 'lineBreak':
        out += ' ';
        break;
      default:
        assertNever(node);
    }
  }
  return out;
}
