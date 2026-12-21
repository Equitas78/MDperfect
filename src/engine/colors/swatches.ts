export interface TextColorSwatch {
  name: string;
  hex: string;
}

export interface HighlightSwatch {
  name: string;
  bg: string;
  fg: string;
  isDefaultMarkdown?: boolean;
}

export const TEXT_COLOR_SWATCHES: TextColorSwatch[] = [
  { name: 'Cobalt', hex: '#2563EB' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Slate', hex: '#475569' },
];

export const HIGHLIGHT_SWATCHES: HighlightSwatch[] = [
  { name: 'Yellow (==text==)', bg: '#FEF08A', fg: '#141413', isDefaultMarkdown: true },
  { name: 'Blue', bg: '#DBEAFE', fg: '#1E3A8A' },
  { name: 'Green', bg: '#DCFCE7', fg: '#14532D' },
  { name: 'Amber', bg: '#FEF3C7', fg: '#78350F' },
  { name: 'Rose', bg: '#FFE4E6', fg: '#881337' },
];
