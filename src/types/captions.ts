export type CaptionTemplateId =
  | 'hormozi'
  | 'karaoke-pill'
  | 'neon-glow'
  | 'minimal-clean'
  | 'mrbeast'
  | 'boxed-doc'
  | 'typewriter'
  | 'gradient-viral'
  | 'handwritten'
  | 'cursive-elegance'
  | 'marker-sketch'
  | 'luxury-serif'
  | 'retro-brush'
  | 'cinematic-gold'
  | 'giant-bubble'
  | 'gothic-ornate'
  | 'signature-flow'
  | 'airy-script'
  | 'groovy-bubble'
  | 'tribal-wave'
  | 'playful-hand'
  | 'great-vibes-gold'
  | 'playwrite-guides-gold'
  | 'custom';

export type CaptionAnimation =
  | 'pop'
  | 'bounce'
  | 'zoom-in'
  | 'zoom-out'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'fade'
  | 'blur-in'
  | 'tilt-pop'
  | 'shake'
  | 'wave'
  | 'glitch'
  | 'typewriter'
  | 'none';

export type HighlightBlendMode =
  | 'source-over'
  | 'overlay'
  | 'screen'
  | 'multiply'
  | 'color-dodge'
  | 'soft-light'
  | 'difference';

export type AspectRatio = 'original' | '9:16' | '1:1' | '16:9';
export type VideoFitMode = 'cover' | 'contain-blur';

export interface WordToken {
  id: string;
  text: string;
  start: number;
  end: number;
}

export interface CaptionSegment {
  id: string;
  words: WordToken[];
  start: number;
  end: number;
}

export interface CaptionStyle {
  templateId: CaptionTemplateId;
  name: string;
  fontFamily: string;
  fontWeight: number;
  fontSize: number; // relative base size at 1080px width (e.g. 54)
  textColor: string;
  activeColor: string;
  activeBgColor: string; // pill behind active word (transparent if unused)
  boxColor: string; // backdrop behind whole caption block
  boxOpacity: number; // 0 to 1
  strokeColor: string;
  strokeWidth: number; // 0 to 16
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
  positionY: number; // 10 to 90 (% from top)
  maxWordsPerLine: number; // 1 to 8
  uppercase: boolean;
  animation: CaptionAnimation;
  letterSpacing: number;
  borderRadius: number;
  paddingX: number;
  paddingY: number;
  activeScale: number; // e.g., 1.14
  gradientColors?: [string, string];
  glowIntensity: number; // 0 to 30
  showInactiveWords: boolean;
  highlightBlendMode?: HighlightBlendMode;
  innerGloss?: boolean;
}

export interface CustomPreset {
  id: string;
  name: string;
  style: CaptionStyle;
  createdAt: number;
}

export interface TranscriptionProgress {
  status: 'idle' | 'loading-model' | 'extracting-audio' | 'transcribing' | 'done' | 'error';
  progress: number; // 0..100
  message: string;
  backend?: 'webgpu' | 'wasm';
}
