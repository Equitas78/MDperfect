const SAFE_NAMED_COLORS = new Set([
  'black',
  'white',
  'red',
  'crimson',
  'darkred',
  'rose',
  'pink',
  'coral',
  'tomato',
  'orange',
  'darkorange',
  'gold',
  'yellow',
  'olive',
  'lime',
  'green',
  'darkgreen',
  'forestgreen',
  'teal',
  'cyan',
  'aqua',
  'turquoise',
  'blue',
  'royalblue',
  'steelblue',
  'darkblue',
  'navy',
  'indigo',
  'purple',
  'violet',
  'magenta',
  'fuchsia',
  'brown',
  'maroon',
  'gray',
  'grey',
  'darkgray',
  'lightgray',
  'silver',
  'slate',
]);

/**
 * Strictly validates CSS colors (hex, rgb/rgba, hsl/hsla, safe named colors)
 * to prevent CSS injection when rendering user-authored Markdown colors.
 */
export function sanitizeCssColor(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 48) return undefined;
  if (/[;{}()\\]|url|expression|var\(/i.test(trimmed.replace(/^(rgb|rgba|hsl|hsla)\([^)]*\)$/i, ''))) {
    return undefined;
  }

  // Hex: #rgb, #rgba, #rrggbb, #rrggbbaa
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }

  // rgb(r, g, b) or rgba(r, g, b, a)
  if (
    /^rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?(?:\s*,\s*(?:0|1|0?\.\d+|\d{1,3}%))?\s*\)$/i.test(
      trimmed,
    )
  ) {
    return trimmed;
  }

  // hsl(h, s%, l%) or hsla(h, s%, l%, a)
  if (
    /^hsla?\(\s*\d{1,3}(?:deg)?\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+|\d{1,3}%))?\s*\)$/i.test(
      trimmed,
    )
  ) {
    return trimmed;
  }

  // Safe CSS named color
  const lower = trimmed.toLowerCase();
  if (SAFE_NAMED_COLORS.has(lower)) {
    return lower;
  }

  return undefined;
}

/**
 * Extract safe `color` and `background` / `background-color` properties from an
 * inline HTML `style="..."` string, discarding all other CSS properties.
 */
export function parseSafeStyleColors(styleAttr: string): {
  color?: string;
  background?: string;
} {
  const result: { color?: string; background?: string } = {};
  const declarations = styleAttr.split(';');
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (prop === 'color') {
      const safe = sanitizeCssColor(val);
      if (safe) result.color = safe;
    } else if (prop === 'background' || prop === 'background-color') {
      const safe = sanitizeCssColor(val);
      if (safe) result.background = safe;
    }
  }
  return result;
}
