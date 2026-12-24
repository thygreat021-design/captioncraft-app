import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  Film,
  Maximize2,
  Pause,
  Play,
  UploadCloud,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AspectRatio,
  CaptionSegment,
  CaptionStyle,
  VideoFitMode,
} from '../types/captions';
import {
  drawCaptionOverlay,
  drawVideoFrame,
  getTargetDimensions,
} from '../utils/captionRenderer';
import { formatTimeShort } from '../utils/captionParser';

interface VideoStageProps {
  videoUrl: string | null;
  segments: CaptionSegment[];
  style: CaptionStyle;
  aspectRatio: AspectRatio;
  fitMode: VideoFitMode;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isTapSyncing: boolean;
  onAspectRatioChange: (ar: AspectRatio) => void;
  onFitModeChange: (fm: VideoFitMode) => void;
  onVideoElementReady: (video: HTMLVideoElement | null) => void;
  onTimeUpdate: (time: number) => void;
  onDurationChange: (dur: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onUploadFile: (file: File) => void;
  onLoadDemo: () => void;
}

const ASPECT_OPTIONS: AspectRatio[] = ['9:16', '1:1', '16:9', 'original'];

export const VideoStage: React.FC<VideoStageProps> = ({
  videoUrl,
  segments,
  style,
  aspectRatio,
  fitMode,
  currentTime,
  duration,
  isPlaying,
  isTapSyncing,
  onAspectRatioChange,
  onFitModeChange,
  onVideoElementReady,
  onTimeUpdate,
  onDurationChange,
  onPlayStateChange,
  onUploadFile,
  onLoadDemo,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Reload video element ONLY when videoUrl changes
  useEffect(() => {
    if (videoRef.current && videoUrl) {
      videoRef.current.load();
    }
  }, [videoUrl]);

  // Register video element ref
  useEffect(() => {
    onVideoElementReady(videoRef.current);
    return () => onVideoElementReady(null);
  }, [videoUrl, onVideoElementReady]);

  // Real-time 60fps Canvas render loop
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas) {
        const dims = getTargetDimensions(
          aspectRatio,
          video.videoWidth || 1080,
          video.videoHeight || 1920,
          720
        );
        if (canvas.width !== dims.width || canvas.height !== dims.height) {
          canvas.width = dims.width;
          canvas.height = dims.height;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawVideoFrame(ctx, video, canvas.width, canvas.height, fitMode);
          drawCaptionOverlay(
            ctx,
            segments,
            style,
            video.currentTime,
            canvas.width,
            canvas.height
          );
        }

        if (!video.paused && !video.ended) {
          onTimeUpdate(video.currentTime);
        }
      }
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [segments, style, aspectRatio, fitMode, onTimeUpdate]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const handleScrub = (val: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = val;
    onTimeUpdate(val);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('video/') || file.type.startsWith('audio/'))) {
      onUploadFile(file);
    }
  };

  return (
    <div
      className="flex flex-col h-full min-h-0 bg-zinc-950/60"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Top Toolbar (horizontally swipeable on mobile) */}
      <div className="px-3 sm:px-4 py-2 border-b border-zinc-800/80 flex items-center justify-between gap-2 shrink-0 touch-scroll-x no-scrollbar">
        <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 text-[11px] shrink-0">
          {ASPECT_OPTIONS.map((ar) => (
            <button
              key={ar}
              type="button"
              onClick={() => onAspectRatioChange(ar)}
              className={`px-2.5 py-1 rounded-md font-medium capitalize transition whitespace-nowrap ${
                aspectRatio === ar
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {ar}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] shrink-0">
          <button
            type="button"
            onClick={() =>
              onFitModeChange(fitMode === 'cover' ? 'contain-blur' : 'cover')
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:border-zinc-700 transition whitespace-nowrap"
            title="Switch between full crop or blurred backdrop"
          >
            <Maximize2 className="w-3 h-3 text-violet-400" />
            {fitMode === 'cover' ? 'Crop Fill' : 'Blur Backdrop'}
          </button>

          <button
            type="button"
            onClick={() => setShowSafeZones((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border transition whitespace-nowrap ${
              showSafeZones
                ? 'bg-violet-500/15 border-violet-500/60 text-violet-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Preview TikTok / Reels UI safe zones"
          >
            <Eye className="w-3 h-3" />
            Safe Zones
          </button>
        </div>
      </div>

      {/* Main Canvas Stage */}
      <div className="flex-1 min-h-[210px] lg:min-h-0 flex items-center justify-center p-2.5 sm:p-4 relative overflow-hidden">
        {isDragging && (
          <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-violet-500 bg-violet-950/50 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-violet-200">
            <UploadCloud className="w-10 h-10" />
            <span className="text-sm font-semibold">Drop video file to load</span>
          </div>
        )}

        {!videoUrl ? (
          <div className="max-w-sm w-full rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center mx-auto">
              <Film className="w-6 h-6 text-violet-400" />
            </div>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white">Drop a video or try Demo Clip</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Everything runs 100% locally in your browser. Zero uploads, zero servers, zero cost.
              </p>
            </div>
            <button
              type="button"
              onClick={onLoadDemo}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition"
            >
              Load Instant Demo Clip
            </button>
          </div>
        ) : (
          <div className="relative flex items-center justify-center h-full w-full">
            <video
              ref={videoRef}
              src={videoUrl}
              muted={muted}
              playsInline
              preload="auto"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  onDurationChange(v.duration);
                } else {
                  onDurationChange(9);
                }
              }}
              onDurationChange={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) {
                  onDurationChange(d);
                }
              }}
              onPlay={() => onPlayStateChange(true)}
              onPause={() => onPlayStateChange(false)}
              onEnded={() => onPlayStateChange(false)}
              className="fixed w-px h-px opacity-0 pointer-events-none"
            />

            <div className="relative max-h-full max-w-full flex items-center justify-center shadow-2xl shadow-black/80 rounded-xl overflow-hidden border border-zinc-800/80 bg-black">
              <canvas
                ref={canvasRef}
                onClick={togglePlay}
                className="max-h-[34vh] lg:max-h-[calc(100vh-14rem)] max-w-full w-auto h-auto object-contain cursor-pointer block"
              />

              {showSafeZones && (
                <div className="pointer-events-none absolute inset-0 border-2 border-dashed border-amber-400/40">
                  <div className="absolute top-3 left-3 right-3 h-10 rounded bg-amber-400/10 border border-amber-400/20 flex items-center justify-center text-[10px] text-amber-300/80">
                    Top UI Safe Area
                  </div>
                  <div className="absolute right-2 bottom-20 w-10 h-44 rounded bg-rose-400/10 border border-rose-400/25 flex items-center justify-center text-[9px] text-rose-300/80 [writing-mode:vertical-rl]">
                    Reels Icons
                  </div>
                  <div className="absolute left-3 right-14 bottom-3 h-14 rounded bg-rose-400/10 border border-rose-400/25 flex items-center justify-center text-[10px] text-rose-300/80">
                    Caption / Username Zone
                  </div>
                </div>
              )}

              {isTapSyncing && (
                <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-violet-600/90 text-white text-[11px] font-semibold shadow-lg">
                  Tap SPACE on each word
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Transport Scrubber */}
      <div className="px-4 py-3 border-t border-zinc-800/80 bg-zinc-950/90 flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!videoUrl}
          className="w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-white disabled:opacity-40 transition shrink-0"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <span className="text-[11px] font-mono text-zinc-400 w-12 text-right shrink-0">
          {formatTimeShort(currentTime)}
        </span>

        <input
          type="range"
          min={0}
          max={Math.max(0.1, duration)}
          step={0.02}
          value={Math.min(currentTime, duration || 0)}
          disabled={!videoUrl}
          onChange={(e) => handleScrub(Number(e.target.value))}
          className="flex-1"
        />

        <span className="text-[11px] font-mono text-zinc-500 w-12 shrink-0">
          {formatTimeShort(duration)}
        </span>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-300 transition shrink-0"
          title={muted ? 'Unmute preview' : 'Mute preview'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
