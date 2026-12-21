import React from 'react';
import { Palette } from 'lucide-react';
import { HIGHLIGHT_SWATCHES, TEXT_COLOR_SWATCHES } from '../../engine/colors/swatches';

interface ColorPickerMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onApplyTextColor: (hex: string) => void;
  onApplyHighlight: (swatch: { bg: string; fg: string; isDefaultMarkdown?: boolean }) => void;
}

export const ColorPickerMenu: React.FC<ColorPickerMenuProps> = ({
  open,
  onToggle,
  onClose,
  onApplyTextColor,
  onApplyHighlight,
}) => {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-label="Text color and highlight"
        aria-expanded={open}
        aria-haspopup="menu"
        title="Text color & highlight"
        className={`p-1.5 rounded-md transition-colors ${
          open
            ? 'bg-[#E5E5E0] dark:bg-[#1E2532] text-[#2563EB] dark:text-[#60A5FA]'
            : 'text-[#474744] dark:text-[#CBD5E1] hover:bg-[#E7E7E2] dark:hover:bg-[#1E2532]'
        }`}
      >
        <Palette className="w-4 h-4" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={onClose} aria-hidden="true" />
          <div
            role="menu"
            aria-label="Text colors and highlights"
            className="absolute left-0 top-full mt-1 z-30 w-56 rounded-lg border border-[#E5E5E1] dark:border-[#232936] bg-white dark:bg-[#141820] shadow-lg p-3 space-y-3"
          >
            <div>
              <p className="text-[11px] font-medium text-[#63635E] dark:text-[#94A3B8] mb-2">
                Text color
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {TEXT_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.name}
                    type="button"
                    role="menuitem"
                    aria-label={`Apply ${swatch.name} text color`}
                    title={swatch.name}
                    onClick={() => {
                      onApplyTextColor(swatch.hex);
                      onClose();
                    }}
                    className="flex items-center justify-center h-7 rounded-md border border-[#E5E5E1] dark:border-[#2A3346] hover:scale-105 transition-transform"
                  >
                    <span
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#ECECE8] dark:border-[#232936]">
              <p className="text-[11px] font-medium text-[#63635E] dark:text-[#94A3B8] mb-2">
                Highlight
              </p>
              <div className="space-y-1">
                {HIGHLIGHT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.name}
                    type="button"
                    role="menuitem"
                    aria-label={`Apply ${swatch.name} highlight`}
                    onClick={() => {
                      onApplyHighlight(swatch);
                      onClose();
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1 text-left text-xs rounded-md hover:bg-[#F4F4F2] dark:hover:bg-[#1E2532] text-[#141413] dark:text-[#ECEFF4] transition-colors"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-black/10 shrink-0"
                      style={{ backgroundColor: swatch.bg }}
                    />
                    <span className="truncate">{swatch.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
