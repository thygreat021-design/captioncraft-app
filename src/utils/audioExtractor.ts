/**
 * Decodes an uploaded video or audio File into a 16kHz mono Float32Array
 * using minimal peak RAM (critical on Android WebView to avoid OOM force-close).
 */
export async function extractMono16kAudio(file: File): Promise<Float32Array> {
  const isAndroid = /Android/i.test(navigator.userAgent || '');
  const maxBytes = isAndroid ? 220 * 1024 * 1024 : 800 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      `Video file is too large (${Math.round(file.size / 1024 / 1024)}MB) for on-device decoding. Trim or compress it under ${Math.round(maxBytes / 1024 / 1024)}MB.`
    );
  }

  const targetSampleRate = 16000;
  let audioCtx: AudioContext | null = null;
  let arrayBuffer: ArrayBuffer | null = await file.arrayBuffer();

  try {
    // Request 16kHz directly so mobile OS decodes straight to low-RAM PCM when supported
    try {
      audioCtx = new AudioContext({ sampleRate: targetSampleRate });
    } catch {
      audioCtx = new AudioContext();
    }

    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    // Release raw compressed video bytes immediately to free RAM
    arrayBuffer = null;

    const channels = decoded.numberOfChannels;
    const srcLen = decoded.length;

    // Fast zero-copy path when already 16kHz mono
    if (decoded.sampleRate === targetSampleRate && channels === 1) {
      return new Float32Array(decoded.getChannelData(0));
    }

    // Fast low-RAM mixdown path when already 16kHz multi-channel (skip OfflineAudioContext)
    if (decoded.sampleRate === targetSampleRate && channels > 1) {
      const mono = new Float32Array(srcLen);
      const scale = 1 / channels;
      for (let ch = 0; ch < channels; ch++) {
        const data = decoded.getChannelData(ch);
        for (let i = 0; i < srcLen; i++) {
          mono[i] += data[i] * scale;
        }
      }
      return mono;
    }

    // Fallback: resample via lightweight linear interpolation (far less peak RAM than OfflineAudioContext)
    const outLen = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));
    const mono = new Float32Array(outLen);
    const ratio = decoded.sampleRate / targetSampleRate;
    const scale = 1 / Math.max(1, channels);

    for (let ch = 0; ch < channels; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < outLen; i++) {
        const pos = i * ratio;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const s0 = data[idx] ?? 0;
        const s1 = data[idx + 1] ?? s0;
        mono[i] += (s0 + (s1 - s0) * frac) * scale;
      }
    }

    return mono;
  } finally {
    arrayBuffer = null;
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
  }
}
