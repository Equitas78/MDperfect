/**
 * Compute relative luminance (0..1) of a hex color to guarantee legible contrast.
 */
export function hexLuminance(hex: string): number | null {
  const clean = hex.trim().replace(/^#/, '');
  let r = 0;
  let g = 0;
  let b = 0;
  if (clean.length === 3) {
    r = Number.parseInt(clean[0] + clean[0], 16);
    g = Number.parseInt(clean[1] + clean[1], 16);
    b = Number.parseInt(clean[2] + clean[2], 16);
  } else if (clean.length === 6) {
    r = Number.parseInt(clean.slice(0, 2), 16);
    g = Number.parseInt(clean.slice(2, 4), 16);
    b = Number.parseInt(clean.slice(4, 6), 16);
  } else {
    return null;
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Ensures Mermaid `style` and `classDef` directives that set a custom `fill:#hex`
 * without an explicit `color:` property remain legible in both Light and Dark modes.
 */
export function enhanceMermaidContrast(code: string): string {
  return code
    .split('\n')
    .map((line) => {
      const match = line.match(/^(\s*(?:style|classDef)\s+\S+\s+)(.+)$/);
      if (!match) return line;
      const [, prefix, styles] = match;
      if (/(?:^|,)\s*color\s*:/i.test(styles)) {
        return line;
      }
      const fillMatch = styles.match(/(?:^|,)\s*fill\s*:\s*(#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?)/i);
      if (!fillMatch) return line;
      const lum = hexLuminance(fillMatch[1]);
      if (lum === null) return line;
      const contrastColor = lum > 0.42 ? '#141413' : '#F8FAFC';
      const trimmedStyles = styles.trim().replace(/,\s*$/, '');
      return `${prefix}${trimmedStyles},color:${contrastColor}`;
    })
    .join('\n');
}
