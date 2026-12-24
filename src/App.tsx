import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquareText, Palette, Sliders } from 'lucide-react';
import { CaptionEditor } from './components/CaptionEditor';
import { ExportModal } from './components/ExportModal';
import { HeaderBar } from './components/HeaderBar';
import { StyleCustomizer } from './components/StyleCustomizer';
import { TemplateGallery } from './components/TemplateGallery';
import { VideoStage } from './components/VideoStage';
import { CAPTION_TEMPLATES, DEMO_SCRIPT_WORDS } from './data/templates';
import {
  AspectRatio,
  CaptionStyle,
  CustomPreset,
  TranscriptionProgress,
  VideoFitMode,
  WordToken,
} from './types/captions';
import { extractMono16kAudio } from './utils/audioExtractor';
import { nextId, regroupWordsToSegments } from './utils/captionParser';
import { createSyntheticDemoVideo } from './utils/demoVideo';

const PRESETS_STORAGE_KEY = 'captioncraft_custom_presets_v1';

function loadSavedPresets(): CustomPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function App() {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);

  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [fitMode, setFitMode] = useState<VideoFitMode>('cover');

  const [words, setWords] = useState<WordToken[]>(DEMO_SCRIPT_WORDS);
  const [style, setStyle] = useState<CaptionStyle>(() => ({ ...CAPTION_TEMPLATES[0].style }));
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>(loadSavedPresets);
  const [rightTab, setRightTab] = useState<'templates' | 'customize'>('templates');
  const [mobileTab, setMobileTab] = useState<'captions' | 'templates' | 'customize'>('captions');
  const [isExportOpen, setIsExportOpen] = useState(false);

  const [transcriptionProgress, setTranscriptionProgress] = useState<TranscriptionProgress>({
    status: 'idle',
    progress: 0,
    message: '',
  });

  // Tap-to-Sync state
  const [isTapSyncing, setIsTapSyncing] = useState(false);
  const [tapSyncWords, setTapSyncWords] = useState<string[]>([]);
  const [tapSyncIndex, setTapSyncIndex] = useState(0);
  const tapTokensRef = useRef<WordToken[]>([]);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const segments = useMemo(
    () => regroupWordsToSegments(words, style.maxWordsPerLine),
    [words, style.maxWordsPerLine]
  );

  // Persist custom presets in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(customPresets));
    } catch {
      // Ignore storage quota errors
    }
  }, [customPresets]);

  // Clean up object URLs & worker on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      workerRef.current?.terminate();
    };
  }, []);

  const setNewVideoUrl = useCallback((url: string, name: string, file: File | null) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    objectUrlRef.current = url;
    setVideoUrl(url);
    setVideoName(name);
    setVideoFile(file);
    setCurrentTime(0);
    setIsPlaying(false);
    setTranscriptionProgress({ status: 'idle', progress: 0, message: '' });
  }, []);

  const handleUploadVideo = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      setNewVideoUrl(url, file.name, file);
      setWords([]);
      // Silently pre-warm the Whisper worker while the user reviews their clip
      if (!workerRef.current) {
        try {
          workerRef.current = new Worker(
            new URL('./workers/whisperWorker.ts', import.meta.url),
            { type: 'module' }
          );
          workerRef.current.postMessage({
            type: 'preload',
            modelId: 'onnx-community/whisper-tiny.en',
          });
        } catch {
          // Ignore preload failures; user can still trigger transcribe normally
        }
      }
    },
    [setNewVideoUrl]
  );

  const handleLoadDemo = useCallback(async () => {
    setIsDemoLoading(true);
    try {
      const demoUrl = await createSyntheticDemoVideo();
      setNewVideoUrl(demoUrl, 'Demo Clip (9s)', null);
      setWords(DEMO_SCRIPT_WORDS);
      setAspectRatio('9:16');
    } finally {
      setIsDemoLoading(false);
    }
  }, [setNewVideoUrl]);

  // Load synthetic demo clip automatically on first launch so user sees live captions right away
  useEffect(() => {
    handleLoadDemo().catch(() => {});
  }, [handleLoadDemo]);

  const handleStartWhisper = useCallback(
    async (modelId: string, language: string) => {
      if (!videoFile) return;

      try {
        setTranscriptionProgress({
          status: 'extracting-audio',
          progress: 3,
          message: 'Decoding audio track in browser...',
        });

        const audio = await extractMono16kAudio(videoFile);

        if (!workerRef.current) {
          workerRef.current = new Worker(
            new URL('./workers/whisperWorker.ts', import.meta.url),
            { type: 'module' }
          );
        }

        const worker = workerRef.current;

        worker.onmessage = (event) => {
          const msg = event.data;
          if (msg.type === 'status') {
            setTranscriptionProgress({
              status: msg.status,
              progress: msg.progress ?? 0,
              message: msg.message ?? '',
              backend: msg.backend,
            });
          } else if (msg.type === 'partial') {
            const partial: WordToken[] = (msg.tokens || []).map(
              (t: { text: string; start: number; end: number }) => ({
                id: nextId('ai'),
                text: t.text,
                start: t.start,
                end: t.end,
              })
            );
            setWords(partial);
          } else if (msg.type === 'result') {
            const generated: WordToken[] = (msg.tokens || []).map(
              (t: { text: string; start: number; end: number }) => ({
                id: nextId('ai'),
                text: t.text,
                start: t.start,
                end: t.end,
              })
            );
            setWords(generated);
            setTranscriptionProgress({
              status: 'done',
              progress: 100,
              backend: msg.backend,
              message: `Transcribed ${generated.length} words (${String(msg.backend || 'wasm').toUpperCase()})`,
            });
          } else if (msg.type === 'error') {
            setTranscriptionProgress({
              status: 'error',
              progress: 0,
              message: msg.message || 'Transcription failed.',
            });
          }
        };

        worker.postMessage({ type: 'transcribe', audio, modelId, language }, [audio.buffer]);
      } catch (err) {
        setTranscriptionProgress({
          status: 'error',
          progress: 0,
          message:
            err instanceof Error
              ? err.message
              : 'Could not extract audio from this file.',
        });
      }
    },
    [videoFile]
  );

  // Tap-to-Sync spacebar handler
  const handleStartTapSync = useCallback((scriptWords: string[]) => {
    if (!scriptWords.length || !videoElRef.current) return;
    tapTokensRef.current = [];
    setTapSyncWords(scriptWords);
    setTapSyncIndex(0);
    setIsTapSyncing(true);
    videoElRef.current.currentTime = 0;
    videoElRef.current.play().catch(() => {});
  }, []);

  const handleStopTapSync = useCallback(() => {
    setIsTapSyncing(false);
    videoElRef.current?.pause();
    if (tapTokensRef.current.length) {
      setWords([...tapTokensRef.current]);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (isTapSyncing && e.code === 'Space') {
        e.preventDefault();
        const now = videoElRef.current?.currentTime ?? currentTime;
        const idx = tapSyncIndex;
        if (idx >= tapSyncWords.length) {
          handleStopTapSync();
          return;
        }

        const prev = tapTokensRef.current[tapTokensRef.current.length - 1];
        if (prev) {
          prev.end = Number(Math.max(prev.start + 0.12, now).toFixed(3));
        }

        tapTokensRef.current.push({
          id: nextId('tap'),
          text: tapSyncWords[idx],
          start: Number(now.toFixed(3)),
          end: Number((now + 0.45).toFixed(3)),
        });
        setWords([...tapTokensRef.current]);

        const nextIdx = idx + 1;
        setTapSyncIndex(nextIdx);
        if (nextIdx >= tapSyncWords.length) {
          setTimeout(handleStopTapSync, 350);
        }
        return;
      }

      if (!isTyping && e.code === 'Space' && videoElRef.current) {
        e.preventDefault();
        if (videoElRef.current.paused) {
          videoElRef.current.play().catch(() => {});
        } else {
          videoElRef.current.pause();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTapSyncing, tapSyncIndex, tapSyncWords, currentTime, handleStopTapSync]);

  const handleUpdateWord = useCallback((id: string, patch: Partial<WordToken>) => {
    setWords((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  }, []);

  const handleDeleteWord = useCallback((id: string) => {
    setWords((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handleShiftTiming = useCallback((deltaSeconds: number) => {
    setWords((prev) =>
      prev.map((w) => {
        const nextStart = Math.max(0, Number((w.start + deltaSeconds).toFixed(3)));
        const dur = Math.max(0.1, w.end - w.start);
        return {
          ...w,
          start: nextStart,
          end: Number((nextStart + dur).toFixed(3)),
        };
      })
    );
  }, []);

  const handleSeek = useCallback((time: number) => {
    if (videoElRef.current) {
      videoElRef.current.currentTime = time;
    }
    setCurrentTime(time);
  }, []);

  const handleVideoElementReady = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
  }, []);

  const handleSavePreset = useCallback(
    (name: string) => {
      const preset: CustomPreset = {
        id: nextId('preset'),
        name,
        style: { ...style, templateId: 'custom', name },
        createdAt: Date.now(),
      };
      setCustomPresets((prev) => [preset, ...prev]);
      setRightTab('templates');
    },
    [style]
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  return (
    <div className="min-h-[100dvh] lg:h-screen w-full flex flex-col bg-zinc-950 text-zinc-100 lg:overflow-hidden">
      <HeaderBar
        videoName={videoName}
        isDemoLoading={isDemoLoading}
        onUploadVideo={handleUploadVideo}
        onLoadDemo={handleLoadDemo}
        onOpenExport={() => setIsExportOpen(true)}
        hasCaptions={segments.length > 0}
      />

      {/* Mobile CapCut-style Layout (< lg): pinned video + swipeable tabs + single smooth scroll */}
      <div className="flex flex-col flex-1 min-h-0 lg:hidden">
        <div className="bg-zinc-950 border-b border-zinc-800/80 shrink-0">
          <VideoStage
            videoUrl={videoUrl}
            segments={segments}
            style={style}
            aspectRatio={aspectRatio}
            fitMode={fitMode}
            currentTime={currentTime}
            duration={videoDuration}
            isPlaying={isPlaying}
            isTapSyncing={isTapSyncing}
            onAspectRatioChange={setAspectRatio}
            onFitModeChange={setFitMode}
            onVideoElementReady={handleVideoElementReady}
            onTimeUpdate={setCurrentTime}
            onDurationChange={setVideoDuration}
            onPlayStateChange={setIsPlaying}
            onUploadFile={handleUploadVideo}
            onLoadDemo={handleLoadDemo}
          />
        </div>

        {/* Sticky Mobile Tab Bar */}
        <nav className="sticky top-[3.5rem] z-20 bg-zinc-950/95 backdrop-blur border-b border-zinc-800/80 px-3 py-2 shrink-0 touch-scroll-x no-scrollbar">
          <div className="grid grid-cols-3 gap-1.5 min-w-full">
            <button
              type="button"
              onClick={() => setMobileTab('captions')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition ${
                mobileTab === 'captions'
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'bg-zinc-900 text-zinc-400 border border-zinc-800/80'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              Captions
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('templates')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition ${
                mobileTab === 'templates'
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'bg-zinc-900 text-zinc-400 border border-zinc-800/80'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              Templates
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('customize')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition ${
                mobileTab === 'customize'
                  ? 'bg-violet-600 text-white shadow-sm'
                  : 'bg-zinc-900 text-zinc-400 border border-zinc-800/80'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Customize
            </button>
          </div>
        </nav>

        {/* Smooth full-width vertical scroll area for active mobile tab */}
        <div className="flex-1 bg-zinc-950/80 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
          {mobileTab === 'captions' && (
            <CaptionEditor
              hasVideoFile={Boolean(videoFile)}
              videoDuration={videoDuration}
              currentTime={currentTime}
              words={words}
              segments={segments}
              transcriptionProgress={transcriptionProgress}
              isTapSyncing={isTapSyncing}
              tapSyncIndex={tapSyncIndex}
              tapSyncWords={tapSyncWords}
              onStartWhisper={handleStartWhisper}
              onReplaceWords={setWords}
              onUpdateWord={handleUpdateWord}
              onDeleteWord={handleDeleteWord}
              onShiftTiming={handleShiftTiming}
              onSeek={handleSeek}
              onStartTapSync={handleStartTapSync}
              onStopTapSync={handleStopTapSync}
            />
          )}
          {mobileTab === 'templates' && (
            <div className="p-3">
              <TemplateGallery
                currentStyle={style}
                customPresets={customPresets}
                onSelectTemplate={setStyle}
                onDeleteCustomPreset={handleDeleteCustomPreset}
              />
            </div>
          )}
          {mobileTab === 'customize' && (
            <div className="p-3 pb-10">
              <StyleCustomizer
                style={style}
                onChange={setStyle}
                onSavePreset={handleSavePreset}
              />
            </div>
          )}
        </div>
      </div>

      {/* Desktop 3-Column Studio (lg+) */}
      <main className="hidden lg:grid flex-1 min-h-0 lg:grid-cols-[340px_1fr_320px] lg:overflow-hidden">
        {/* Left: Generator & Timeline */}
        <aside className="border-r border-zinc-800/80 bg-zinc-950/80 min-h-0 flex flex-col overflow-hidden">
          <CaptionEditor
            hasVideoFile={Boolean(videoFile)}
            videoDuration={videoDuration}
            currentTime={currentTime}
            words={words}
            segments={segments}
            transcriptionProgress={transcriptionProgress}
            isTapSyncing={isTapSyncing}
            tapSyncIndex={tapSyncIndex}
            tapSyncWords={tapSyncWords}
            onStartWhisper={handleStartWhisper}
            onReplaceWords={setWords}
            onUpdateWord={handleUpdateWord}
            onDeleteWord={handleDeleteWord}
            onShiftTiming={handleShiftTiming}
            onSeek={handleSeek}
            onStartTapSync={handleStartTapSync}
            onStopTapSync={handleStopTapSync}
          />
        </aside>

        {/* Center: Live Canvas Video Stage */}
        <section className="min-h-0 flex flex-col overflow-hidden">
          <VideoStage
            videoUrl={videoUrl}
            segments={segments}
            style={style}
            aspectRatio={aspectRatio}
            fitMode={fitMode}
            currentTime={currentTime}
            duration={videoDuration}
            isPlaying={isPlaying}
            isTapSyncing={isTapSyncing}
            onAspectRatioChange={setAspectRatio}
            onFitModeChange={setFitMode}
            onVideoElementReady={handleVideoElementReady}
            onTimeUpdate={setCurrentTime}
            onDurationChange={setVideoDuration}
            onPlayStateChange={setIsPlaying}
            onUploadFile={handleUploadVideo}
            onLoadDemo={handleLoadDemo}
          />
        </section>

        {/* Right: Templates & Customizer */}
        <aside className="border-l border-zinc-800/80 bg-zinc-950/80 min-h-0 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-zinc-800/80 shrink-0">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800/80 text-xs font-medium">
              <button
                type="button"
                onClick={() => setRightTab('templates')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md transition ${
                  rightTab === 'templates'
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Palette className="w-3.5 h-3.5 text-violet-400" />
                Templates
              </button>
              <button
                type="button"
                onClick={() => setRightTab('customize')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md transition ${
                  rightTab === 'customize'
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Sliders className="w-3.5 h-3.5 text-fuchsia-400" />
                Customize
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {rightTab === 'templates' ? (
              <TemplateGallery
                currentStyle={style}
                customPresets={customPresets}
                onSelectTemplate={setStyle}
                onDeleteCustomPreset={handleDeleteCustomPreset}
              />
            ) : (
              <StyleCustomizer
                style={style}
                onChange={setStyle}
                onSavePreset={handleSavePreset}
              />
            )}
          </div>
        </aside>
      </main>

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        videoUrl={videoUrl}
        videoName={videoName}
        segments={segments}
        style={style}
        aspectRatio={aspectRatio}
        fitMode={fitMode}
      />
    </div>
  );
}

export default App;
