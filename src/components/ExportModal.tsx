import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, FileCode2, FileText, Film, Loader2, X } from 'lucide-react';
import { AspectRatio, CaptionSegment, CaptionStyle, VideoFitMode } from '../types/captions';
import { exportAss, exportSrt, exportVtt } from '../utils/captionParser';
import { getTargetDimensions } from '../utils/captionRenderer';
import { saveBlobWithPicker } from '../utils/fileSaver';
import {
  exportBurnedInVideo,
  ExportFormatPreference,
  ExportProgress,
} from '../utils/videoExporter';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoUrl: string | null;
  videoName: string | null;
  segments: CaptionSegment[];
  style: CaptionStyle;
  aspectRatio: AspectRatio;
  fitMode: VideoFitMode;
}

async function downloadTextFile(
  filename: string,
  content: string,
  mime = 'text/plain;charset=utf-8'
) {
  const blob = new Blob([content], { type: mime });
  return saveBlobWithPicker(blob, filename, mime);
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  videoUrl,
  videoName,
  segments,
  style,
  aspectRatio,
  fitMode,
}) => {
  const [resolution, setResolution] = useState<720 | 1080>(1080);
  const [formatPref, setFormatPref] = useState<ExportFormatPreference>('mp4');
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress>({ progress: 0, statusText: '' });
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!isOpen) return null;

  const baseName = (videoName || 'captioned-video').replace(/\.[^.]+$/, '');

  const handleVideoExport = async () => {
    if (!videoUrl) return;
    setError(null);
    setDoneMessage(null);
    setIsExporting(true);
    setProgress({ progress: 1, statusText: 'Preparing offscreen canvas...' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await exportBurnedInVideo({
        videoUrl,
        segments,
        style,
        aspectRatio,
        fitMode,
        resolutionScale: resolution,
        formatPreference: formatPref,
        onProgress: setProgress,
        abortSignal: controller.signal,
      });

      const filename = `${baseName}-captioned.${result.extension}`;
      const saved = await saveBlobWithPicker(
        result.blob,
        filename,
        result.mimeType,
        (msg) => setProgress({ progress: 100, statusText: msg })
      );
      if (saved.status === 'saved') {
        setDoneMessage(saved.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsExporting(false);
      abortRef.current = null;
    }
  };

  const handleSubtitleExport = async (filename: string, content: string) => {
    setError(null);
    setDoneMessage(null);
    try {
      const saved = await downloadTextFile(filename, content);
      if (saved.status === 'saved') {
        setDoneMessage(saved.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save subtitle file.');
    }
  };

  const handleClose = () => {
    if (isExporting) {
      abortRef.current?.abort();
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Captions and Video"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white">Export Captions & Video</h3>
            <p className="text-[11px] text-zinc-400">
              100% client-side render — nothing leaves your device
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-xs">
          {/* Video Burn-in Export */}
          <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-violet-400" />
                <span className="font-semibold text-white">Burned-In Video</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-0.5 bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => setFormatPref('mp4')}
                    className={`px-2 py-0.5 rounded ${
                      formatPref !== 'webm' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
                    }`}
                  >
                    MP4
                  </button>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => setFormatPref('webm')}
                    className={`px-2 py-0.5 rounded ${
                      formatPref === 'webm' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
                    }`}
                  >
                    WebM
                  </button>
                </div>
                <div className="flex items-center gap-0.5 bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => setResolution(720)}
                    className={`px-2 py-0.5 rounded ${
                      resolution === 720 ? 'bg-violet-600 text-white' : 'text-zinc-400'
                    }`}
                  >
                    720p
                  </button>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => setResolution(1080)}
                    className={`px-2 py-0.5 rounded ${
                      resolution === 1080 ? 'bg-violet-600 text-white' : 'text-zinc-400'
                    }`}
                  >
                    1080p
                  </button>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-zinc-400">
              Exports a standard H.264/AAC <strong>.mp4</strong> (plays on Windows, Android, iPhone,
              WhatsApp &amp; Reels) with <strong className="text-zinc-200">{style.name}</strong>{' '}
              baked in.
            </p>

            {isExporting ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-violet-300 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {progress.statusText}
                  </span>
                  <span className="font-mono text-zinc-300">{progress.progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-zinc-950 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all"
                    style={{ width: `${progress.progress}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="w-full py-1.5 rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-800 transition"
                >
                  Cancel Render
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!videoUrl || segments.length === 0}
                onClick={handleVideoExport}
                className="w-full py-2.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                Render & Download Video
              </button>
            )}

            {doneMessage && (
              <div className="flex items-center gap-1.5 text-emerald-400 text-[11px]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{doneMessage}</span>
              </div>
            )}

            {error && <div className="text-rose-400 text-[11px]">{error}</div>}
          </div>

          {/* Subtitle File Exports */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
              Instant Subtitle Files
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() =>
                  handleSubtitleExport(`${baseName}.srt`, exportSrt(segments, style.uppercase))
                }
                className="py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium flex flex-col items-center gap-1 transition"
              >
                <FileText className="w-4 h-4 text-emerald-400" />
                <span>.SRT</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleSubtitleExport(`${baseName}.vtt`, exportVtt(segments, style.uppercase))
                }
                className="py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium flex flex-col items-center gap-1 transition"
              >
                <FileText className="w-4 h-4 text-sky-400" />
                <span>.VTT</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const dims = getTargetDimensions(aspectRatio, 1080, 1920, 1080);
                  handleSubtitleExport(
                    `${baseName}.ass`,
                    exportAss(segments, style, dims.width, dims.height)
                  );
                }}
                className="py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium flex flex-col items-center gap-1 transition"
              >
                <FileCode2 className="w-4 h-4 text-amber-400" />
                <span>.ASS (Styled)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
