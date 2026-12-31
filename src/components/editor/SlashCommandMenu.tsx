import React from 'react';
import {
  Calendar,
  CheckSquare,
  Code2,
  GitBranch,
  Heading2,
  Heading3,
  Info,
  Lightbulb,
  Minus,
  Table2,
  TriangleAlert,
} from 'lucide-react';
import type { SlashCommandItem } from '../../utils/slashCommands';

interface SlashCommandMenuProps {
  items: SlashCommandItem[];
  activeIndex: number;
  query: string;
  position: { top: number; left: number };
  onHover: (index: number) => void;
  onSelect: (item: SlashCommandItem) => void;
}

function getSlashIcon(id: string) {
  switch (id) {
    case 'h2':
      return <Heading2 className="w-3.5 h-3.5" />;
    case 'h3':
      return <Heading3 className="w-3.5 h-3.5" />;
    case 'task':
      return <CheckSquare className="w-3.5 h-3.5" />;
    case 'table':
      return <Table2 className="w-3.5 h-3.5" />;
    case 'callout-note':
      return <Info className="w-3.5 h-3.5" />;
    case 'callout-warning':
      return <TriangleAlert className="w-3.5 h-3.5" />;
    case 'callout-tip':
      return <Lightbulb className="w-3.5 h-3.5" />;
    case 'code':
      return <Code2 className="w-3.5 h-3.5" />;
    case 'mermaid-flow':
    case 'mermaid-seq':
      return <GitBranch className="w-3.5 h-3.5" />;
    case 'divider':
      return <Minus className="w-3.5 h-3.5" />;
    case 'date':
      return <Calendar className="w-3.5 h-3.5" />;
    default:
      return <Code2 className="w-3.5 h-3.5" />;
  }
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  items,
  activeIndex,
  query,
  position,
  onHover,
  onSelect,
}) => {
  if (items.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Slash commands"
      data-testid="slash-command-menu"
      style={{ top: position.top, left: position.left }}
      onMouseDown={(e) => e.preventDefault()}
      className="absolute z-30 w-72 max-h-64 overflow-y-auto rounded-xl border border-[#DCDCD7] dark:border-[#2A3346] bg-white dark:bg-[#141820] shadow-xl py-1"
    >
      <div className="px-2.5 py-1 border-b border-[#EFEFEB] dark:border-[#1E2532] flex items-center justify-between text-[10.5px] font-medium text-[#787872] dark:text-[#7D8590]">
        <span>Insert block{query ? ` · /${query}` : ''}</span>
        <span className="font-mono">↵</span>
      </div>
      {items.map((item, idx) => {
        const selected = idx === activeIndex;
        return (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={selected}
            onMouseEnter={() => onHover(idx)}
            onClick={() => onSelect(item)}
            className={`w-full text-left px-2.5 py-1.5 flex items-center gap-2.5 transition-colors ${
              selected
                ? 'bg-[#EEF4FF] dark:bg-[#1B2840] text-[#141413] dark:text-[#F8FAFC]'
                : 'text-[#2B2B28] dark:text-[#CBD5E1] hover:bg-[#F4F4F2] dark:hover:bg-[#1B2230]'
            }`}
          >
            <span className="w-6 h-6 rounded-md bg-[#F4F4F2] dark:bg-[#0E1116] border border-[#E5E5E1] dark:border-[#232936] flex items-center justify-center text-[#474744] dark:text-[#94A3B8] shrink-0">
              {getSlashIcon(item.id)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium truncate">{item.label}</div>
              <div className="text-[10.5px] text-[#787872] dark:text-[#7D8590] truncate">
                {item.description}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
