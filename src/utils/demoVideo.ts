/**
 * Synthesizes a 9-second 9:16 demo video purely in the browser using Canvas + MediaRecorder
 * so the user can test every template, timeline edit, and export immediately offline.
 */
export async function createSyntheticDemoVideo(): Promise<string> {
  const width = 720;
  const height = 1280;
  const durationMs = 9000;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unsupported');

  const stream = canvas.captureStream(30);

  // Add subtle gentle ambient chime track via WebAudio so audio export works too
  let audioCtx: AudioContext | null = null;
  try {
    audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.015, audioCtx.currentTime);
    osc.connect(gain);
    gain.connect(dest);
    osc.start();
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  } catch {
    // Silent fallback is fine
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 2_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  return new Promise<string>((resolve) => {
    const startTime = performance.now();
    let rafId = 0;

    const drawFrame = (now: number) => {
      const elapsed = now - startTime;
      const t = elapsed / 1000;

      // Rich animated gradient mesh backdrop
      const grad = ctx.createLinearGradient(0, 0, width, height);
      const shift = Math.sin(t * 0.7) * 0.5 + 0.5;
      grad.addColorStop(0, `hsl(${248 + shift * 25}, 55%, 14%)`);
      grad.addColorStop(0.5, `hsl(${275 + shift * 20}, 48%, 18%)`);
      grad.addColorStop(1, `hsl(${215 + shift * 25}, 60%, 11%)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Soft glowing orbs
      const orb1X = width * (0.3 + 0.25 * Math.sin(t * 0.9));
      const orb1Y = height * (0.32 + 0.1 * Math.cos(t * 0.8));
      const r1 = ctx.createRadialGradient(orb1X, orb1Y, 10, orb1X, orb1Y, 280);
      r1.addColorStop(0, 'rgba(139, 92, 246, 0.42)');
      r1.addColorStop(1, 'rgba(139, 92, 246, 0)');
      ctx.fillStyle = r1;
      ctx.fillRect(0, 0, width, height);

      const orb2X = width * (0.7 - 0.2 * Math.cos(t * 0.7));
      const orb2Y = height * (0.62 + 0.12 * Math.sin(t * 1.1));
      const r2 = ctx.createRadialGradient(orb2X, orb2Y, 10, orb2X, orb2Y, 260);
      r2.addColorStop(0, 'rgba(34, 211, 238, 0.34)');
      r2.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = r2;
      ctx.fillRect(0, 0, width, height);

      // Subtle motion grid / waveform bars in upper half
      ctx.save();
      ctx.translate(width / 2, height * 0.36);
      const bars = 24;
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2 + t * 0.4;
        const amp = 18 + Math.abs(Math.sin(t * 4.2 + i * 0.6)) * 36;
        const x1 = Math.cos(angle) * 95;
        const y1 = Math.sin(angle) * 95;
        const x2 = Math.cos(angle) * (95 + amp);
        const y2 = Math.sin(angle) * (95 + amp);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();

      // Subtle badge text
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '600 22px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('DEMO CLIP • UPLOAD YOUR OWN VIDEO ANYTIME', width / 2, 90);

      if (elapsed < durationMs) {
        rafId = requestAnimationFrame(drawFrame);
      } else {
        cancelAnimationFrame(rafId);
        if (recorder.state !== 'inactive') recorder.stop();
      }
    };

    recorder.onstop = () => {
      audioCtx?.close().catch(() => {});
      const blob = new Blob(chunks, { type: 'video/webm' });
      resolve(URL.createObjectURL(blob));
    };

    recorder.start(150);
    rafId = requestAnimationFrame(drawFrame);
  });
}
