import { useCallback, useEffect, useRef } from 'react';

const SCROLL_LOCK_MS = 90;

interface UseScrollSyncOptions {
  enabled: boolean;
  editorRef: React.RefObject<HTMLTextAreaElement | null>;
  previewRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Bidirectional proportional scroll synchronization between editor and preview
 * panes with lock-window debouncing and clean timer disposal on unmount.
 */
export function useScrollSync({ enabled, editorRef, previewRef }: UseScrollSyncOptions) {
  const scrollLockRef = useRef<'editor' | 'preview' | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollLockTimerRef.current !== null) {
        window.clearTimeout(scrollLockTimerRef.current);
      }
    };
  }, []);

  const syncScrollPosition = useCallback(
    (sourceKind: 'editor' | 'preview') => {
      if (!enabled) return;
      const oppositeKind = sourceKind === 'editor' ? 'preview' : 'editor';
      if (scrollLockRef.current === oppositeKind) return;

      const sourceEl = sourceKind === 'editor' ? editorRef.current : previewRef.current;
      const targetEl = sourceKind === 'editor' ? previewRef.current : editorRef.current;
      if (!sourceEl || !targetEl) return;

      const maxSource = sourceEl.scrollHeight - sourceEl.clientHeight;
      const maxTarget = targetEl.scrollHeight - targetEl.clientHeight;
      if (maxSource <= 0 || maxTarget <= 0) return;

      scrollLockRef.current = sourceKind;
      if (scrollLockTimerRef.current !== null) {
        window.clearTimeout(scrollLockTimerRef.current);
      }
      scrollLockTimerRef.current = window.setTimeout(() => {
        scrollLockRef.current = null;
      }, SCROLL_LOCK_MS);

      targetEl.scrollTop = (sourceEl.scrollTop / maxSource) * maxTarget;
    },
    [enabled, editorRef, previewRef],
  );

  const handleEditorScroll = useCallback(
    () => syncScrollPosition('editor'),
    [syncScrollPosition],
  );
  const handlePreviewScroll = useCallback(
    () => syncScrollPosition('preview'),
    [syncScrollPosition],
  );

  return { handleEditorScroll, handlePreviewScroll };
}
