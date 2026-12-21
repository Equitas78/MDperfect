import React, { useEffect, useState } from 'react';
import type { OutlineItem } from '../../engine/types';

interface TableOfContentsRailProps {
  outline: OutlineItem[];
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onJumpToHeading: (item: OutlineItem) => void;
  responsiveVisibilityClass: string;
}

const ACTIVE_OFFSET_PX = 96;

export const TableOfContentsRail: React.FC<TableOfContentsRailProps> = ({
  outline,
  scrollContainerRef,
  onJumpToHeading,
  responsiveVisibilityClass,
}) => {
  const [activeId, setActiveId] = useState<string>(() => outline[0]?.id ?? '');

  useEffect(() => {
    setActiveId(outline[0]?.id ?? '');
  }, [outline]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || outline.length === 0) return;

    const updateActiveHeading = () => {
      const containerTop = container.getBoundingClientRect().top;
      let current = outline[0].id;
      for (const item of outline) {
        const el = container.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`);
        if (!el) continue;
        if (el.getBoundingClientRect().top - containerTop <= ACTIVE_OFFSET_PX) {
          current = item.id;
        } else {
          break;
        }
      }
      setActiveId(current);
    };

    updateActiveHeading();
    container.addEventListener('scroll', updateActiveHeading, { passive: true });
    return () => container.removeEventListener('scroll', updateActiveHeading);
  }, [outline, scrollContainerRef]);

  if (outline.length < 2) return null;

  return (
    <aside
      aria-label="On this page"
      data-testid="pinned-toc-rail"
      className={`${responsiveVisibilityClass} no-print flex-col w-[228px] shrink-0 h-full border-l border-[#E5E5E1] dark:border-[#232936] bg-[#FAFAF9] dark:bg-[#0E1116] overflow-y-auto px-4 py-7`}
    >
      <div className="text-[11px] font-semibold tracking-wide text-[#787872] dark:text-[#7D8590] mb-3 px-2">
        On this page
      </div>
      <nav className="space-y-0.5 border-l border-[#E5E5E1] dark:border-[#232936]">
        {outline.map((item) => {
          const isActive = item.id === activeId;
          const indentPx = Math.max(0, item.level - 1) * 10;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onJumpToHeading(item)}
              aria-current={isActive ? 'location' : undefined}
              style={{ paddingLeft: `${12 + indentPx}px` }}
              className={`-ml-px w-full text-left pr-2 py-1.5 text-xs leading-snug border-l-2 transition-colors truncate ${
                isActive
                  ? 'border-[#2563EB] dark:border-[#60A5FA] text-[#141413] dark:text-[#F8FAFC] font-medium'
                  : 'border-transparent text-[#63635E] dark:text-[#94A3B8] hover:text-[#141413] dark:hover:text-[#ECEFF4] hover:border-[#C8C8C2] dark:hover:border-[#3B485E]'
              }`}
            >
              {item.text}
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
