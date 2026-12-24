import React, { useRef } from 'react';
import { Download, Film, ShieldCheck, Sparkles, Upload } from 'lucide-react';

interface HeaderBarProps {
  videoName: string | null;
  isDemoLoading: boolean;
  onUploadVideo: (file: File) => void;
  onLoadDemo: () => void;
  onOpenExport: () => void;
  hasCaptions: boolean;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  videoName,
  isDemoLoading,
  onUploadVideo,
  onLoadDemo,
  onOpenExport,
  hasCaptions,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/95 backdrop-blur px-3 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2 shrink-0 min-h-[3.5rem]">
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-violet-500/20 shrink-0">
          <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold tracking-tight text-sm sm:text-base text-white">
            CaptionCraft
          </span>
          <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <ShieldCheck className="w-3 h-3" />
            100% Client-Side • $0 Free
          </span>
          {videoName && (
            <span className="hidden lg:inline-block text-xs text-zinc-400 truncate max-w-[200px] border-l border-zinc-800 pl-2.5">
              {videoName}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 touch-scroll-x no-scrollbar shrink">
        <input
          ref={inputRef}
          type="file"
          accept="video/*,audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadVideo(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={onLoadDemo}
          disabled={isDemoLoading}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 transition disabled:opacity-50 shrink-0"
          title="Load Demo Clip"
        >
          <Film className="w-3.5 h-3.5 text-violet-400" />
          <span className="hidden sm:inline">{isDemoLoading ? 'Preparing...' : 'Demo Clip'}</span>
        </button>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-700/80 transition shrink-0"
        >
          <Upload className="w-3.5 h-3.5 text-zinc-300" />
          <span className="sm:hidden">Upload</span>
          <span className="hidden sm:inline">Upload Video</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          disabled={!hasCaptions}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white shadow-md shadow-violet-600/20 transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
