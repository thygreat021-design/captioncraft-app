import React from 'react';
import { Check, Trash2 } from 'lucide-react';
import { CAPTION_TEMPLATES } from '../data/templates';
import { CaptionStyle, CustomPreset } from '../types/captions';

interface TemplateGalleryProps {
  currentStyle: CaptionStyle;
  customPresets: CustomPreset[];
  onSelectTemplate: (style: CaptionStyle) => void;
  onDeleteCustomPreset: (id: string) => void;
}

export const TemplateGallery: React.FC<TemplateGalleryProps> = ({
  currentStyle,
  customPresets,
  onSelectTemplate,
  onDeleteCustomPreset,
}) => {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-1 gap-2 lg:gap-2.5">
        {CAPTION_TEMPLATES.map((tpl) => {
          const isSelected = currentStyle.templateId === tpl.id;
          const s = tpl.style;

          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onSelectTemplate({ ...s })}
              className={`group relative text-left rounded-xl p-3 border transition-all ${
                isSelected
                  ? 'bg-violet-500/10 border-violet-500 ring-1 ring-violet-500/40'
                  : 'bg-zinc-900/70 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-900'
              }`}
            >
              {/* Mini live visual style preview */}
              <div className="h-14 rounded-lg bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-950 border border-zinc-800/70 flex items-center justify-center px-3 mb-2.5 overflow-hidden">
                <div
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-center leading-none select-none"
                  style={{
                    fontFamily: s.fontFamily,
                    fontWeight: s.fontWeight,
                    fontSize:
                      s.templateId === 'mrbeast' ||
                      s.templateId === 'handwritten' ||
                      s.templateId === 'cursive-elegance' ||
                      s.templateId === 'great-vibes-gold'
                        ? '18px'
                        : s.templateId === 'playwrite-guides-gold'
                          ? '13px'
                          : '15px',
                    letterSpacing: `${s.letterSpacing * 0.4}px`,
                    backgroundColor:
                      s.boxOpacity > 0 ? `rgba(0,0,0,${Math.min(0.85, s.boxOpacity)})` : 'transparent',
                    textTransform: s.uppercase ? 'uppercase' : 'none',
                  }}
                >
                  <span
                    style={{
                      color: s.gradientColors ? s.gradientColors[0] : s.textColor,
                      WebkitTextStroke:
                        s.strokeWidth > 0 ? `${Math.max(0.7, s.strokeWidth * 0.14)}px ${s.strokeColor}` : undefined,
                      textShadow:
                        s.glowIntensity > 0
                          ? `0 0 8px ${s.activeColor}`
                          : s.shadowBlur > 0
                            ? `0 2px 4px ${s.shadowColor}`
                            : undefined,
                    }}
                  >
                    STYLE
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded"
                    style={{
                      color: s.activeColor,
                      backgroundColor: s.activeBgColor !== 'transparent' ? s.activeBgColor : 'transparent',
                      WebkitTextStroke:
                        s.strokeWidth > 0 ? `${Math.max(0.7, s.strokeWidth * 0.14)}px ${s.strokeColor}` : undefined,
                      textShadow:
                        s.glowIntensity > 0 ? `0 0 10px ${s.activeColor}` : undefined,
                    }}
                  >
                    CAPTIONS
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-zinc-100">{tpl.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 font-medium">
                      {tpl.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">{tpl.tagline}</p>
                </div>
                {isSelected && (
                  <span className="w-5 h-5 rounded-full bg-violet-500 text-white flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {customPresets.length > 0 && (
        <div className="pt-3 border-t border-zinc-800/80 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Saved Custom Presets
          </p>
          <div className="space-y-2">
            {customPresets.map((preset) => (
              <div
                key={preset.id}
                className="flex items-center justify-between gap-2 rounded-lg p-2.5 bg-zinc-900 border border-zinc-800 hover:border-zinc-700"
              >
                <button
                  type="button"
                  onClick={() => onSelectTemplate({ ...preset.style })}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-xs font-semibold text-zinc-100 truncate">{preset.name}</div>
                  <div className="text-[10px] text-zinc-500">
                    {preset.style.maxWordsPerLine} words/line • {preset.style.animation}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCustomPreset(preset.id)}
                  className="p-1.5 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                  title="Delete preset"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
