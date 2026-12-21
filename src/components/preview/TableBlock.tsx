import React from 'react';
import type { InlineNode, TableAlignment } from '../../engine/types';
import { renderInlines } from './InlineRenderer';

interface TableBlockProps {
  blockKey: string;
  line: number;
  alignments: TableAlignment[];
  headers: InlineNode[][];
  rows: InlineNode[][][];
  wideBreakout: boolean;
}

export const TableBlock: React.FC<TableBlockProps> = ({
  blockKey,
  line,
  alignments,
  headers,
  rows,
  wideBreakout,
}) => {
  return (
    <div
      data-source-line={line}
      className={`my-7 rounded-xl border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] overflow-x-auto ${
        wideBreakout ? 'xl:-mx-12' : ''
      }`}
    >
      <table className="w-full border-collapse text-sm font-sans">
        <thead>
          <tr className="border-b border-[#E5E5E1] dark:border-[#232936] bg-[#F7F7F5] dark:bg-[#10141C]">
            {headers.map((cell, cIdx) => {
              const align = alignments[cIdx] ?? 'left';
              const alignClass =
                align === 'center'
                  ? 'text-center'
                  : align === 'right'
                    ? 'text-right'
                    : 'text-left';
              return (
                <th
                  key={`${blockKey}-th-${cIdx}`}
                  className={`px-4 py-3 font-semibold text-xs text-[#3F3F3C] dark:text-[#CBD5E1] whitespace-nowrap ${alignClass}`}
                >
                  {renderInlines(cell, `${blockKey}-th-${cIdx}`)}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#ECECE8] dark:divide-[#1F2633]">
          {rows.map((row, rIdx) => (
            <tr
              key={`${blockKey}-tr-${rIdx}`}
              className="hover:bg-[#FAFAF8] dark:hover:bg-[#19202C] transition-colors"
            >
              {row.map((cell, cIdx) => {
                const align = alignments[cIdx] ?? 'left';
                const alignClass =
                  align === 'center'
                    ? 'text-center'
                    : align === 'right'
                      ? 'text-right tabular-nums'
                      : 'text-left';
                return (
                  <td
                    key={`${blockKey}-td-${rIdx}-${cIdx}`}
                    className={`px-4 py-3 text-[#2A2A28] dark:text-[#D5DCE6] align-top ${alignClass}`}
                  >
                    {renderInlines(cell, `${blockKey}-td-${rIdx}-${cIdx}`)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
