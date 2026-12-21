import React, { useEffect, useId, useRef, useState } from 'react';
import mermaid from 'mermaid';
import {
  Check,
  Code2,
  Copy,
  Download,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
  X,
} from 'lucide-react';
import type { ThemeMode } from '../engine/types';

// Serialize Mermaid render calls globally so concurrent charts never collide
let renderQueue: Promise<void> = Promise.resolve();
let lastMermaidTheme: ThemeMode | null = null;

function ensureMermaidConfig(theme: ThemeMode) {
  if (lastMermaidTheme === theme) return;
  lastMermaidTheme = theme;

  const isDark = theme === 'dark';
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    fontFamily: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
    theme: isDark ? 'dark' : 'base',
    themeVariables: isDark
      ? {
          background: '#141820',
          primaryColor: '#1E293B',
          primaryTextColor: '#ECEFF4',
          primaryBorderColor: '#3B485E',
          lineColor: '#94A3B8',
          secondaryColor: '#172030',
          tertiaryColor: '#0E1116',
          mainBkg: '#1E293B',
          nodeBorder: '#475569',
          clusterBkg: '#111620',
          clusterBorder: '#334155',
          actorBkg: '#1E293B',
          actorBorder: '#475569',
          actorTextColor: '#ECEFF4',
          signalColor: '#94A3B8',
          signalTextColor: '#ECEFF4',
          labelBoxBkgColor: '#141820',
          labelTextColor: '#ECEFF4',
          gridColor: '#232936',
          taskBkgColor: '#2563EB',
          taskTextColor: '#FFFFFF',
          activeTaskBkgColor: '#3B82F6',
          doneTaskBkgColor: '#1E3A8A',
        }
      : {
          background: '#FFFFFF',
          primaryColor: '#EFF6FF',
          primaryTextColor: '#141413',
          primaryBorderColor: '#93C5FD',
          lineColor: '#475569',
          secondaryColor: '#F4F4F2',
          tertiaryColor: '#FAFAF9',
          mainBkg: '#EFF6FF',
          nodeBorder: '#93C5FD',
          clusterBkg: '#FAFAF9',
          clusterBorder: '#D6D6D1',
          actorBkg: '#F4F4F2',
          actorBorder: '#CBD5E1',
          actorTextColor: '#141413',
          signalColor: '#334155',
          signalTextColor: '#141413',
          labelBoxBkgColor: '#FFFFFF',
          labelTextColor: '#141413',
          gridColor: '#E5E5E1',
          taskBkgColor: '#2563EB',
          taskTextColor: '#FFFFFF',
          activeTaskBkgColor: '#1D4ED8',
          doneTaskBkgColor: '#64748B',
        },
    flowchart: { curve: 'basis', padding: 14 },
    sequence: { useMaxWidth: true, diagramMarginX: 24, diagramMarginY: 16 },
    gantt: { useMaxWidth: true },
  });
}

interface MermaidDiagramProps {
  diagramId: string;
  code: string;
  theme: ThemeMode;
  line: number;
  wideBreakout?: boolean;
}

