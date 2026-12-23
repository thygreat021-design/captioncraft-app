/**
 * Decodes an uploaded video or audio File into a 16kHz mono Float32Array
 * suitable for in-browser Whisper transcription, with zero server calls.
 */
export async function extractMono16kAudio(file: File): Promise<Float32Array> {
  const arrayBuffer = await file.arrayBuffer();
  const audioCtx = new AudioContext();

  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const targetSampleRate = 16000;
    const totalSamples = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));

    const offlineCtx = new OfflineAudioContext(1, totalSamples, targetSampleRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await audioCtx.close().catch(() => {});
  }
}
