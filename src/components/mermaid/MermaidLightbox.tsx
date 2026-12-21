import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { LIGHTBOX_ZOOM, stepZoom } from '../../engine/mermaid/theme';

interface MermaidLightboxProps {
  svg: string;
  onClose: () => void;
}

interface DragOrigin {
  active: boolean;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
}

export const MermaidLightbox: React.FC<MermaidLightboxProps> = ({ svg, onClose }) => {
  const [zoom, setZoom] = useState<number>(LIGHTBOX_ZOOM.initial);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<DragOrigin>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === '+' || event.key === '=') {
        setZoom((z) => stepZoom(z, LIGHTBOX_ZOOM.step, LIGHTBOX_ZOOM.min, LIGHTBOX_ZOOM.max));
      } else if (event.key === '-') {
        setZoom((z) => stepZoom(z, -LIGHTBOX_ZOOM.step, LIGHTBOX_ZOOM.min, LIGHTBOX_ZOOM.max));
      } else if (event.key === '0') {
        setZoom(LIGHTBOX_ZOOM.default);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (event.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (event.clientY - dragRef.current.startY),
    });
  };

  const handlePointerEnd = () => {
    dragRef.current.active = false;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Expanded Mermaid diagram viewer"
      className="fixed inset-0 z-50 flex flex-col bg-[#0E1116]/85 backdrop-blur-xs p-4 sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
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
            onClick={() =>
              setZoom((z) => stepZoom(z, -LIGHTBOX_ZOOM.step, LIGHTBOX_ZOOM.min, LIGHTBOX_ZOOM.max))
            }
            aria-label="Lightbox zoom out"
            className="p-2 rounded-lg hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="px-2 font-mono tabular-nums text-xs w-[52px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => stepZoom(z, LIGHTBOX_ZOOM.step, LIGHTBOX_ZOOM.min, LIGHTBOX_ZOOM.max))
            }
            aria-label="Lightbox zoom in"
            className="p-2 rounded-lg hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(LIGHTBOX_ZOOM.default);
              setPan({ x: 0, y: 0 });
            }}
            aria-label="Reset lightbox view"
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg hover:bg-[#EAEAE6] dark:hover:bg-[#1E2532] transition-colors whitespace-nowrap shrink-0"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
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
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="flex-1 overflow-hidden rounded-b-xl border-x border-b border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#0E1116] flex items-center justify-center p-8 cursor-grab active:cursor-grabbing select-none"
      >
        <div
          className="mermaid-svg-host w-full max-w-[1160px] flex justify-center transition-transform duration-75"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
    </div>
  );
};
