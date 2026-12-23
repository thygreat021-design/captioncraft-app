import React, { useState } from 'react';
import { BookmarkPlus, RotateCcw } from 'lucide-react';
import { CAPTION_TEMPLATES, FONT_OPTIONS } from '../data/templates';
import { CaptionAnimation, CaptionStyle, HighlightBlendMode } from '../types/captions';

interface StyleCustomizerProps {
  style: CaptionStyle;
  onChange: (updated: CaptionStyle) => void;
  onSavePreset: (name: string) => void;
}

const ANIMATION_OPTIONS: Array<{ value: CaptionAnimation; label: string }> = [
  { value: 'pop', label: 'Pop Scale' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'zoom-in', label: 'Zoom In' },
  { value: 'zoom-out', label: 'Zoom Slam' },
  { value: 'slide-up', label: 'Slide Up' },
  { value: 'slide-down', label: 'Slide Down' },
  { value: 'slide-left', label: 'Slide Left' },
  { value: 'slide-right', label: 'Slide Right' },
  { value: 'fade', label: 'Smooth Fade' },
  { value: 'blur-in', label: 'Blur Reveal' },
  { value: 'tilt-pop', label: 'Tilt Pop' },
  { value: 'shake', label: 'Energy Shake' },
  { value: 'wave', label: 'Wave Float' },
  { value: 'glitch', label: 'Cyber Glitch' },
  { value: 'typewriter', label: 'Typewriter' },
  { value: 'none', label: 'None' },
];

const BLEND_OPTIONS: Array<{ value: HighlightBlendMode; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'screen', label: 'Screen' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'difference', label: 'Difference' },
];

