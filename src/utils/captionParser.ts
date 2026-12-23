import { CaptionSegment, CaptionStyle, WordToken } from '../types/captions';

let uidCounter = 0;
export function nextId(prefix = 'w'): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

/**
 * Regroups flat word tokens into timed caption segments based on max words per line,
 * punctuation boundaries, and silence gaps.
 */
export function regroupWordsToSegments(
  words: WordToken[],
  maxWordsPerLine = 3,
  maxGapSeconds = 0.65
): CaptionSegment[] {
  if (!words.length) return [];

  const sorted = [...words]
    .filter((w) => w.text.trim().length > 0)
    .sort((a, b) => a.start - b.start);

  const segments: CaptionSegment[] = [];
  let bucket: WordToken[] = [];

  const flush = () => {
    if (!bucket.length) return;
    segments.push({
      id: `seg-${bucket[0].id}`,
      words: bucket,
      start: bucket[0].start,
      end: bucket[bucket.length - 1].end,
    });
    bucket = [];
  };

  for (let i = 0; i < sorted.length; i++) {
    const word = sorted[i];
    const prev = bucket[bucket.length - 1];

    if (prev) {
      const gap = word.start - prev.end;
      const prevEndsSentence = /[.!?]$/.test(prev.text.trim());
      if (bucket.length >= maxWordsPerLine || gap > maxGapSeconds || prevEndsSentence) {
        flush();
      }
    }

    bucket.push(word);
  }
  flush();

  return segments;
}

/**
 * Distributes pasted plain text across a video duration into word tokens,
 * weighted lightly by word length so pacing feels natural.
 */
export function scriptToTimedWords(
  script: string,
  totalDuration: number,
  startOffset = 0.15
): WordToken[] {
  const rawWords = script
    .replace(/\r?\n/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  if (!rawWords.length) return [];

  const usableDuration = Math.max(1.5, totalDuration - startOffset - 0.15);
  const weights = rawWords.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9]/g, '').length) + 1.5);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = startOffset;
  return rawWords.map((text, idx) => {
    const slice = (weights[idx] / totalWeight) * usableDuration;
    const start = Number(cursor.toFixed(3));
    const end = Number((cursor + slice).toFixed(3));
    cursor += slice;
    return {
      id: nextId('txt'),
      text,
      start,
      end: Math.max(start + 0.12, end),
    };
  });
}

function parseTimestampToSeconds(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return Number(cleaned) || 0;
}

/**
 * Parses SRT or WebVTT subtitle files into evenly split word tokens per cue.
 */
export function parseSrtOrVtt(content: string): WordToken[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/i, '').trim();
  const blocks = normalized.split(/\n{2,}/);
  const tokens: WordToken[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) continue;

    const timingLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingLineIdx === -1) continue;

    const [startRaw, endRaw] = lines[timingLineIdx].split('-->');
    const start = parseTimestampToSeconds(startRaw);
    const end = Math.max(start + 0.2, parseTimestampToSeconds(endRaw.split(/\s+/)[0]));

    const textLines = lines.slice(timingLineIdx + 1).join(' ');
    const stripped = textLines.replace(/<[^>]+>/g, '').trim();
    const words = stripped.split(/\s+/).filter(Boolean);
    if (!words.length) continue;

    const step = (end - start) / words.length;
    words.forEach((word, i) => {
      tokens.push({
        id: nextId('sub'),
        text: word,
        start: Number((start + i * step).toFixed(3)),
        end: Number((start + (i + 1) * step).toFixed(3)),
      });
    });
  }

  return tokens;
}

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(sec: number): string {
  return formatSrtTime(sec).replace(',', '.');
}

function formatAssTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.min(99, Math.round((safe - Math.floor(safe)) * 100));
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function hexToAssColor(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = clean.slice(0, 2);
    const g = clean.slice(2, 4);
    const b = clean.slice(4, 6);
    return `&H00${b}${g}${r}`.toUpperCase();
  }
  return '&H00FFFFFF';
}

export function exportSrt(segments: CaptionSegment[], uppercase = false): string {
  return segments
    .map((seg, idx) => {
      const text = seg.words.map((w) => w.text).join(' ');
      const out = uppercase ? text.toUpperCase() : text;
      return `${idx + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${out}`;
    })
    .join('\n\n');
}

export function exportVtt(segments: CaptionSegment[], uppercase = false): string {
  const body = segments
    .map((seg) => {
      const text = seg.words.map((w) => w.text).join(' ');
      const out = uppercase ? text.toUpperCase() : text;
      return `${formatVttTime(seg.start)} --> ${formatVttTime(seg.end)}\n${out}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}`;
}

export function exportAss(
  segments: CaptionSegment[],
  style: CaptionStyle,
  playResX = 1080,
  playResY = 1920
): string {
  const fontName = style.fontFamily.split(',')[0].replace(/["']/g, '').trim() || 'Arial';
  const primary = hexToAssColor(style.activeColor);
  const secondary = hexToAssColor(style.textColor);
  const outline = hexToAssColor(style.strokeColor);
  const marginV = Math.round(((100 - style.positionY) / 100) * playResY);

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${playResX}
PlayResY: ${playResY}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${Math.round(style.fontSize)},${primary},${secondary},${outline},&H80000000,${style.fontWeight >= 700 ? -1 : 0},0,0,0,100,100,${style.letterSpacing},0,1,${Math.max(1, Math.round(style.strokeWidth / 2))},${Math.round(style.shadowOffsetY / 2)},2,40,40,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const events = segments.map((seg) => {
    const karaokeWords = seg.words
      .map((w) => {
        const cs = Math.max(5, Math.round((w.end - w.start) * 100));
        const txt = style.uppercase ? w.text.toUpperCase() : w.text;
        return `{\\kf${cs}}${txt}`;
      })
      .join(' ');
    return `Dialogue: 0,${formatAssTime(seg.start)},${formatAssTime(seg.end)},Default,,0,0,0,,${karaokeWords}`;
  });

  return `${header}\n${events.join('\n')}`;
}

export function formatTimeShort(seconds: number): string {
  if (!Number.isFinite(seconds) || Number.isNaN(seconds)) {
    return '0:00.0';
  }
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}
