import { pipeline, env } from '@huggingface/transformers';

// Run 100% client-side with browser Cache Storage (no custom backend needed)
env.allowLocalModels = false;
env.useBrowserCache = true;

// Avoid SharedArrayBuffer / proxy double-buffering crashes on static hosts & Android WebView
if (env.backends?.onnx?.wasm) {
  if (!self.crossOriginIsolated) {
    env.backends.onnx.wasm.numThreads = 1;
  }
  env.backends.onnx.wasm.proxy = false;
}

type WorkerRequest =
  | {
      type: 'preload';
      modelId: string;
    }
  | {
      type: 'transcribe';
      audio: Float32Array;
      modelId: string;
      language?: string;
    };

interface RawChunk {
  text: string;
  timestamp: [number | null, number | null];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedPipeline: any = null;
let cachedModelKey = '';

async function detectDevice(): Promise<'webgpu' | 'wasm'> {
  // Android WebView WebGPU/Vulkan drivers frequently SIGSEGV/force-close on ONNX shaders; use safe WASM instead
  const ua = typeof self.navigator?.userAgent === 'string' ? self.navigator.userAgent : '';
  if (/Android/i.test(ua)) {
    return 'wasm';
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nav = self.navigator as any;
    if (nav && nav.gpu) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {
    // Fallback to WASM
  }
  return 'wasm';
}

/**
 * Refines chunk-level [start, end] timestamps using the 16kHz audio RMS energy envelope
 * so leading/trailing silence is trimmed and fast speech bursts align tightly.
 */
function alignWordsWithAudioEnergy(
  audio: Float32Array,
  chunkStart: number,
  chunkEnd: number,
  words: string[]
): Array<{ text: string; start: number; end: number }> {
  const sr = 16000;
  const sIdx = Math.max(0, Math.floor(chunkStart * sr));
  const eIdx = Math.min(audio.length, Math.ceil(chunkEnd * sr));
  const sliceLen = eIdx - sIdx;

  let activeStart = chunkStart;
  let activeEnd = chunkEnd;

  // Trim leading/trailing silence in 20ms frames
  if (sliceLen > sr * 0.15) {
    const frameSize = 320; // 20ms at 16kHz
    const numFrames = Math.floor(sliceLen / frameSize);
    const rms: number[] = [];
    let maxRms = 0;

    for (let f = 0; f < numFrames; f++) {
      let sum = 0;
      const base = sIdx + f * frameSize;
      for (let j = 0; j < frameSize; j++) {
        const v = audio[base + j];
        sum += v * v;
      }
      const val = Math.sqrt(sum / frameSize);
      rms.push(val);
      if (val > maxRms) maxRms = val;
    }

    const threshold = maxRms * 0.12;
    let firstActive = 0;
    let lastActive = numFrames - 1;
    while (firstActive < numFrames - 1 && rms[firstActive] < threshold) firstActive++;
    while (lastActive > firstActive && rms[lastActive] < threshold) lastActive--;

    activeStart = chunkStart + (firstActive * frameSize) / sr;
    activeEnd = Math.max(activeStart + 0.12 * words.length, chunkStart + ((lastActive + 1) * frameSize) / sr);
  }

  const totalDur = Math.max(0.1 * words.length, activeEnd - activeStart);
  const weights = words.map((p) => Math.max(1.2, p.replace(/[^a-zA-Z0-9]/g, '').length) + 0.8);
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = activeStart;
  return words.map((p, idx) => {
    const slice = (weights[idx] / totalWeight) * totalDur;
    const out = {
      text: p,
      start: Number(cursor.toFixed(3)),
      end: Number((cursor + slice).toFixed(3)),
    };
    cursor += slice;
    return out;
  });
}

/**
 * Trims leading and trailing silence from 16kHz mono audio so Whisper skips dead air.
 */
function trimSilenceBounds(audio: Float32Array): {
  trimmed: Float32Array;
  offsetSec: number;
} {
  const sr = 16000;
  const frameSize = 1600; // 100ms
  const totalFrames = Math.floor(audio.length / frameSize);
  if (totalFrames < 4) return { trimmed: audio, offsetSec: 0 };

  let maxRms = 0;
  const frameRms = new Float32Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) {
    let sum = 0;
    const base = f * frameSize;
    for (let i = 0; i < frameSize; i++) {
      const v = audio[base + i];
      sum += v * v;
    }
    const r = Math.sqrt(sum / frameSize);
    frameRms[f] = r;
    if (r > maxRms) maxRms = r;
  }

  if (maxRms <= 1e-4) return { trimmed: audio, offsetSec: 0 };

  const threshold = maxRms * 0.04;
  let first = 0;
  let last = totalFrames - 1;
  while (first < totalFrames - 1 && frameRms[first] < threshold) first++;
  while (last > first && frameRms[last] < threshold) last--;

  // Keep 150ms padding around active speech
  const startSample = Math.max(0, first * frameSize - Math.round(sr * 0.15));
  const endSample = Math.min(audio.length, (last + 1) * frameSize + Math.round(sr * 0.15));

  if (startSample === 0 && endSample === audio.length) {
    return { trimmed: audio, offsetSec: 0 };
  }

  return {
    trimmed: audio.slice(startSample, endSample),
    offsetSec: startSample / sr,
  };
}

/**
 * Splits 16kHz audio into natural 8-15s windows at quiet pauses so Whisper
 * never stops early around ~18-24s and never cuts mid-word.
 */
function buildNaturalWindows(audio: Float32Array): Array<{ startSec: number; endSec: number }> {
  const sr = 16000;
  const totalSec = audio.length / sr;
  if (totalSec <= 15) {
    return [{ startSec: 0, endSec: totalSec }];
  }

  const frameSize = 800; // 50ms
  const totalFrames = Math.floor(audio.length / frameSize);
  const frameRms = new Float32Array(totalFrames);

  for (let f = 0; f < totalFrames; f++) {
    let sum = 0;
    const base = f * frameSize;
    for (let i = 0; i < frameSize; i++) {
      const v = audio[base + i];
      sum += v * v;
    }
    frameRms[f] = Math.sqrt(sum / frameSize);
  }

  const windows: Array<{ startSec: number; endSec: number }> = [];
  let cursorSec = 0;

  while (cursorSec < totalSec - 0.1) {
    const remaining = totalSec - cursorSec;
    const isFirst = windows.length === 0;
    const maxSingle = isFirst ? 6 : 11;
    if (remaining <= maxSingle) {
      windows.push({ startSec: cursorSec, endSec: totalSec });
      break;
    }

    // First window is short (3.5-5.5s) for rapid first captions; next windows are 6-10s
    const searchMin = isFirst ? 3.5 : 6;
    const searchMax = isFirst ? 5.5 : 10;
    const minFrame = Math.min(totalFrames - 1, Math.floor(((cursorSec + searchMin) * sr) / frameSize));
    const maxFrame = Math.min(totalFrames - 1, Math.floor(((cursorSec + searchMax) * sr) / frameSize));

    let bestFrame = maxFrame;
    let lowestRms = Infinity;
    for (let f = minFrame; f <= maxFrame; f++) {
      if (frameRms[f] < lowestRms) {
        lowestRms = frameRms[f];
        bestFrame = f;
      }
    }

    const splitSec = Math.min(totalSec, (bestFrame * frameSize) / sr);
    if (splitSec <= cursorSec + 1) {
      const forcedEnd = Math.min(totalSec, cursorSec + 12);
      windows.push({ startSec: cursorSec, endSec: forcedEnd });
      cursorSec = forcedEnd;
    } else {
      windows.push({ startSec: cursorSec, endSec: splitSec });
      cursorSec = splitSec;
    }
  }

  return windows;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { type, modelId } = event.data;
  if (type !== 'transcribe' && type !== 'preload') return;

  try {
    let device = await detectDevice();
    let modelKey = `${modelId}::${device}`;

    const loadModel = async (
      targetDevice: 'webgpu' | 'wasm',
      overrideDtype?: 'q4' | 'q8' | 'fp32'
    ) => {
      // q8 is actually ~39MB total for whisper-tiny.en (vs ~91MB for q4!) -> faster & lower RAM
      const dtype = overrideDtype ?? 'q8';
      self.postMessage({
        type: 'status',
        status: 'loading-model',
        progress: 5,
        backend: targetDevice,
        message: `Loading ${modelId.split('/').pop()} (${targetDevice.toUpperCase()} ${dtype})...`,
      });

      return pipeline('automatic-speech-recognition', modelId, {
        device: targetDevice,
        dtype,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        progress_callback: (info: any) => {
          if (info && typeof info.progress === 'number') {
            self.postMessage({
              type: 'status',
              status: 'loading-model',
              progress: Math.min(85, Math.round(info.progress)),
              backend: targetDevice,
              message: info.file
                ? `Caching AI model (${info.file}): ${Math.round(info.progress)}%`
                : `Caching AI model: ${Math.round(info.progress)}%`,
            });
          }
        },
      });
    };

    if (!cachedPipeline || cachedModelKey !== modelKey) {
      // Dispose previous model before allocating a new one so two models never sit in RAM together
      if (cachedPipeline && typeof cachedPipeline.dispose === 'function') {
        try {
          await cachedPipeline.dispose();
        } catch {
          // Ignore dispose errors
        }
        cachedPipeline = null;
        cachedModelKey = '';
      }

      try {
        cachedPipeline = await loadModel(device);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (msg.toLowerCase().includes('failed to fetch')) {
          // Retry via Hugging Face mirror in case huggingface.co is blocked on the user's network
          env.remoteHost = 'https://hf-mirror.com/';
          try {
            cachedPipeline = await loadModel(device);
          } catch (mirrorErr) {
            if (device === 'webgpu') {
              device = 'wasm';
              modelKey = `${modelId}::wasm`;
              cachedPipeline = await loadModel('wasm');
            } else {
              throw mirrorErr;
            }
          }
        } else if (device === 'webgpu') {
          device = 'wasm';
          modelKey = `${modelId}::wasm`;
          cachedPipeline = await loadModel('wasm');
        } else {
          throw firstErr;
        }
      }
      cachedModelKey = modelKey;
    }

    if (type === 'preload') {
      self.postMessage({
        type: 'status',
        status: 'idle',
        progress: 100,
        backend: device,
        message: `AI ready (${device.toUpperCase()})`,
      });
      return;
    }

    const { audio, language } = event.data;

    self.postMessage({
      type: 'status',
      status: 'transcribing',
      progress: 88,
      backend: device,
      message: `Transcribing speech on-device (${device.toUpperCase()})...`,
    });

    const sr = 16000;
    const totalDuration = audio.length / sr;
    const windows = buildNaturalWindows(audio);
    const totalWindows = windows.length;

    const isEnglishOnly = modelId.endsWith('.en');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const options: Record<string, any> = {
      return_timestamps: true,
      do_sample: false,
      num_beams: 1,
      no_repeat_ngram_size: 3,
      max_new_tokens: 128,
    };

    if (!isEnglishOnly && language && language !== 'auto') {
      options.language = language;
      options.task = 'transcribe';
    }

    const fmt = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${m}:${String(s).padStart(2, '0')}`;
    };

    const allTokens: Array<{ text: string; start: number; end: number }> = [];

    for (let w = 0; w < totalWindows; w++) {
      const { startSec: winStartSec, endSec: winEndSec } = windows[w];
      const sSample = Math.floor(winStartSec * sr);
      const eSample = Math.min(audio.length, Math.ceil(winEndSec * sr));

      const pct = Math.min(98, 50 + Math.round(((w + 0.2) / totalWindows) * 48));
      self.postMessage({
        type: 'status',
        status: 'transcribing',
        progress: pct,
        backend: device,
        message: `Transcribing ${fmt(winStartSec)} – ${fmt(winEndSec)} of ${fmt(totalDuration)} (${device.toUpperCase()})...`,
      });

      const windowSlice = audio.slice(sSample, eSample);
      const { trimmed, offsetSec: trimOffset } = trimSilenceBounds(windowSlice);

      // Skip silent windows
      let peak = 0;
      for (let k = 0; k < trimmed.length; k += 16) {
        const av = Math.abs(trimmed[k]);
        if (av > peak) peak = av;
      }
      if (peak < 0.0015 || trimmed.length < sr * 0.15) {
        continue;
      }

      try {
        const winOptions = {
          ...options,
          max_new_tokens: w === 0 ? 80 : 128,
        };
        const result = await cachedPipeline(trimmed, winOptions);
        const baseOffset = winStartSec + trimOffset;
        const chunks: RawChunk[] = Array.isArray(result?.chunks) ? result.chunks : [];

        for (let i = 0; i < chunks.length; i++) {
          const chunk = chunks[i];
          const text = (chunk.text || '').trim();
          if (!text) continue;

          const rawStart = chunk.timestamp?.[0];
          const rawEnd = chunk.timestamp?.[1];
          const fallbackStart =
            allTokens.length > 0 ? Math.max(baseOffset, allTokens[allTokens.length - 1].end) : baseOffset;
          const start =
            typeof rawStart === 'number'
              ? Math.min(winEndSec, baseOffset + rawStart)
              : fallbackStart;
          const nextChunkStart = chunks[i + 1]?.timestamp?.[0];
          const end =
            typeof rawEnd === 'number'
              ? Math.min(winEndSec, baseOffset + rawEnd)
              : typeof nextChunkStart === 'number'
                ? Math.min(winEndSec, baseOffset + nextChunkStart)
                : Math.min(winEndSec, start + 0.35);

          if (end <= start) continue;

          const parts = text.split(/\s+/).filter(Boolean);
          allTokens.push(...alignWordsWithAudioEnergy(audio, start, end, parts));
        }

        // Fallback if chunks empty for this window but plain text exists
        if (!chunks.length && typeof result?.text === 'string' && result.text.trim()) {
          const words = result.text.trim().split(/\s+/).filter(Boolean);
          const winDur = Math.max(0.5, trimmed.length / sr);
          allTokens.push(
            ...alignWordsWithAudioEnergy(audio, baseOffset, Math.min(winEndSec, baseOffset + winDur), words)
          );
        }

        self.postMessage({
          type: 'partial',
          tokens: [...allTokens],
          backend: device,
        });
      } catch (winErr) {
        console.warn(`Window ${w + 1}/${totalWindows} skipped:`, winErr);
      }
    }

    self.postMessage({
      type: 'result',
      tokens: allTokens,
      backend: device,
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'In-browser transcription failed.',
    });
  }
};
