import React, { useEffect, useId, useRef, useState } from 'react';
import mermaid from 'mermaid';
import { AlertTriangle } from 'lucide-react';
import type { MermaidPalette, ThemeMode } from '../../engine/types';
import { enhanceMermaidContrast } from '../../engine/mermaid/contrast';
import { buildMermaidThemeVariables, INLINE_ZOOM, stepZoom } from '../../engine/mermaid/theme';
import { downloadTextFile } from '../../utils/browserDownload';
import { MermaidLightbox } from './MermaidLightbox';
import { MermaidToolbar } from './MermaidToolbar';

const COPY_FEEDBACK_MS = 1800;

// Serialize Mermaid render calls globally so concurrent charts never collide
let renderQueue: Promise<void> = Promise.resolve();
let lastMermaidKey: string | null = null;

function ensureMermaidConfig(theme: ThemeMode, palette: MermaidPalette): void {
  const key = `${theme}:${palette}`;
  if (lastMermaidKey === key) return;
  lastMermaidKey = key;

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    theme: 'base',
    themeVariables: buildMermaidThemeVariables(theme, palette),
    flowchart: { curve: 'basis', padding: 14 },
    sequence: { useMaxWidth: true, diagramMarginX: 24, diagramMarginY: 16 },
    gantt: { useMaxWidth: true },
  });
}

interface MermaidDiagramProps {
  diagramId: string;
  code: string;
  theme: ThemeMode;
  palette: MermaidPalette;
  line: number;
  wideBreakout?: boolean;
}

export const MermaidDiagram: React.FC<MermaidDiagramProps> = ({
  diagramId,
  code,
  theme,
  palette,
  line,
  wideBreakout = false,
}) => {
  const uniqueReactId = useId().replace(/[:]/g, '');
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(INLINE_ZOOM.default);
  const [showSource, setShowSource] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const renderCounterRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const trimmed = code.trim();

    if (!trimmed) {
      setSvg('');
      setError('Empty Mermaid block. Add diagram syntax such as "flowchart LR".');
      setRendering(false);
      return;
    }

    setRendering(true);
    const task = async () => {
      if (cancelled) return;
      try {
        ensureMermaidConfig(theme, palette);
        renderCounterRef.current += 1;
        const renderId = `mmd_${uniqueReactId}_${renderCounterRef.current}`;
        const contrastSafeSource = enhanceMermaidContrast(trimmed);
        const result = await mermaid.render(renderId, contrastSafeSource);
        if (!cancelled) {
          setSvg(result.svg);
          setError(null);
          setRendering(false);
        }
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Invalid Mermaid diagram syntax';
          setError(message.split('\n')[0] || 'Invalid Mermaid diagram syntax');
          setRendering(false);
        }
      }
    };

    renderQueue = renderQueue.then(task, task);

    return () => {
      cancelled = true;
    };
  }, [code, theme, palette, uniqueReactId]);

  const handleCopySvg = async () => {
    if (!svg) return;
    try {
      await navigator.clipboard.writeText(svg);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    downloadTextFile(`${diagramId}.svg`, svg, 'image/svg+xml;charset=utf-8');
  };

  return (
    <figure
      data-source-line={line}
      data-testid="mermaid-diagram"
      className={`my-7 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden ${
        wideBreakout ? 'xl:-mx-12' : ''
      }`}
    >
      <MermaidToolbar
        zoom={zoom}
        showSource={showSource}
        hasSvg={Boolean(svg)}
        copied={copied}
        onZoomOut={() =>
          setZoom((z) => stepZoom(z, -INLINE_ZOOM.step, INLINE_ZOOM.min, INLINE_ZOOM.max))
        }
        onZoomIn={() =>
          setZoom((z) => stepZoom(z, INLINE_ZOOM.step, INLINE_ZOOM.min, INLINE_ZOOM.max))
        }
        onResetZoom={() => setZoom(INLINE_ZOOM.default)}
        onToggleSource={() => setShowSource((v) => !v)}
        onCopySvg={handleCopySvg}
        onDownloadSvg={handleDownloadSvg}
        onOpenLightbox={() => setLightboxOpen(true)}
      />

      {showSource ? (
        <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono text-[#1F2328] dark:text-[#E6EDF3] bg-[#FAFAF9] dark:bg-[#0E1116]">
          <code>{code}</code>
        </pre>
      ) : (
        <div className="p-5 sm:p-6 overflow-x-auto">
          {svg ? (
            <div className="w-full min-w-0">
              <div
                className={`mermaid-svg-host flex justify-center mx-auto transition-[width] duration-150 ${
                  zoom !== INLINE_ZOOM.default ? 'mermaid-zoomed' : 'w-full'
                }`}
                style={
                  zoom !== INLINE_ZOOM.default
                    ? { width: `${Math.round(zoom * 100)}%` }
                    : undefined
                }
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            </div>
          ) : rendering ? (
            <div className="py-10 text-center text-sm text-[#63635E] dark:text-[#94A3B8]">
              Rendering Mermaid diagram…
            </div>
          ) : null}

          {error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-300/80 dark:border-amber-500/30 bg-amber-50/90 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0">
                <p className="font-semibold">Mermaid syntax error</p>
                <p className="mt-0.5 font-mono text-[11px] break-words opacity-90">{error}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {lightboxOpen && svg && (
        <MermaidLightbox svg={svg} onClose={() => setLightboxOpen(false)} />
      )}
    </figure>
  );
};
