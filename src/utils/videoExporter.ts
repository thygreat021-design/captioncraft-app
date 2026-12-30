import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { AspectRatio, CaptionSegment, CaptionStyle, VideoFitMode } from '../types/captions';
import { drawCaptionOverlay, drawVideoFrame, getTargetDimensions } from './captionRenderer';

export interface ExportProgress {
  progress: number; // 0..100
  statusText: string;
}

export interface ExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  mimeType: string;
}

export type ExportFormatPreference = 'auto' | 'mp4' | 'webm';

async function decodeAndNormalizeAudio(
  videoUrl: string,
  targetSampleRate = 48000
): Promise<AudioBuffer | null> {
  let arrayBuffer: ArrayBuffer | null = null;
  let audioCtx: AudioContext | null = null;
  try {
    const res = await fetch(videoUrl);
    arrayBuffer = await res.arrayBuffer();
    audioCtx = new AudioContext();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    arrayBuffer = null;
    if (decoded.sampleRate === targetSampleRate && decoded.numberOfChannels <= 2) {
      return decoded;
    }
    const channels = Math.min(2, Math.max(1, decoded.numberOfChannels));
    const totalSamples = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));
    const offline = new OfflineAudioContext(channels, totalSamples, targetSampleRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    return await offline.startRendering();
  } catch {
    return null;
  } finally {
    arrayBuffer = null;
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
  }
}

async function pickSupportedAvcCodec(
  width: number,
  height: number,
  bitrate: number
): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  const candidates = [
    'avc1.42002a', // Baseline Level 4.2 (supports 1080x1920)
    'avc1.4d002a', // Main Level 4.2
    'avc1.64002a', // High Level 4.2
    'avc1.42001f', // Baseline Level 3.1
    'avc1.42E01E', // Baseline Level 3.0
  ];

  for (const codec of candidates) {
    try {
      const check = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: 30,
      });
      if (check.supported) return codec;
    } catch {
      // Try next profile
    }
  }
  return null;
}

async function isAacSupported(sampleRate: number, numberOfChannels: number): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const check = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels,
      bitrate: 128_000,
    });
    return Boolean(check.supported);
  } catch {
    return false;
  }
}

function waitForDecodedFrame(video: HTMLVideoElement, timeoutMs = 2500): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      window.clearTimeout(timer);
      resolve(ok);
    };

    const onReady = () => {
      if (!video.seeking && video.readyState >= 2) {
        finish(true);
      }
    };

    const onSeeked = () => {
      if (video.readyState >= 2) {
        // Wait for the compositor frame callback on Android WebView so the texture is actually ready
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vAny = video as any;
        if (typeof vAny.requestVideoFrameCallback === 'function') {
          let rvfcDone = false;
          const rvfcFallback = window.setTimeout(() => {
            if (!rvfcDone) {
              rvfcDone = true;
              finish(video.readyState >= 2);
            }
          }, 120);
          vAny.requestVideoFrameCallback(() => {
            if (!rvfcDone) {
              rvfcDone = true;
              window.clearTimeout(rvfcFallback);
              finish(video.readyState >= 2);
            }
          });
        } else {
          finish(true);
        }
      } else {
        // Decoder fired seeked before HAVE_CURRENT_DATA; wait for loadeddata/canplay
        video.addEventListener('loadeddata', onReady);
        video.addEventListener('canplay', onReady);
      }
    };

    const timer = window.setTimeout(() => finish(video.readyState >= 2), timeoutMs);
    video.addEventListener('seeked', onSeeked, { once: true });
  });
}

async function seekVideoTo(video: HTMLVideoElement, time: number): Promise<boolean> {
  if (Math.abs(video.currentTime - time) < 0.008 && !video.seeking && video.readyState >= 2) {
    return true;
  }
  const waitPromise = waitForDecodedFrame(video, 2500);
  video.currentTime = time;
  return waitPromise;
}

/**
 * Primary exporter: WebCodecs (H.264 + AAC) + mp4-muxer (fastStart).
 * Encodes frame-by-frame deterministically so frames NEVER freeze and the
 * output .mp4 plays natively on Windows, Mac, Android, iOS, and social apps.
 */
