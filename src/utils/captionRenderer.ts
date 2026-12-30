import { AspectRatio, CaptionSegment, CaptionStyle, VideoFitMode, WordToken } from '../types/captions';

export function getTargetDimensions(
  aspectRatio: AspectRatio,
  videoWidth: number,
  videoHeight: number,
  exportScale = 1080
): { width: number; height: number } {
  const vw = videoWidth || 1080;
  const vh = videoHeight || 1920;

  if (aspectRatio === '9:16') {
    const w = exportScale;
    return { width: w, height: Math.round((w * 16) / 9) };
  }
  if (aspectRatio === '1:1') {
    return { width: exportScale, height: exportScale };
  }
  if (aspectRatio === '16:9') {
    const w = Math.round((exportScale * 16) / 9);
    return { width: w, height: exportScale };
  }
  // 'original'
  const scale = exportScale / Math.min(vw, vh);
  return {
    width: Math.round(vw * Math.min(scale, 1.5)),
    height: Math.round(vh * Math.min(scale, 1.5)),
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function drawVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  canvasWidth: number,
  canvasHeight: number,
  fitMode: VideoFitMode,
  preservePreviousOnNotReady = false
) {
  const ready = video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
  if (!ready) {
    // During export, NEVER wipe the previous valid frame to black if the decoder is mid-seek
    if (!preservePreviousOnNotReady) {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }
    return;
  }

  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const videoAspect = vw / vh;
  const canvasAspect = canvasWidth / canvasHeight;

  if (fitMode === 'contain-blur') {
    // Blurred cover background
    ctx.save();
    const bgScale = Math.max(canvasWidth / vw, canvasHeight / vh);
    const bgW = vw * bgScale;
    const bgH = vh * bgScale;
    ctx.filter = 'blur(26px) brightness(0.5)';
    ctx.drawImage(video, (canvasWidth - bgW) / 2, (canvasHeight - bgH) / 2, bgW, bgH);
    ctx.restore();

    // Sharp contained foreground
    const fgScale = Math.min(canvasWidth / vw, canvasHeight / vh);
    const fgW = vw * fgScale;
    const fgH = vh * fgScale;
    ctx.drawImage(video, (canvasWidth - fgW) / 2, (canvasHeight - fgH) / 2, fgW, fgH);
  } else {
    // Cover crop
    let drawW = canvasWidth;
    let drawH = canvasHeight;
    let offsetX = 0;
    let offsetY = 0;

    if (videoAspect > canvasAspect) {
      drawH = canvasHeight;
      drawW = canvasHeight * videoAspect;
      offsetX = (canvasWidth - drawW) / 2;
    } else {
      drawW = canvasWidth;
      drawH = canvasWidth / videoAspect;
      offsetY = (canvasHeight - drawH) / 2;
    }
    ctx.drawImage(video, offsetX, offsetY, drawW, drawH);
  }
}

interface MeasuredWord {
  token: WordToken;
  displayText: string;
  width: number;
  isActive: boolean;
  isSpoken: boolean;
  wordProgress: number;
}

export function drawCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  segments: CaptionSegment[],
  style: CaptionStyle,
  currentTime: number,
  canvasWidth: number,
  canvasHeight: number
) {
  const activeSeg = segments.find((s) => currentTime >= s.start && currentTime <= s.end);
  if (!activeSeg || !activeSeg.words.length) return;

  const scaleFactor = Math.min(canvasWidth, canvasHeight) / 1080;
  const fontSize = Math.max(16, style.fontSize * scaleFactor);
  const padX = style.paddingX * scaleFactor;
  const padY = style.paddingY * scaleFactor;
  const radius = style.borderRadius * scaleFactor;
  const strokeW = style.strokeWidth * scaleFactor;
  const letterSpacing = style.letterSpacing * scaleFactor;
  const lineHeight = fontSize * 1.24;
  const maxContentWidth = canvasWidth * 0.86;

  // Segment-level entry animation
  const elapsedInSeg = Math.max(0, currentTime - activeSeg.start);
  const entryDuration = 0.16;
  const entryT = Math.min(1, elapsedInSeg / entryDuration);

  let segScale = 1;
  let segAlpha = 1;
  let segOffsetX = 0;
  let segOffsetY = 0;
  let segRotateRad = 0;
  let segBlurPx = 0;

  if (style.animation === 'pop') {
    segScale = 0.88 + 0.12 * easeOutBack(entryT);
    segAlpha = Math.min(1, 0.55 + entryT * 0.9);
  } else if (style.animation === 'bounce') {
    segScale = 0.78 + 0.22 * easeOutBack(entryT);
    segAlpha = Math.min(1, 0.55 + entryT * 0.9);
  } else if (style.animation === 'zoom-in') {
    segScale = 0.55 + 0.45 * easeOutCubic(entryT);
    segAlpha = Math.min(1, 0.25 + 0.75 * easeOutCubic(entryT));
  } else if (style.animation === 'zoom-out') {
    segScale = 1.42 - 0.42 * easeOutCubic(entryT);
    segAlpha = Math.min(1, 0.35 + 0.65 * easeOutCubic(entryT));
  } else if (style.animation === 'slide-up') {
    segOffsetY = (1 - easeOutCubic(entryT)) * (26 * scaleFactor);
    segAlpha = Math.min(1, 0.35 + 0.65 * easeOutCubic(entryT));
  } else if (style.animation === 'slide-down') {
    segOffsetY = -(1 - easeOutCubic(entryT)) * (26 * scaleFactor);
    segAlpha = Math.min(1, 0.35 + 0.65 * easeOutCubic(entryT));
  } else if (style.animation === 'slide-left') {
    segOffsetX = (1 - easeOutCubic(entryT)) * (48 * scaleFactor);
    segAlpha = Math.min(1, 0.35 + 0.65 * easeOutCubic(entryT));
  } else if (style.animation === 'slide-right') {
    segOffsetX = -(1 - easeOutCubic(entryT)) * (48 * scaleFactor);
    segAlpha = Math.min(1, 0.35 + 0.65 * easeOutCubic(entryT));
  } else if (style.animation === 'fade') {
    segAlpha = Math.min(1, 0.25 + 0.75 * easeOutCubic(entryT));
  } else if (style.animation === 'blur-in') {
    segBlurPx = (1 - easeOutCubic(entryT)) * 10 * scaleFactor;
    segAlpha = Math.min(1, 0.2 + 0.8 * easeOutCubic(entryT));
  } else if (style.animation === 'tilt-pop') {
    segScale = 0.84 + 0.16 * easeOutBack(entryT);
    segRotateRad = (1 - easeOutBack(entryT)) * (-6 * Math.PI / 180);
    segAlpha = Math.min(1, 0.55 + entryT * 0.9);
  } else if (style.animation === 'shake') {
    const decay = Math.max(0, 1 - elapsedInSeg / 0.28);
    segOffsetX = Math.sin(elapsedInSeg * 75) * 8 * scaleFactor * decay;
    segOffsetY = Math.cos(elapsedInSeg * 62) * 4 * scaleFactor * decay;
  } else if (style.animation === 'glitch') {
    if (elapsedInSeg < 0.14) {
      segOffsetX = ((Math.floor(elapsedInSeg * 120) % 2 === 0 ? 1 : -1) * 7) * scaleFactor;
    }
  }

  ctx.save();
  ctx.globalAlpha = segAlpha;
  if (segBlurPx > 0.2) {
    ctx.filter = `blur(${segBlurPx.toFixed(1)}px)`;
  }
  ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  if ('letterSpacing' in ctx) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (ctx as any).letterSpacing = `${letterSpacing}px`;
  }

  // Filter words for typewriter mode if showInactiveWords is false
  const visibleWords =
    style.animation === 'typewriter' && !style.showInactiveWords
      ? activeSeg.words.filter((w) => currentTime >= w.start)
      : activeSeg.words;

  if (!visibleWords.length) {
    ctx.restore();
    return;
  }

  // Measure words
  const spaceWidth = ctx.measureText(' ').width + Math.max(2 * scaleFactor, fontSize * 0.1);
  const measured: MeasuredWord[] = visibleWords.map((token) => {
    const displayText = style.uppercase ? token.text.toUpperCase() : token.text;
    const isActive = currentTime >= token.start && currentTime <= token.end;
    const isSpoken = currentTime >= token.start;
    const wordDur = Math.max(0.08, token.end - token.start);
    const wordProgress = isActive
      ? Math.min(1, Math.max(0, (currentTime - token.start) / wordDur))
      : isSpoken
        ? 1
        : 0;
    const width = ctx.measureText(displayText).width;
    return { token, displayText, width, isActive, isSpoken, wordProgress };
  });

  // Wrap into balanced lines
  const lines: MeasuredWord[][] = [];
  let currentLine: MeasuredWord[] = [];
  let currentLineWidth = 0;

  for (const mw of measured) {
    const extra = currentLine.length > 0 ? spaceWidth : 0;
    if (currentLine.length > 0 && currentLineWidth + extra + mw.width > maxContentWidth) {
      lines.push(currentLine);
      currentLine = [mw];
      currentLineWidth = mw.width;
    } else {
      currentLine.push(mw);
      currentLineWidth += extra + mw.width;
    }
  }
  if (currentLine.length) lines.push(currentLine);

  const lineWidths = lines.map(
    (line) =>
      line.reduce((acc, w) => acc + w.width, 0) + Math.max(0, line.length - 1) * spaceWidth
  );
  const maxLineW = Math.max(...lineWidths, 0);
  const totalTextHeight = lines.length * lineHeight;

  const anchorX = canvasWidth / 2 + segOffsetX;
  const anchorY = (style.positionY / 100) * canvasHeight + segOffsetY;

  ctx.translate(anchorX, anchorY);
  if (segRotateRad !== 0) {
    ctx.rotate(segRotateRad);
  }
  ctx.scale(segScale, segScale);

  // Draw optional background box behind the whole caption block
  if (style.boxOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = segAlpha * style.boxOpacity;
    ctx.fillStyle = style.boxColor;
    const boxW = maxLineW + padX * 2;
    const boxH = totalTextHeight + padY * 2;
    drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, radius);
    ctx.fill();
    ctx.restore();
  }

  // Render each line centered around (0, 0)
  const startY = -totalTextHeight / 2 + lineHeight / 2;

  let globalWordIdx = 0;
  const blendMode = style.highlightBlendMode || 'source-over';

  lines.forEach((line, lineIdx) => {
    const lineW = lineWidths[lineIdx];
    let cursorX = -lineW / 2;
    const lineY = startY + lineIdx * lineHeight;

    line.forEach((mw) => {
      const idxForWave = globalWordIdx++;
      const wordCenterX = cursorX + mw.width / 2;
      const waveOffsetY =
        style.animation === 'wave'
          ? Math.sin(currentTime * 6.5 - idxForWave * 0.85) * (7 * scaleFactor)
          : 0;
      const wordRotate =
        style.animation === 'tilt-pop' && mw.isActive
          ? Math.sin(mw.wordProgress * Math.PI) * (3 * Math.PI / 180)
          : 0;
      const wordScale = mw.isActive
        ? 1 + (style.activeScale - 1) * easeOutBack(Math.min(1, mw.wordProgress * 2.5))
        : 1;

      ctx.save();
      ctx.translate(wordCenterX, lineY + waveOffsetY);
      if (wordRotate !== 0) {
        ctx.rotate(wordRotate);
      }
      ctx.scale(wordScale, wordScale);

      // Active word pill background (supports Blend mode!)
      if (mw.isActive && style.activeBgColor && style.activeBgColor !== 'transparent') {
        const pillPadX = Math.max(6 * scaleFactor, padX * 0.55);
        const pillPadY = Math.max(4 * scaleFactor, padY * 0.45);
        ctx.save();
        ctx.globalCompositeOperation = blendMode;
        ctx.fillStyle = style.activeBgColor;
        drawRoundedRect(
          ctx,
          -mw.width / 2 - pillPadX,
          -fontSize * 0.54 - pillPadY * 0.4,
          mw.width + pillPadX * 2,
          fontSize * 1.08 + pillPadY * 0.8,
          Math.max(6 * scaleFactor, radius * 0.7)
        );
        ctx.fill();
        ctx.restore();
      }

      // Drop shadow / neon glow
      ctx.shadowColor = style.glowIntensity > 0 && mw.isActive ? style.activeColor : style.shadowColor;
      ctx.shadowBlur =
        style.glowIntensity > 0
          ? (mw.isActive ? style.glowIntensity * 1.35 : style.glowIntensity * 0.65) * scaleFactor
          : style.shadowBlur * scaleFactor;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = style.glowIntensity > 0 ? 0 : style.shadowOffsetY * scaleFactor;

      ctx.textAlign = 'center';

      // Glitch RGB split flash on entry or active word
      if (style.animation === 'glitch' && (elapsedInSeg < 0.18 || (mw.isActive && mw.wordProgress < 0.25))) {
        ctx.save();
        ctx.globalAlpha *= 0.65;
        ctx.fillStyle = '#22D3EE';
        ctx.fillText(mw.displayText, -3 * scaleFactor, 0);
        ctx.fillStyle = '#F43F5E';
        ctx.fillText(mw.displayText, 3 * scaleFactor, 0);
        ctx.restore();
      }

      // Outline stroke
      if (strokeW > 0) {
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = strokeW;
        ctx.strokeStyle = style.strokeColor;
        ctx.strokeText(mw.displayText, 0, 0);
      }

      // Text fill (applies Blend mode to active highlight word)
      ctx.save();
      if (mw.isActive) {
        ctx.globalCompositeOperation = blendMode;
        ctx.fillStyle = style.activeColor;
      } else if (style.gradientColors && style.gradientColors.length === 2) {
        const grad = ctx.createLinearGradient(0, -fontSize / 2, 0, fontSize / 2);
        grad.addColorStop(0, style.gradientColors[0]);
        grad.addColorStop(1, style.gradientColors[1]);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = style.textColor;
      }
      ctx.fillText(mw.displayText, 0, 0);
      ctx.restore();

      // Optional Giant Bubble inner glossy top highlight
      if (style.innerGloss) {
        ctx.save();
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        const glossGrad = ctx.createLinearGradient(0, -fontSize * 0.45, 0, fontSize * 0.1);
        glossGrad.addColorStop(0, 'rgba(255,255,255,0.68)');
        glossGrad.addColorStop(0.55, 'rgba(255,255,255,0.12)');
        glossGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glossGrad;
        ctx.fillText(mw.displayText, 0, -1.5 * scaleFactor);
        ctx.restore();
      }

      ctx.restore();

      cursorX += mw.width + spaceWidth;
    });
  });

  ctx.restore();
}
