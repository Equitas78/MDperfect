import type { BlockNode, DocumentAst, InlineNode } from './types';
import { assertNever } from '../utils/assertNever';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineHtml(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.value);
        case 'strong':
          return `<strong>${renderInlineHtml(node.children)}</strong>`;
        case 'emphasis':
          return `<em>${renderInlineHtml(node.children)}</em>`;
        case 'strikethrough':
          return `<del>${renderInlineHtml(node.children)}</del>`;
        case 'highlight': {
          const styles: string[] = [];
          if (node.background) styles.push(`background-color:${escapeHtml(node.background)}`);
          if (node.color) styles.push(`color:${escapeHtml(node.color)}`);
          const attr = styles.length > 0 ? ` style="${styles.join(';')}"` : '';
          return `<mark${attr}>${renderInlineHtml(node.children)}</mark>`;
        }
        case 'styledText': {
          const styles: string[] = [];
          if (node.color) styles.push(`color:${escapeHtml(node.color)}`);
          if (node.background) styles.push(`background-color:${escapeHtml(node.background)}`);
          const attr = styles.length > 0 ? ` style="${styles.join(';')}"` : '';
          return `<span${attr}>${renderInlineHtml(node.children)}</span>`;
        }
        case 'code':
          return `<code>${escapeHtml(node.value)}</code>`;
        case 'link':
          return `<a href="${escapeHtml(node.href)}"${node.title ? ` title="${escapeHtml(node.title)}"` : ''} rel="noopener noreferrer">${renderInlineHtml(node.children)}</a>`;
        case 'image':
          return `<img src="${escapeHtml(node.src)}" alt="${escapeHtml(node.alt)}"${node.title ? ` title="${escapeHtml(node.title)}"` : ''} />`;
        case 'footnoteRef':
          return `<sup><a href="#fn-${escapeHtml(node.label)}">[${escapeHtml(node.label)}]</a></sup>`;
        case 'lineBreak':
          return '<br />';
        default:
          return assertNever(node);
      }
    })
    .join('');
}

function renderBlockHtml(block: BlockNode): string {
  switch (block.type) {
    case 'heading':
      return `<h${block.level} id="${escapeHtml(block.id)}">${renderInlineHtml(block.children)}</h${block.level}>`;
    case 'paragraph':
      return `<p>${renderInlineHtml(block.children)}</p>`;
    case 'codeBlock':
      return `<pre><code class="language-${escapeHtml(block.language)}">${escapeHtml(block.code)}</code></pre>`;
    case 'mermaidDiagram':
      return `<div class="mermaid">${escapeHtml(block.code)}</div>`;
    case 'blockquote':
      return `<blockquote>${block.children.map(renderBlockHtml).join('\n')}</blockquote>`;
    case 'callout':
      return `<aside class="callout callout-${escapeHtml(block.variant)}"><strong>${escapeHtml(block.title)}</strong>${block.children.map(renderBlockHtml).join('\n')}</aside>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const startAttr = block.ordered && block.start !== 1 ? ` start="${block.start}"` : '';
      const items = block.items
        .map((item) => {
          const prefix =
            item.checked !== undefined
              ? `<input type="checkbox" disabled ${item.checked ? 'checked' : ''} /> `
              : '';
          const nested = item.nested.map(renderBlockHtml).join('\n');
          return `<li>${prefix}${renderInlineHtml(item.children)}${nested}</li>`;
        })
        .join('\n');
      return `<${tag}${startAttr}>${items}</${tag}>`;
    }
    case 'table': {
      const thead = `<thead><tr>${block.headers
        .map((cell, idx) => `<th style="text-align:${block.alignments[idx] ?? 'left'}">${renderInlineHtml(cell)}</th>`)
        .join('')}</tr></thead>`;
      const tbody = `<tbody>${block.rows
        .map(
          (row) =>
            `<tr>${row
              .map((cell, idx) => `<td style="text-align:${block.alignments[idx] ?? 'left'}">${renderInlineHtml(cell)}</td>`)
              .join('')}</tr>`,
        )
        .join('')}</tbody>`;
      return `<table>${thead}${tbody}</table>`;
    }
    case 'thematicBreak':
      return '<hr />';
    case 'footnotes':
      return `<section class="footnotes"><hr /><ol>${block.items
        .map((fn) => `<li id="fn-${escapeHtml(fn.label)}">${renderInlineHtml(fn.content)}</li>`)
        .join('')}</ol></section>`;
    default:
      return assertNever(block);
  }
}

export function exportStandaloneHtml(title: string, ast: DocumentAst): string {
  const frontmatterHtml =
    ast.frontmatter.length > 0
      ? `<header class="frontmatter">${ast.frontmatter
          .map((entry) => {
            const val = Array.isArray(entry.value)
              ? entry.value.map(escapeHtml).join(', ')
              : escapeHtml(entry.value);
            return `<div><strong>${escapeHtml(entry.key)}:</strong> ${val}</div>`;
          })
          .join('')}</header>\n`
      : '';
  const body = ast.blocks.map(renderBlockHtml).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.65; color: #141413; background: #fafaf9; max-width: 1040px; margin: 0 auto; padding: 48px 32px; }
    header.frontmatter { display: flex; flex-wrap: wrap; gap: 12px 24px; margin-bottom: 24px; padding: 14px 18px; border: 1px solid #e5e5e1; border-radius: 10px; background: #f4f4f2; font-size: 0.875rem; }
    pre { background: #f4f4f2; border: 1px solid #e5e5e1; border-radius: 8px; padding: 16px; overflow-x: auto; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em; }
    table { width: 100%; border-collapse: collapse; margin: 24px 0; }
    th, td { border: 1px solid #e5e5e1; padding: 10px 14px; }
    th { background: #f4f4f2; font-weight: 600; }
    blockquote, aside.callout { margin: 20px 0; padding: 16px 20px; border: 1px solid #e5e5e1; border-radius: 8px; background: #f4f4f2; }
  </style>
</head>
<body>
${frontmatterHtml}${body}
</body>
</html>`;
}