async function exportWithWebCodecsMp4(params: {
  videoUrl: string;
  segments: CaptionSegment[];
  style: CaptionStyle;
  aspectRatio: AspectRatio;
  fitMode: VideoFitMode;
  resolutionScale: 720 | 1080;
  onProgress: (p: ExportProgress) => void;
  abortSignal?: AbortSignal;
}): Promise<ExportResult | null> {
  const {
    videoUrl,
    segments,
    style,
    aspectRatio,
    fitMode,
    resolutionScale,
    onProgress,
    abortSignal,
  } = params;

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  onProgress({ progress: 2, statusText: 'Analyzing video & audio...' });

  // Keep hidden container inside viewport bounds (NOT -9999px) so Android WebView composites video frames
  const hostContainer = document.createElement('div');
  hostContainer.style.cssText =
    'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.001;pointer-events:none;overflow:hidden;z-index:-1;';
  document.body.appendChild(hostContainer);

  const video = document.createElement('video');
  video.src = videoUrl;
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  hostContainer.appendChild(video);

  const cleanupDom = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    hostContainer.remove();
  };

  try {
    await new Promise<void>((resolve, reject) => {
      if (video.readyState >= 3) {
        resolve();
        return;
      }
      const onCanPlay = () => {
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('error', onErr);
        resolve();
      };
      const onErr = () => {
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('error', onErr);
        reject(new Error('Failed to load video for export.'));
      };
      video.addEventListener('canplay', onCanPlay);
      video.addEventListener('error', onErr);
      video.load();
    });

    const rawDims = getTargetDimensions(
      aspectRatio,
      video.videoWidth,
      video.videoHeight,
      resolutionScale
    );
    // Round to multiples of 16 for clean H.264 macroblock alignment on Android hardware encoders
    const width = Math.max(16, Math.floor(rawDims.width / 16) * 16);
    const height = Math.max(16, Math.floor(rawDims.height / 16) * 16);
    const bitrate = resolutionScale === 1080 ? 5_500_000 : 3_000_000;

    const avcCodec = await pickSupportedAvcCodec(width, height, bitrate);
    if (!avcCodec) {
      cleanupDom();
      return null;
    }

    const audioBuffer = await decodeAndNormalizeAudio(videoUrl, 48000);
    const audioChannels = audioBuffer ? Math.min(2, audioBuffer.numberOfChannels) : 0;
    const canEncodeAudio =
      audioBuffer !== null &&
      audioChannels > 0 &&
      (await isAacSupported(audioBuffer.sampleRate, audioChannels));

    // If video has audio but AAC AudioEncoder is unavailable, fall back to MediaRecorder
    if (audioBuffer && !canEncodeAudio) {
      cleanupDom();
      return null;
    }

    const fallbackDur = segments.length ? segments[segments.length - 1].end : 9;
    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : audioBuffer && audioBuffer.duration > 0
          ? audioBuffer.duration
          : Math.max(1, fallbackDur);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    hostContainer.appendChild(canvas);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      cleanupDom();
      return null;
    }

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      audio: canEncodeAudio && audioBuffer
        ? {
            codec: 'aac',
            numberOfChannels: audioChannels,
            sampleRate: audioBuffer.sampleRate,
          }
        : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderError: Error | null = null;

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error('VideoEncoder error');
      },
    });

    videoEncoder.configure({
      codec: avcCodec,
      width,
      height,
      bitrate,
      framerate: 30,
    });

    let audioEncoder: AudioEncoder | null = null;
    if (canEncodeAudio && audioBuffer) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (err) => {
          encoderError = err instanceof Error ? err : new Error('AudioEncoder error');
        },
      });
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioChannels,
        bitrate: 128_000,
      });
    }

    const fps = 30;
    const totalFrames = Math.max(1, Math.ceil(duration * fps));

    // Encode all video frames deterministically (never overwrite with black frame if decoder is busy)
    for (let i = 0; i < totalFrames; i++) {
      if (abortSignal?.aborted) {
        throw new Error('Export cancelled.');
      }
      if (encoderError) throw encoderError;

      const t = Math.min(Math.max(0, duration - 0.005), i / fps);
      await seekVideoTo(video, t);

      drawVideoFrame(ctx, video, width, height, fitMode, i > 0);
      drawCaptionOverlay(ctx, segments, style, t, width, height);

      while (videoEncoder.encodeQueueSize > 6) {
        await new Promise((r) => setTimeout(r, 12));
      }

      const timestampUs = Math.round((i / fps) * 1_000_000);
      const frame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: Math.round(1_000_000 / fps),
      });
      // 1-second GOP keyframes (every 30 frames) for smooth playback & seeking on Android/social apps
      videoEncoder.encode(frame, { keyFrame: i % 30 === 0 });
      frame.close();

      if (i % 4 === 0 || i === totalFrames - 1) {
        const pct = Math.min(88, 5 + Math.round(((i + 1) / totalFrames) * 83));
        onProgress({
          progress: pct,
          statusText: `Encoding MP4 frame ${i + 1} / ${totalFrames}`,
        });
      }
    }

    // Encode audio in clean 4096-sample planar chunks
    if (audioEncoder && audioBuffer) {
      onProgress({ progress: 90, statusText: 'Encoding AAC audio...' });
      const sr = audioBuffer.sampleRate;
      const totalSamples = audioBuffer.length;
      const chunkSamples = 4096;

      for (let offset = 0; offset < totalSamples; offset += chunkSamples) {
        if (abortSignal?.aborted) {
          throw new Error('Export cancelled.');
        }
        if (encoderError) throw encoderError;

        const frames = Math.min(chunkSamples, totalSamples - offset);
        const planar = new Float32Array(frames * audioChannels);
        for (let ch = 0; ch < audioChannels; ch++) {
          const channelSlice = audioBuffer.getChannelData(ch).subarray(offset, offset + frames);
          planar.set(channelSlice, ch * frames);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfChannels: audioChannels,
          numberOfFrames: frames,
          timestamp: Math.round((offset / sr) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();

        while (audioEncoder.encodeQueueSize > 16) {
          await new Promise((r) => setTimeout(r, 8));
        }
      }
    }

    onProgress({ progress: 96, statusText: 'Finalizing MP4 file...' });
    await videoEncoder.flush();
    videoEncoder.close();

    if (audioEncoder) {
      await audioEncoder.flush();
      audioEncoder.close();
    }

    muxer.finalize();
    cleanupDom();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    onProgress({ progress: 100, statusText: 'MP4 export complete!' });
    return {
      blob,
      extension: 'mp4',
      mimeType: 'video/mp4',
    };
  } catch (err) {
    cleanupDom();
    throw err;
  }
}