export const StyleCustomizer: React.FC<StyleCustomizerProps> = ({
  style,
  onChange,
  onSavePreset,
}) => {
  const [presetName, setPresetName] = useState('');

  const update = <K extends keyof CaptionStyle>(key: K, val: CaptionStyle[K]) => {
    onChange({
      ...style,
      [key]: val,
    });
  };

  const handleResetTemplate = () => {
    const base = CAPTION_TEMPLATES.find((t) => t.id === style.templateId) ?? CAPTION_TEMPLATES[0];
    onChange({ ...base.style });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    onSavePreset(presetName.trim());
    setPresetName('');
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Style Controls
        </span>
        <button
          type="button"
          onClick={handleResetTemplate}
          className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>

      {/* Font Family */}
      <div className="space-y-1.5">
        <label className="text-zinc-300 font-medium block">Font Family</label>
        <select
          value={style.fontFamily}
          onChange={(e) => {
            const opt = FONT_OPTIONS.find((f) => f.value === e.target.value);
            onChange({
              ...style,
              fontFamily: e.target.value,
              fontWeight: opt?.weight ?? style.fontWeight,
            });
          }}
          className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-2 text-zinc-100 focus:outline-none focus:border-violet-500"
        >
          {FONT_OPTIONS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      {/* Animation */}
      <div className="space-y-1.5">
        <label className="text-zinc-300 font-medium block">Animation</label>
        <div className="grid grid-cols-3 gap-1.5">
          {ANIMATION_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => update('animation', opt.value)}
              className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium transition ${
                style.animation === opt.value
                  ? 'bg-violet-500/20 border-violet-500 text-violet-200'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Words per line & Size */}
      <div className="space-y-3 pt-1">
        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Words Per Group</span>
            <span className="font-mono text-violet-400">{style.maxWordsPerLine}</span>
          </div>
          <input
            type="range"
            min={1}
            max={8}
            step={1}
            value={style.maxWordsPerLine}
            onChange={(e) => update('maxWordsPerLine', Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Font Size</span>
            <span className="font-mono text-violet-400">{style.fontSize}px</span>
          </div>
          <input
            type="range"
            min={26}
            max={96}
            step={1}
            value={style.fontSize}
            onChange={(e) => update('fontSize', Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Vertical Position</span>
            <span className="font-mono text-violet-400">{style.positionY}%</span>
          </div>
          <input
            type="range"
            min={12}
            max={90}
            step={1}
            value={style.positionY}
            onChange={(e) => update('positionY', Number(e.target.value))}
            className="w-full"
          />
          <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
            <button type="button" onClick={() => update('positionY', 22)} className="hover:text-zinc-300">
              Top
            </button>
            <button type="button" onClick={() => update('positionY', 50)} className="hover:text-zinc-300">
              Center
            </button>
            <button type="button" onClick={() => update('positionY', 76)} className="hover:text-zinc-300">
              Lower Third
            </button>
          </div>
        </div>
      </div>

      {/* Colors */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <label className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2">
          <span className="text-zinc-300">Base Text</span>
          <input
            type="color"
            value={style.textColor.startsWith('#') ? style.textColor : '#ffffff'}
            onChange={(e) => update('textColor', e.target.value)}
            className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2">
          <span className="text-zinc-300">Highlight</span>
          <input
            type="color"
            value={style.activeColor.startsWith('#') ? style.activeColor : '#facc15'}
            onChange={(e) => update('activeColor', e.target.value)}
            className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2">
          <span className="text-zinc-300">Active Pill</span>
          <input
            type="color"
            value={
              style.activeBgColor && style.activeBgColor.startsWith('#')
                ? style.activeBgColor
                : '#7c3aed'
            }
            onChange={(e) => update('activeBgColor', e.target.value)}
            className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
          />
        </label>

        <label className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2">
          <span className="text-zinc-300">Outline</span>
          <input
            type="color"
            value={style.strokeColor.startsWith('#') ? style.strokeColor : '#000000'}
            onChange={(e) => update('strokeColor', e.target.value)}
            className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
          />
        </label>
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            update(
              'activeBgColor',
              style.activeBgColor === 'transparent' ? '#7C3AED' : 'transparent'
            )
          }
          className={`flex-1 py-1.5 rounded-lg border text-[11px] font-medium transition ${
            style.activeBgColor !== 'transparent'
              ? 'bg-violet-500/20 border-violet-500 text-violet-200'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
        >
          {style.activeBgColor !== 'transparent' ? 'Pill Badge: ON' : 'Pill Badge: OFF'}
        </button>

        <button
          type="button"
          onClick={() => update('uppercase', !style.uppercase)}
          className={`flex-1 py-1.5 rounded-lg border text-[11px] font-medium transition ${
            style.uppercase
              ? 'bg-violet-500/20 border-violet-500 text-violet-200'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
        >
          {style.uppercase ? 'ALL CAPS: ON' : 'ALL CAPS: OFF'}
        </button>
      </div>

      {/* Blend Mode (Highlight) + Inner Gloss */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <label className="text-zinc-300 font-medium">Blend (Highlight)</label>
          <button
            type="button"
            onClick={() => update('innerGloss', !style.innerGloss)}
            className={`px-2 py-0.5 rounded border text-[10px] font-medium transition ${
              style.innerGloss
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400'
            }`}
          >
            {style.innerGloss ? '3D Gloss: ON' : '3D Gloss: OFF'}
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {BLEND_OPTIONS.map((b) => {
            const active = (style.highlightBlendMode || 'source-over') === b.value;
            return (
              <button
                key={b.value}
                type="button"
                onClick={() => update('highlightBlendMode', b.value)}
                className={`px-1.5 py-1 rounded-md border text-[10px] font-medium truncate transition ${
                  active
                    ? 'bg-violet-500/25 border-violet-500 text-violet-200'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {b.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stroke, Box Opacity, Active Scale */}
      <div className="space-y-3">
        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Stroke Width</span>
            <span className="font-mono text-violet-400">{style.strokeWidth}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={16}
            step={1}
            value={style.strokeWidth}
            onChange={(e) => update('strokeWidth', Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Backdrop Box Opacity</span>
            <span className="font-mono text-violet-400">{Math.round(style.boxOpacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={style.boxOpacity}
            onChange={(e) => update('boxOpacity', Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Active Word Pop</span>
            <span className="font-mono text-violet-400">{style.activeScale.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={1}
            max={1.35}
            step={0.02}
            value={style.activeScale}
            onChange={(e) => update('activeScale', Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Glow Intensity</span>
            <span className="font-mono text-violet-400">{style.glowIntensity}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={32}
            step={1}
            value={style.glowIntensity}
            onChange={(e) => update('glowIntensity', Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-zinc-300 mb-1">
            <span>Letter Spacing</span>
            <span className="font-mono text-violet-400">{style.letterSpacing.toFixed(1)}px</span>
          </div>
          <input
            type="range"
            min={-2}
            max={6}
            step={0.5}
            value={style.letterSpacing}
            onChange={(e) => update('letterSpacing', Number(e.target.value))}
            className="w-full"
          />
        </div>
      </div>

      {/* Optional Gradient Fill */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between">
          <span className="text-zinc-300 font-medium">Gradient Text Fill</span>
          <button
            type="button"
            onClick={() =>
              update(
                'gradientColors',
                style.gradientColors ? undefined : ['#FDE047', '#F43F5E']
              )
            }
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition ${
              style.gradientColors
                ? 'bg-violet-500/20 border-violet-500 text-violet-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400'
            }`}
          >
            {style.gradientColors ? 'ON' : 'OFF'}
          </button>
        </div>

        {style.gradientColors && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5">
              <span className="text-zinc-400">Top</span>
              <input
                type="color"
                value={style.gradientColors[0]}
                onChange={(e) =>
                  update('gradientColors', [e.target.value, style.gradientColors![1]])
                }
                className="w-6 h-5 rounded bg-transparent border-0 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5">
              <span className="text-zinc-400">Bottom</span>
              <input
                type="color"
                value={style.gradientColors[1]}
                onChange={(e) =>
                  update('gradientColors', [style.gradientColors![0], e.target.value])
                }
                className="w-6 h-5 rounded bg-transparent border-0 cursor-pointer"
              />
            </label>
          </div>
        )}
      </div>

      {/* Save Custom Preset */}
      <form onSubmit={handleSave} className="pt-3 border-t border-zinc-800/80 space-y-2">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
          Save Custom Preset
        </label>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="e.g. My TikTok Bold"
            className="flex-1 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            disabled={!presetName.trim()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium disabled:opacity-40 transition"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
      </form>
    </div>
  );
};
