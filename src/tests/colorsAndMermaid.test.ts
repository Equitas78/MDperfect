import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSafeStyleColors, sanitizeCssColor } from '../engine/colors/sanitizeColor';
import { exportStandaloneHtml } from '../engine/htmlExport';
import { enhanceMermaidContrast } from '../engine/mermaid/contrast';
import { buildMermaidThemeVariables, INLINE_ZOOM, stepZoom } from '../engine/mermaid/theme';
import { flattenInlineText, parseInline, parseMarkdown } from '../engine/parser';

test('sanitizes CSS colors and rejects CSS/XSS injection attempts', () => {
  assert.equal(sanitizeCssColor('#2563EB'), '#2563EB');
  assert.equal(sanitizeCssColor('rgb(37, 99, 235)'), 'rgb(37, 99, 235)');
  assert.equal(sanitizeCssColor('rgba(16, 185, 129, 0.25)'), 'rgba(16, 185, 129, 0.25)');
  assert.equal(sanitizeCssColor('crimson'), 'crimson');
  assert.equal(sanitizeCssColor('url(javascript:alert(1))'), undefined);
  assert.equal(sanitizeCssColor('red; background: url(evil)'), undefined);
  assert.equal(sanitizeCssColor('expression(alert(1))'), undefined);

  assert.deepEqual(
    parseSafeStyleColors('color: #dc2626; background-color: #fee2e2; position: fixed'),
    {
      color: '#dc2626',
      background: '#fee2e2',
    },
  );
});

test('parses ==highlight==, <mark>, and <span style> safely while stripping unsafe attributes', () => {
  const nodes = parseInline(
    'Status: ==**Ready**== and <span onclick="evil()" style="color: #059669">Nominal</span> plus <mark style="background: #DBEAFE; color: #1E3A8A">Note</mark>',
  );
  const highlight = nodes.find((n) => n.type === 'highlight' && !n.background);
  assert.ok(highlight && highlight.type === 'highlight');
  assert.equal(highlight.children[0].type, 'strong');

  const styled = nodes.find((n) => n.type === 'styledText');
  assert.ok(styled && styled.type === 'styledText');
  assert.equal(styled.color, '#059669');
  assert.equal(flattenInlineText(styled.children), 'Nominal');

  const customMark = nodes.find((n) => n.type === 'highlight' && n.background === '#DBEAFE');
  assert.ok(customMark && customMark.type === 'highlight');
  assert.equal(customMark.color, '#1E3A8A');

  const html = exportStandaloneHtml(
    'Colors',
    parseMarkdown('<span onclick="alert(1)" style="color: #dc2626">Alert</span> ==Note=='),
  );
  assert.ok(html.includes('<span style="color:#dc2626">Alert</span>'));
  assert.ok(html.includes('<mark>Note</mark>'));
  assert.ok(!html.includes('onclick'));
});

test('enhances Mermaid custom fill boxes/sections with readable text contrast when color is omitted', () => {
  const input = [
    'flowchart LR',
    '  style UI fill:#EFF6FF,stroke:#3B82F6',
    '  style DarkBox fill:#1E293B,stroke:#475569',
    '  classDef custom fill:#FEF3C7,stroke:#D97706,color:#92400E',
  ].join('\n');

  const enhanced = enhanceMermaidContrast(input);
  const lines = enhanced.split('\n');
  assert.equal(lines[1], '  style UI fill:#EFF6FF,stroke:#3B82F6,color:#141413');
  assert.equal(lines[2], '  style DarkBox fill:#1E293B,stroke:#475569,color:#F8FAFC');
  assert.equal(lines[3], '  classDef custom fill:#FEF3C7,stroke:#D97706,color:#92400E');
});

test('clamps Mermaid zoom steps and builds distinct theme variables per palette and mode', () => {
  assert.equal(stepZoom(1, INLINE_ZOOM.step, INLINE_ZOOM.min, INLINE_ZOOM.max), 1.15);
  assert.equal(
    stepZoom(INLINE_ZOOM.max, INLINE_ZOOM.step, INLINE_ZOOM.min, INLINE_ZOOM.max),
    INLINE_ZOOM.max,
  );
  assert.equal(
    stepZoom(INLINE_ZOOM.min, -INLINE_ZOOM.step, INLINE_ZOOM.min, INLINE_ZOOM.max),
    INLINE_ZOOM.min,
  );
  assert.equal(stepZoom(Number.NaN, 0.15, INLINE_ZOOM.min, INLINE_ZOOM.max), 1);

  const cobaltLight = buildMermaidThemeVariables('light', 'cobalt');
  const vividDark = buildMermaidThemeVariables('dark', 'vivid');
  assert.notEqual(cobaltLight.primaryColor, vividDark.primaryColor);
  assert.notEqual(cobaltLight.background, vividDark.background);
  assert.equal(cobaltLight.primaryBorderColor, '#3B82F6');
  assert.equal(vividDark.primaryBorderColor, '#A78BFA');
});
