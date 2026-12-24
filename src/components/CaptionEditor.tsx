import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Cpu,
  FileText,
  Hand,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { CaptionSegment, TranscriptionProgress, WordToken } from '../types/captions';
import { formatTimeShort, nextId, parseSrtOrVtt, scriptToTimedWords } from '../utils/captionParser';

interface CaptionEditorProps {
  hasVideoFile: boolean;
  videoDuration: number;
  currentTime: number;
  words: WordToken[];
  segments: CaptionSegment[];
  transcriptionProgress: TranscriptionProgress;
  isTapSyncing: boolean;
  tapSyncIndex: number;
  tapSyncWords: string[];
  onStartWhisper: (modelId: string, language: string) => void;
  onReplaceWords: (words: WordToken[]) => void;
  onUpdateWord: (id: string, patch: Partial<WordToken>) => void;
  onDeleteWord: (id: string) => void;
  onShiftTiming: (deltaSeconds: number) => void;
  onSeek: (time: number) => void;
  onStartTapSync: (scriptWords: string[]) => void;
  onStopTapSync: () => void;
}

type GeneratorTab = 'ai' | 'script' | 'import';

export const CaptionEditor: React.FC<CaptionEditorProps> = ({
  hasVideoFile,
  videoDuration,
  currentTime,
  words,
  segments,
  transcriptionProgress,
  isTapSyncing,
  tapSyncIndex,
  tapSyncWords,
  onStartWhisper,
  onReplaceWords,
  onUpdateWord,
  onDeleteWord,
  onShiftTiming,
  onSeek,
  onStartTapSync,
  onStopTapSync,
}) => {
  const [tab, setTab] = useState<GeneratorTab>('ai');
  const [modelId, setModelId] = useState('onnx-community/whisper-tiny.en');
  const [language, setLanguage] = useState('en');
  const [scriptInput, setScriptInput] = useState(
    'Create viral captions 100% free right inside your browser. Zero servers, zero API keys, instant styled exports!'
  );
  const [srtInput, setSrtInput] = useState('');
  const [expandedSegId, setExpandedSegId] = useState<string | null>(null);
  const srtFileRef = useRef<HTMLInputElement>(null);

  const isBusy =
    transcriptionProgress.status === 'extracting-audio' ||
    transcriptionProgress.status === 'loading-model' ||
    transcriptionProgress.status === 'transcribing';

  const parsedScriptList = useMemo(
    () => scriptInput.replace(/\r?\n/g, ' ').split(/\s+/).filter(Boolean),
    [scriptInput]
  );

  const handleAutoFitScript = () => {
    const dur = Math.max(2, videoDuration || 9);
    const tokens = scriptToTimedWords(scriptInput, dur);
    if (tokens.length) onReplaceWords(tokens);
  };

  const handleImportSrtText = (text: string) => {
    const tokens = parseSrtOrVtt(text);
    if (tokens.length) {
      onReplaceWords(tokens);
    }
  };

  const handleAddWordAtEnd = () => {
    const lastEnd = words.length ? words[words.length - 1].end : 0;
    const start = Number(lastEnd.toFixed(2));
    const end = Number((start + 0.5).toFixed(2));
    onReplaceWords([...words, { id: nextId('add'), text: 'caption', start, end }]);
  };

  return (
    <div className="flex flex-col lg:h-full lg:min-h-0">
      {/* Top Generator Source Tabs */}
      <div className="p-3 border-b border-zinc-800/80 space-y-3 shrink-0">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800/80 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`flex items-center justify-center gap-1 py-1.5 rounded-md transition ${
              tab === 'ai' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Cpu className="w-3.5 h-3.5 text-violet-400" />
            AI Auto
          </button>
          <button
            type="button"
            onClick={() => setTab('script')}
            className={`flex items-center justify-center gap-1 py-1.5 rounded-md transition ${
              tab === 'script'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5 text-amber-400" />
            Script
          </button>
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`flex items-center justify-center gap-1 py-1.5 rounded-md transition ${
              tab === 'import'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-emerald-400" />
            SRT/VTT
          </button>
        </div>

        {tab === 'ai' && (
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                  Whisper Model
                </label>
                <select
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  disabled={isBusy}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500"
                >
                  <option value="onnx-community/whisper-tiny.en">Tiny EN (~40MB, Fast)</option>
                  <option value="onnx-community/whisper-tiny">Tiny Multi (~45MB)</option>
                  <option value="onnx-community/whisper-base.en">Base EN (~75MB, Accurate)</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                  Language
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  disabled={isBusy || modelId.endsWith('.en')}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-500 disabled:opacity-50"
                >
                  <option value="en">English</option>
                  <option value="auto">Auto Detect</option>
                  <option value="es">Spanish</option>
                  <option value="fr">French</option>
                  <option value="de">German</option>
                  <option value="pt">Portuguese</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={!hasVideoFile || isBusy}
              onClick={() => onStartWhisper(modelId, language)}
              className="w-full py-2 px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Working in Browser...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto-Transcribe On-Device</span>
                </>
              )}
            </button>

            {transcriptionProgress.status !== 'idle' && (
              <div className="rounded-lg bg-zinc-900 border border-zinc-800 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      transcriptionProgress.status === 'error'
                        ? 'text-rose-400'
                        : transcriptionProgress.status === 'done'
                          ? 'text-emerald-400'
                          : 'text-zinc-300'
                    }
                  >
                    {transcriptionProgress.message}
                  </span>
                  <span className="font-mono text-zinc-400">
                    {transcriptionProgress.progress}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      transcriptionProgress.status === 'error'
                        ? 'bg-rose-500'
                        : transcriptionProgress.status === 'done'
                          ? 'bg-emerald-500'
                          : 'bg-violet-500'
                    }`}
                    style={{ width: `${transcriptionProgress.progress}%` }}
                  />
                </div>
              </div>
            )}

            <p className="text-[10px] text-zinc-500 leading-relaxed">
              Runs locally via WebGPU/WASM. First run caches the model in your browser—zero
              uploads, zero server costs.
            </p>
          </div>
        )}

        {tab === 'script' && (
          <div className="space-y-2 text-xs">
            <textarea
              rows={3}
              value={scriptInput}
              onChange={(e) => setScriptInput(e.target.value)}
              placeholder="Paste your spoken script here..."
              className="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 resize-none"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!parsedScriptList.length}
                onClick={handleAutoFitScript}
                className="py-1.5 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-medium flex items-center justify-center gap-1 transition disabled:opacity-40"
              >
                <Wand2 className="w-3.5 h-3.5 text-amber-400" />
                Auto-Fit Time
              </button>

              {!isTapSyncing ? (
                <button
                  type="button"
                  disabled={!parsedScriptList.length || !videoDuration}
                  onClick={() => onStartTapSync(parsedScriptList)}
                  className="py-1.5 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium flex items-center justify-center gap-1 transition disabled:opacity-40"
                >
                  <Hand className="w-3.5 h-3.5" />
                  Tap-to-Sync
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStopTapSync}
                  className="py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center justify-center gap-1 transition"
                >
                  <Check className="w-3.5 h-3.5" />
                  Finish ({tapSyncIndex}/{tapSyncWords.length})
                </button>
              )}
            </div>
            {isTapSyncing && (
              <div className="rounded-lg bg-violet-500/15 border border-violet-500/40 p-2 text-[11px] text-violet-200">
                Press <kbd className="px-1.5 py-0.5 rounded bg-zinc-900 font-mono">Space</kbd> as each
                word is spoken:{' '}
                <strong className="text-amber-300">
                  {tapSyncWords[tapSyncIndex] ?? 'Done!'}
                </strong>
              </div>
            )}
          </div>
        )}

        {tab === 'import' && (
          <div className="space-y-2 text-xs">
            <input
              ref={srtFileRef}
              type="file"
              accept=".srt,.vtt,.txt"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const txt = await file.text();
                setSrtInput(txt);
                handleImportSrtText(txt);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => srtFileRef.current?.click()}
              className="w-full py-1.5 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-medium flex items-center justify-center gap-1.5 transition"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload .SRT / .VTT File
            </button>
            <textarea
              rows={3}
              value={srtInput}
              onChange={(e) => setSrtInput(e.target.value)}
              placeholder="Or paste SRT / WebVTT subtitle text here..."
              className="w-full rounded-lg bg-zinc-900 border border-zinc-800 p-2 text-[11px] font-mono text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 resize-none"
            />
            <button
              type="button"
              disabled={!srtInput.trim()}
              onClick={() => handleImportSrtText(srtInput)}
              className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-40 transition"
            >
              Parse Subtitles
            </button>
          </div>
        )}
      </div>

      {/* Caption Segment List */}
      <div className="px-3 py-2 border-b border-zinc-800/60 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Timeline ({segments.length})
        </span>
        <div className="flex items-center gap-1">
          {words.length > 0 && (
            <div className="inline-flex items-center rounded-md bg-zinc-900 border border-zinc-800 text-[10px] mr-1">
              <button
                type="button"
                onClick={() => onShiftTiming(-0.1)}
                className="px-1.5 py-0.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-l-md transition"
                title="Shift all captions 0.1s earlier"
              >
                -0.1s
              </button>
              <button
                type="button"
                onClick={() => onShiftTiming(0.1)}
                className="px-1.5 py-0.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-r-md border-l border-zinc-800 transition"
                title="Shift all captions 0.1s later"
              >
                +0.1s
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={handleAddWordAtEnd}
            className="inline-flex items-center gap-1 text-[11px] text-violet-400 hover:text-violet-300 font-medium"
          >
            <Plus className="w-3 h-3" />
            Add
          </button>
        </div>
      </div>

      <div className="lg:flex-1 lg:overflow-y-auto lg:touch-scroll-y p-3 space-y-2 pb-8 lg:pb-3">
        {segments.length === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-zinc-500">
            No captions yet. Upload a video and click <strong>Auto-Transcribe</strong>, paste a
            script, or load the Demo Clip.
          </div>
        ) : (
          segments.map((seg) => {
            const isCurrent = currentTime >= seg.start && currentTime <= seg.end;
            const isExpanded = expandedSegId === seg.id;

            return (
              <div
                key={seg.id}
                className={`rounded-xl border p-2.5 transition ${
                  isCurrent
                    ? 'bg-violet-500/10 border-violet-500/60'
                    : 'bg-zinc-900/60 border-zinc-800/80 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <button
                    type="button"
                    onClick={() => onSeek(seg.start + 0.01)}
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 hover:bg-violet-600 hover:text-white transition"
                  >
                    {formatTimeShort(seg.start)} – {formatTimeShort(seg.end)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedSegId(isExpanded ? null : seg.id)}
                    className="text-[10px] text-zinc-400 hover:text-zinc-200"
                  >
                    {isExpanded ? 'Hide timing' : 'Edit words'}
                  </button>
                </div>

                {/* Inline editable word chips */}
                <div className="flex flex-wrap gap-1">
                  {seg.words.map((w) => {
                    const activeWord = currentTime >= w.start && currentTime <= w.end;
                    return (
                      <input
                        key={w.id}
                        type="text"
                        value={w.text}
                        onFocus={() => onSeek(w.start + 0.01)}
                        onChange={(e) => onUpdateWord(w.id, { text: e.target.value })}
                        style={{ width: `${Math.max(4, w.text.length + 1.5)}ch` }}
                        className={`px-1.5 py-0.5 rounded text-xs font-medium bg-zinc-950/70 border focus:outline-none transition ${
                          activeWord
                            ? 'border-amber-400 text-amber-300'
                            : 'border-zinc-800 text-zinc-100 focus:border-violet-500'
                        }`}
                      />
                    );
                  })}
                </div>

                {isExpanded && (
                  <div className="mt-2.5 pt-2 border-t border-zinc-800/80 space-y-1.5">
                    {seg.words.map((w) => (
                      <div key={w.id} className="flex items-center gap-1.5 text-[11px]">
                        <span className="truncate w-20 text-zinc-300 font-medium">{w.text}</span>
                        <input
                          type="number"
                          step="0.05"
                          min={0}
                          value={Number(w.start.toFixed(2))}
                          onChange={(e) =>
                            onUpdateWord(w.id, { start: Math.max(0, Number(e.target.value)) })
                          }
                          className="w-16 rounded bg-zinc-950 border border-zinc-800 px-1.5 py-0.5 font-mono text-zinc-200"
                        />
                        <span className="text-zinc-500">→</span>
                        <input
                          type="number"
                          step="0.05"
                          min={0}
                          value={Number(w.end.toFixed(2))}
                          onChange={(e) =>
                            onUpdateWord(w.id, {
                              end: Math.max(w.start + 0.05, Number(e.target.value)),
                            })
                          }
                          className="w-16 rounded bg-zinc-950 border border-zinc-800 px-1.5 py-0.5 font-mono text-zinc-200"
                        />
                        <button
                          type="button"
                          onClick={() => onDeleteWord(w.id)}
                          className="ml-auto p-1 text-zinc-500 hover:text-rose-400"
                          title="Delete word"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
