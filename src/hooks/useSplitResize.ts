import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { SPLIT_BOUNDS, clampSplitRatio } from '../utils/storageBarricade';

interface UseSplitResizeOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  splitRatio: number;
  onChangeSplitRatio: (ratio: number) => void;
}

/**
 * Manages pointer drag and keyboard resizing of the split editor/preview divider,
 * cleaning up active global pointer listeners automatically on unmount.
 */
export function useSplitResize({
  containerRef,
  splitRatio,
  onChangeSplitRatio,
}: UseSplitResizeOptions) {
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const handleStartDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const container = containerRef.current;
      if (!container) return;

      dragCleanupRef.current?.();

      const handleMove = (moveEvent: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
        onChangeSplitRatio(clampSplitRatio(pct));
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
        dragCleanupRef.current = null;
      };

      dragCleanupRef.current = cleanup;
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
    },
    [containerRef, onChangeSplitRatio],
  );

  const handleResetSplit = useCallback(() => {
    onChangeSplitRatio(SPLIT_BOUNDS.resetRatio);
  }, [onChangeSplitRatio]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowLeft') {
        onChangeSplitRatio(clampSplitRatio(splitRatio - SPLIT_BOUNDS.keyboardStep));
      }
      if (event.key === 'ArrowRight') {
        onChangeSplitRatio(clampSplitRatio(splitRatio + SPLIT_BOUNDS.keyboardStep));
      }
    },
    [onChangeSplitRatio, splitRatio],
  );

  return { handleStartDrag, handleResetSplit, handleKeyDown };
}