export const MermaidDiagram: React.FC<MermaidDiagramProps> = ({
  diagramId,
  code,
  theme,
  line,
  wideBreakout = false,
}) => {
  const uniqueReactId = useId().replace(/[:]/g, '');
  const [svg, setSvg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [rendering, setRendering] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);
  const [showSource, setShowSource] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1.15);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const renderCounterRef = useRef(0);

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
        ensureMermaidConfig(theme);
        renderCounterRef.current += 1;
        const renderId = `mmd_${uniqueReactId}_${renderCounterRef.current}`;
        const result = await mermaid.render(renderId, trimmed);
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
  }, [code, theme, uniqueReactId]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === '+' || e.key === '=') {
        setLightboxZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))));
      } else if (e.key === '-') {
        setLightboxZoom((z) => Math.max(0.4, Number((z - 0.2).toFixed(2))));
      } else if (e.key === '0') {
        setLightboxZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const handleCopySvg = async () => {
    if (!svg) return;
    try {
      await navigator.clipboard.writeText(svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${diagramId}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <figure
      data-source-line={line}
      data-testid="mermaid-diagram"
      className={`my-7 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-hidden ${
        wideBreakout ? 'xl:-mx-12' : ''
      }`}
    >
      {/* Diagram Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3.5 h-[40px] border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#10141C] text-xs text-[#63635E] dark:text-[#94A3B8] overflow-x-auto">
        <span className="font-medium text-[#141413] dark:text-[#ECEFF4] whitespace-nowrap shrink-0 hidden sm:inline">
          Mermaid
        </span>

        <div className="flex items-center gap-0.5 sm:gap-1 ml-auto shrink-0">
          {!showSource && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                aria-label="Zoom out diagram"
                title="Zoom out"
                className="p-1.5 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors shrink-0"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1 font-mono tabular-nums text-[11px] min-w-[38px] text-center shrink-0">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                aria-label="Zoom in diagram"
                title="Zoom in"
                className="p-1.5 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors shrink-0"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset diagram zoom"
                  title="Reset zoom"
                  className="p-1.5 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-[#DFDFDA] dark:bg-[#2A3140] shrink-0" />
            </>
          )}

          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            title={showSource ? 'Show diagram' : 'Show Mermaid source'}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{showSource ? 'Diagram' : 'Source'}</span>
          </button>

          {svg && (
            <>
              <button
                type="button"
                onClick={handleCopySvg}
                aria-label="Copy diagram SVG"
                title="Copy SVG"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden xl:inline">{copied ? 'Copied' : 'Copy SVG'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                aria-label="Download diagram SVG"
                title="Download SVG"
                className="p-1.5 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxZoom(1.1);
                  setPan({ x: 0, y: 0 });
                  setLightboxOpen(true);
                }}
                aria-label="Expand diagram fullscreen"
                title="Expand fullscreen"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors whitespace-nowrap shrink-0"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Expand</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Body */}
      {showSource ? (
        <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono text-[#1F2328] dark:text-[#E6EDF3] bg-[#FAFAF9] dark:bg-[#0E1116]">
          <code>{code}</code>
        </pre>
      ) : (
        <div className="p-5 sm:p-6 overflow-x-auto">
          {svg ? (
            <div className="w-full min-w-0">
              <div
                className="mermaid-svg-host w-full flex justify-center transition-transform duration-150 origin-top"
                style={{ transform: `scale(${zoom})` }}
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

      {/* Fullscreen Lightbox Modal */}
      {lightboxOpen && svg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Expanded Mermaid diagram viewer"
          className="fixed inset-0 z-50 flex flex-col bg-[#0E1116]/85 backdrop-blur-xs p-4 sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxOpen(false);
          }}
        >
          <div className="flex items-center justify-between gap-4 px-5 py-3 rounded-t-xl border border-[#E5E5E1] dark:border-[#232936] bg-[#FAFAF9] dark:bg-[#141820] text-[#141413] dark:text-[#ECEFF4]">
            <div className="flex items-center gap-3 text-sm font-semibold whitespace-nowrap shrink-0">
              <span>Diagram Lightbox</span>
              <span className="text-xs font-normal text-[#63635E] dark:text-[#94A3B8] hidden sm:inline">
                Drag canvas to pan · + / − to zoom · Esc to close
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.max(0.4, Number((z - 0.2).toFixed(2))))}
                aria-label="Lightbox zoom out"
                className="p-2 rounded-lg hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono tabular-nums text-xs min-w-[48px] text-center">
                {Math.round(lightboxZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))))}
                aria-label="Lightbox zoom in"
                className="p-2 rounded-lg hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                aria-label="Reset lightbox view"
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close diagram lightbox"
                className="ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#141413] text-white dark:bg-[#ECEFF4] dark:text-[#0E1116] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="flex-1 overflow-hidden rounded-b-xl border-x border-b border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#0E1116] flex items-center justify-center p-8 cursor-grab active:cursor-grabbing select-none"
          >
            <div
              className="mermaid-svg-host w-full max-w-[1160px] flex justify-center transition-transform duration-75"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${lightboxZoom})`,
              }}
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        </div>
      )}
    </figure>
  );
};
