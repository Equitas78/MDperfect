import type { MermaidPalette, ThemeMode } from '../types';
import { MERMAID_PALETTES } from './palettes';

export const INLINE_ZOOM = {
  min: 0.5,
  max: 2.2,
  step: 0.15,
  default: 1,
} as const;

export const LIGHTBOX_ZOOM = {
  min: 0.4,
  max: 3.0,
  step: 0.2,
  initial: 1.1,
  default: 1,
} as const;

export function stepZoom(current: number, delta: number, min: number, max: number): number {
  const next = Number((current + delta).toFixed(2));
  if (!Number.isFinite(next)) return 1;
  return Math.min(max, Math.max(min, next));
}

export function buildMermaidThemeVariables(
  theme: ThemeMode,
  palette: MermaidPalette,
): Record<string, string> {
  const isDark = theme === 'dark';
  const chosen = isDark ? MERMAID_PALETTES[palette].dark : MERMAID_PALETTES[palette].light;

  return {
    background: isDark ? '#141820' : '#FFFFFF',
    mainBkg: chosen.primaryColor,
    nodeBorder: chosen.primaryBorderColor,
    actorBkg: chosen.secondaryColor,
    actorBorder: chosen.primaryBorderColor,
    actorTextColor: isDark ? '#ECEFF4' : '#141413',
    signalColor: chosen.lineColor,
    signalTextColor: isDark ? '#ECEFF4' : '#141413',
    labelBoxBkgColor: isDark ? '#141820' : '#FFFFFF',
    labelTextColor: isDark ? '#ECEFF4' : '#141413',
    noteBkgColor: isDark ? '#1E293B' : '#FEF9C3',
    noteTextColor: isDark ? '#F8FAFC' : '#141413',
    noteBorderColor: isDark ? '#475569' : '#EAB308',
    gridColor: isDark ? '#232936' : '#E5E5E1',
    textColor: isDark ? '#ECEFF4' : '#141413',
    taskTextColor: '#FFFFFF',
    taskTextOutsideColor: isDark ? '#ECEFF4' : '#141413',
    sectionBkgColor: isDark ? '#161D2A' : '#F8FAFC',
    sectionBkgColor2: isDark ? '#1B2435' : '#F1F5F9',
    altSectionBkgColor: isDark ? '#121824' : '#FFFFFF',
    pie1: '#2563EB',
    pie2: '#059669',
    pie3: '#D97706',
    pie4: '#7C3AED',
    pie5: '#E11D48',
    pie6: '#0D9488',
    ...chosen,
  };
}
