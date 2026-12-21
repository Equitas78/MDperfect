import React from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { INLINE_ZOOM } from '../../engine/mermaid/theme';

interface MermaidToolbarProps {
  zoom: number;
  showSource: boolean;
  hasSvg: boolean;
  copied: boolean;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetZoom: () => void;
  onToggleSource: () => void;
  onCopySvg: () => void;
  onDownloadSvg: () => void;
  onOpenLightbox: () => void;
}

export const MermaidToolbar: React.FC<MermaidToolbarProps> = ({
  zoom,
  showSource,
  hasSvg,
  copied,
  onZoomOut,
  onZoomIn,
  onResetZoom,
  onToggleSource,
  onCopySvg,
  onDownloadSvg,
  onOpenLightbox,
}) => {
  return (
    <div className="flex items-center justify-between gap-2 px-3.5 h-[40px] border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#10141C] text-xs text-[#63635E] dark:text-[#94A3B8] overflow-x-auto">
      <div className="flex items-center gap-2 shrink-0">
        <span className="font-medium text-[#141413] dark:text-[#ECEFF4] whitespace-nowrap shrink-0 hidden sm:inline">
          Mermaid
        </span>
        {!showSource && zoom !== INLINE_ZOOM.default && (
          <button
            type="button"
            onClick={onResetZoom}
            aria-label="Reset diagram zoom"
            title="Reset zoom to 100%"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DFDFDA] dark:border-[#2A3140] bg-white dark:bg-[#161B26] hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-0.5 sm:gap-1 ml-auto shrink-0">
        {!showSource && (
          <>
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="Zoom out diagram"
              title="Zoom out"
              className="p-1.5 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors shrink-0"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums text-[11px] w-[42px] text-center shrink-0">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={onZoomIn}
              aria-label="Zoom in diagram"
              title="Zoom in"
              className="p-1.5 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors shrink-0"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <span
              aria-hidden="true"
              className="mx-1 h-3.5 w-px bg-[#DFDFDA] dark:bg-[#2A3140] shrink-0"
            />
          </>
        )}

        <button
          type="button"
          onClick={onToggleSource}
          title={showSource ? 'Show diagram' : 'Show Mermaid source'}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors whitespace-nowrap shrink-0"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{showSource ? 'Diagram' : 'Source'}</span>
        </button>

        {hasSvg && (
          <>
            <button
              type="button"
              onClick={onCopySvg}
              aria-label="Copy diagram SVG"
              title="Copy SVG"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span className="hidden 2xl:inline">{copied ? 'Copied' : 'Copy SVG'}</span>
            </button>
            <button
              type="button"
              onClick={onDownloadSvg}
              aria-label="Download diagram SVG"
              title="Download SVG"
              className="p-1.5 rounded-md hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] text-[#474744] dark:text-[#CBD5E1] transition-colors shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenLightbox}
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
  );
};