function pickMediaRecorderMimeType(
  preference: ExportFormatPreference = 'auto'
): { mimeType: string; extension: 'mp4' | 'webm' } {
  const webmCandidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  const mp4Candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
  ];

  const ordered =
    preference === 'mp4'
      ? [...mp4Candidates, ...webmCandidates]
      : [...webmCandidates, ...mp4Candidates];

  for (const c of ordered) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

/**
 * Fallback MediaRecorder exporter (used when WebM is explicitly requested or WebCodecs is unsupported).
 */
async function exportWithMediaRecorder(params: {
  videoUrl: string;
  segments: CaptionSegment[];
  style: CaptionStyle;
  aspectRatio: AspectRatio;
  fitMode: VideoFitMode;
  resolutionScale: 720 | 1080;
  formatPreference: ExportFormatPreference;
  onProgress: (p: ExportProgress) => void;
  abortSignal?: AbortSignal;
}): Promise<ExportResult> {
  const {
    videoUrl,
    segments,
    style,
    aspectRatio,
    fitMode,
    resolutionScale,
    formatPreference,
    onProgress,
    abortSignal,
  } = params;

  // Keep hidden container inside viewport bounds (NOT -9999px) so Android WebView composites video frames
  const hostContainer = document.createElement('div');
  hostContainer.style.cssText =
    'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.001;pointer-events:none;overflow:hidden;z-index:-1;';
  document.body.appendChild(hostContainer);

  const video = document.createElement('video');
  video.src = videoUrl;
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';
  hostContainer.appendChild(video);

  const cleanupDom = () => {
    video.pause();
    video.removeAttribute('src');
    video.load();
    hostContainer.remove();
  };

  try {
    await new Promise<void>((resolve, reject) => {
      if (video.readyState >= 3) {
        resolve();
        return;
      }
      const onCanPlay = () => {
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('error', onErr);
        resolve();
      };
      const onErr = () => {
        video.removeEventListener('canplay', onCanPlay);
        video.removeEventListener('error', onErr);
        reject(new Error('Failed to load video for export.'));
      };
      video.addEventListener('canplay', onCanPlay);
      video.addEventListener('error', onErr);
      video.load();
    });
  } catch (err) {
    cleanupDom();
    throw err;
  }

  const fallbackDur = segments.length ? segments[segments.length - 1].end : 9;
  const duration =
    Number.isFinite(video.duration) && video.duration > 0
      ? video.duration
      : Math.max(1, fallbackDur);

  const { width, height } = getTargetDimensions(
    aspectRatio,
    video.videoWidth,
    video.videoHeight,
    resolutionScale
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  hostContainer.appendChild(canvas);

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    cleanupDom();
    throw new Error('Canvas 2D context unavailable.');
  }

  drawVideoFrame(ctx, video, width, height, fitMode);
  drawCaptionOverlay(ctx, segments, style, 0, width, height);

  const canvasStream = canvas.captureStream(30);
  let audioCtx: AudioContext | null = null;

  try {
    audioCtx = new AudioContext();
    const source = audioCtx.createMediaElementSource(video);
    const dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);
    dest.stream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
  } catch {
    // Silent fallback
  }

  const { mimeType, extension } = pickMediaRecorderMimeType(formatPreference);
  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: resolutionScale === 1080 ? 5_500_000 : 3_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    let backupTimer = 0;
    let finished = false;
    let stopping = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(backupTimer);
      canvasStream.getTracks().forEach((t) => t.stop());
      audioCtx?.close().catch(() => {});
      cleanupDom();
    };

    const stopRecordingGracefully = () => {
      if (finished || stopping) return;
      stopping = true;
      cancelAnimationFrame(rafId);
      window.clearInterval(backupTimer);
      video.pause();
      setTimeout(() => {
        if (!finished && recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 180);
    };

    if (abortSignal) {
      abortSignal.addEventListener(
        'abort',
        () => {
          if (finished) return;
          finished = true;
          if (recorder.state !== 'inactive') recorder.stop();
          cleanup();
          reject(new Error('Export cancelled.'));
        },
        { once: true }
      );
    }

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      const blob = new Blob(chunks, { type: mimeType });
      onProgress({ progress: 100, statusText: 'Export complete!' });
      resolve({ blob, extension, mimeType });
    };

    recorder.onerror = () => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error('MediaRecorder error during export.'));
    };

    const drawStep = () => {
      if (finished || stopping) return;
      drawVideoFrame(ctx, video, width, height, fitMode, true);
      drawCaptionOverlay(ctx, segments, style, video.currentTime, width, height);

      const pct = Math.min(99, Math.round((video.currentTime / duration) * 100));
      onProgress({
        progress: pct,
        statusText: `Rendering ${video.currentTime.toFixed(1)}s / ${duration.toFixed(1)}s`,
      });

      if (video.ended || video.currentTime >= duration - 0.04) {
        stopRecordingGracefully();
      }
    };

    const renderLoop = () => {
      if (finished || stopping) return;
      drawStep();
      rafId = requestAnimationFrame(renderLoop);
    };

    video.addEventListener('ended', stopRecordingGracefully, { once: true });

    const startPlayback = async () => {
      if (audioCtx && audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      recorder.start(250);
      await video.play().catch((err) => {
        finished = true;
        cleanup();
        reject(err);
      });
      rafId = requestAnimationFrame(renderLoop);
      backupTimer = window.setInterval(drawStep, 33);
    };

    startPlayback().catch((err) => {
      if (!finished) {
        finished = true;
        cleanup();
        reject(err);
      }
    });
  });
}

export async function exportBurnedInVideo(params: {
  videoUrl: string;
  segments: CaptionSegment[];
  style: CaptionStyle;
  aspectRatio: AspectRatio;
  fitMode: VideoFitMode;
  resolutionScale: 720 | 1080;
  formatPreference?: ExportFormatPreference;
  onProgress: (p: ExportProgress) => void;
  abortSignal?: AbortSignal;
}): Promise<ExportResult> {
  const pref = params.formatPreference ?? 'mp4';

  // Use true frame-by-frame WebCodecs MP4 (H.264 + AAC) whenever MP4/Auto is chosen
  if (pref !== 'webm') {
    const mp4Result = await exportWithWebCodecsMp4(params);
    if (mp4Result) return mp4Result;
  }

  return exportWithMediaRecorder({
    ...params,
    formatPreference: pref === 'mp4' ? 'auto' : pref,
  });
}
