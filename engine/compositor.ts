/**
 * CineShot Studio — 60fps High-DPI Cinema Compositor
 *
 * Renders:
 * - 14 curated procedural wallpapers or custom uploaded image + subtle film grain
 * - Multi-layer ambient + contact shadows
 * - Realistic macOS Dark / macOS Light / Windows 11 window chrome (editable title & URL pill)
 * - Subtle 3D perspective tilt + velocity-based directional motion blur
 * - Damped harmonic spring camera zoom/pan (clamped zero black bars!)
 * - Smoothed vector cursor + click ripple rings + spotlight dimming + floating keycap HUD
 * - Auto-Shrink Webcam PiP (circle / squircle / rounded)
 * - Floating Apple-style captions + subtle free watermark pill
 * - 1-click Before/After Split-Screen Comparison mode
 */
import type {
  AspectRatio,
  CameraSample,
  CaptionItem,
  FrameStyle,
  ProjectState,
  RenderOptions,
  RenderSources,
  ResolutionPreset,
  WebcamConfig
} from './types.ts';
import {
  SpringCameraEngine,
  TimelineMapper,
  sampleCursorTrack
} from './spring-camera.ts';
import { createFilmGrainTile, renderWallpaperToContext } from './wallpapers.ts';

const FONT_UI = '"Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, "Microsoft YaHei", sans-serif';
const FONT_MONO = '"JetBrains Mono", Consolas, monospace';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function getOutputDimensions(aspectRatio: AspectRatio, resolution: ResolutionPreset): { width: number; height: number } {
  const baseShort = resolution === '4k' ? 2160 : resolution === '1080p' ? 1080 : 720;
  let w: number;
  let h: number;
  if (aspectRatio === '16:9') {
    h = baseShort;
    w = Math.round((h * 16) / 9);
  } else if (aspectRatio === '1:1') {
    w = baseShort;
    h = baseShort;
  } else if (aspectRatio === '4:3') {
    h = baseShort;
    w = Math.round((h * 4) / 3);
  } else {
    // 9:16 vertical Reels / Shorts / TikTok
    w = baseShort === 2160 ? 2160 : baseShort === 1080 ? 1080 : 720;
    h = Math.round((w * 16) / 9);
  }
  // H.264 requires even pixel dimensions
  return { width: w - (w % 2), height: h - (h % 2) };
}

export class CineShotCompositor {
  private readonly springCamera = new SpringCameraEngine();
  private wallpaperCache: HTMLCanvasElement | null = null;
  private wallpaperCacheKey = '';
  private grainTile: HTMLCanvasElement | null = null;
  private scratchScreenCanvas: HTMLCanvasElement | null = null;
  private scratchWebcamCanvas: HTMLCanvasElement | null = null;
  private splitAfterCanvas: HTMLCanvasElement | null = null;

  private ensureWallpaperCache(frame: FrameStyle, width: number, height: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const key = `${frame.wallpaperId}|${frame.solidColor}|${width}x${height}`;
    if (this.wallpaperCache && this.wallpaperCacheKey === key) return this.wallpaperCache;
    if (!this.wallpaperCache) this.wallpaperCache = document.createElement('canvas');
    this.wallpaperCache.width = width;
    this.wallpaperCache.height = height;
    const wctx = this.wallpaperCache.getContext('2d');
    if (wctx) {
      renderWallpaperToContext(wctx, frame.wallpaperId, width, height, frame.solidColor);
    }
    this.wallpaperCacheKey = key;
    return this.wallpaperCache;
  }

  private getSourceCanvas(
    sources: RenderSources,
    sourceTime: number,
    srcW: number,
    srcH: number
  ): HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap {
    if (typeof sources.screen === 'function') {
      if (!this.scratchScreenCanvas && typeof document !== 'undefined') {
        this.scratchScreenCanvas = document.createElement('canvas');
      }
      if (this.scratchScreenCanvas) {
        if (this.scratchScreenCanvas.width !== srcW || this.scratchScreenCanvas.height !== srcH) {
          this.scratchScreenCanvas.width = srcW;
          this.scratchScreenCanvas.height = srcH;
        }
        const sctx = this.scratchScreenCanvas.getContext('2d');
        if (sctx) sources.screen(sctx, sourceTime, srcW, srcH);
        return this.scratchScreenCanvas;
      }
    }
    return sources.screen as HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap;
  }

  /**
   * Renders one complete frame onto `ctx` at `width x height`.
   * Returns the active CameraSample & mapped sourceTime for UI HUD inspection.
   */
  renderFrame(
    ctx: CanvasRenderingContext2D,
    project: ProjectState,
    sources: RenderSources,
    width: number,
    height: number,
    options: RenderOptions
  ): { camera: CameraSample; sourceTime: number; totalDuration: number } {
    const mapper = new TimelineMapper(project.clips, project.sourceDuration);
    const totalDuration = mapper.getTotalOutputDuration();
    const outTime = clamp(options.outputTime, 0, totalDuration);
    const mapped = mapper.outputToSource(outTime);
    const sourceTime = mapped.sourceTime;

    this.springCamera.bake(project.zoomKeyframes, totalDuration);
    const camera = this.springCamera.sample(outTime);

    const screenDrawable = this.getSourceCanvas(
      sources,
      sourceTime,
      project.sourceWidth || 1920,
      project.sourceHeight || 1080
    );

    const split = options.splitComparison;
    if (split && split.enabled) {
      const splitX = Math.round(clamp(split.position, 0.05, 0.95) * width);

      // Left half: Raw unstyled flat screen capture ("BEFORE")
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, height);
      ctx.clip();
      this.renderRawBefore(ctx, screenDrawable, project.sourceWidth, project.sourceHeight, width, height);
      ctx.restore();

      // Right half: Full CineShot Studio masterpiece ("AFTER", deferring captions so text is never sliced!)
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, width - splitX, height);
      ctx.clip();
      this.renderPolishedStage(ctx, project, sources, screenDrawable, sourceTime, outTime, camera, width, height, options, true);
      ctx.restore();

      // Glowing vertical split divider + clean BEFORE / AFTER corner badges
      this.renderSplitDivider(ctx, splitX, width, height, split.beforeLabel, split.afterLabel);

      // Render captions centered cleanly across full canvas above split line
      if (project.captions.length > 0) {
        this.renderCaptions(ctx, project.captions, outTime, width, height, Math.min(width, height) / 1080);
      }
    } else {
      this.renderPolishedStage(ctx, project, sources, screenDrawable, sourceTime, outTime, camera, width, height, options, false);
    }

    return { camera, sourceTime, totalDuration };
  }

  private renderRawBefore(
    ctx: CanvasRenderingContext2D,
    drawable: HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap,
    srcW: number,
    srcH: number,
    outW: number,
    outH: number
  ): void {
    // Plain flat dark gray background with raw unframed unzoomed screen fit
    ctx.fillStyle = '#1a1c22';
    ctx.fillRect(0, 0, outW, outH);
    const scale = Math.min(outW / Math.max(1, srcW), outH / Math.max(1, srcH));
    const dw = srcW * scale;
    const dh = srcH * scale;
    const dx = (outW - dw) * 0.5;
    const dy = (outH - dh) * 0.5;
    ctx.drawImage(drawable as CanvasImageSource, dx, dy, dw, dh);
  }

  private renderSplitDivider(
    ctx: CanvasRenderingContext2D,
    splitX: number,
    width: number,
    height: number,
    beforeLabel = 'RAW CAPTURE',
    afterLabel = 'CINESHOT STUDIO'
  ): void {
    const uiScale = Math.min(width, height) / 1080;
    ctx.save();

    // Subtle shadow line + crisp white divider
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 14 * uiScale;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(2, 2.5 * uiScale);
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, height);
    ctx.stroke();

    // Center circular handle glyph
    const cy = height * 0.5;
    const hr = Math.max(16, 22 * uiScale);
    ctx.fillStyle = 'rgba(12, 14, 20, 0.90)';
    ctx.beginPath();
    ctx.arc(splitX, cy, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, 2 * uiScale);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.stroke();

    // Left/right arrows inside handle
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.max(11, Math.round(15 * uiScale))}px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('‹ ›', splitX, cy);

    // Top-left "RAW CAPTURE" & Top-right "CINESHOT STUDIO" pills
    const pad = Math.max(14, 24 * uiScale);
    const pillH = Math.max(26, 34 * uiScale);
    const fontSz = Math.max(11, Math.round(13 * uiScale));
    ctx.font = `700 ${fontSz}px ${FONT_UI}`;

    const drawBadge = (text: string, x: number, alignRight: boolean, accent: boolean) => {
      const tw = ctx.measureText(text).width + Math.max(20, 28 * uiScale);
      const bx = alignRight ? x - tw : x;
      roundRect(ctx, bx, pad, tw, pillH, pillH * 0.5);
      ctx.fillStyle = accent ? 'rgba(14, 18, 28, 0.86)' : 'rgba(24, 26, 32, 0.86)';
      ctx.fill();
      ctx.strokeStyle = accent ? 'rgba(56, 189, 248, 0.72)' : 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = Math.max(1, 1.4 * uiScale);
      ctx.stroke();
      ctx.fillStyle = accent ? '#e0f2fe' : '#cbd5e1';
      ctx.textAlign = 'center';
      ctx.fillText(text, bx + tw * 0.5, pad + pillH * 0.5 + 0.5);
    };

    if (splitX > 140 * uiScale) drawBadge(beforeLabel, pad, false, false);
    if (width - splitX > 160 * uiScale) drawBadge(afterLabel, width - pad, true, true);
    ctx.restore();
  }

  private renderPolishedStage(
    ctx: CanvasRenderingContext2D,
    project: ProjectState,
    sources: RenderSources,
    screenDrawable: HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap,
    sourceTime: number,
    outputTime: number,
    camera: CameraSample,
    width: number,
    height: number,
    options: RenderOptions,
    skipCaptions = false
  ): void {
    const frame = project.frame;
    const uiScale = Math.min(width, height) / 1080;

    // 1. Studio Backdrop (Custom uploaded image or Cached Procedural Wallpaper)
    if (frame.wallpaperId === 'custom' && sources.customBackdrop) {
      const img = sources.customBackdrop as HTMLImageElement | HTMLCanvasElement;
      const iw = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
      const ih = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;
      const coverScale = Math.max(width / Math.max(1, iw), height / Math.max(1, ih));
      const dw = iw * coverScale;
      const dh = ih * coverScale;
      ctx.drawImage(img as CanvasImageSource, (width - dw) * 0.5, (height - dh) * 0.5, dw, dh);
    } else {
      const cached = this.ensureWallpaperCache(frame, width, height);
      if (cached) ctx.drawImage(cached, 0, 0);
      else renderWallpaperToContext(ctx, frame.wallpaperId, width, height, frame.solidColor);
    }

    // Optional organic film grain on backdrop
    if (frame.filmGrain > 0.01) {
      if (!this.grainTile) this.grainTile = createFilmGrainTile(128);
      if (this.grainTile) {
        const pat = ctx.createPattern(this.grainTile, 'repeat');
        if (pat) {
          ctx.save();
          ctx.globalAlpha = clamp(frame.filmGrain, 0, 1) * 0.55;
          ctx.fillStyle = pat;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }
    }

    // 2. Compute Framed Window Geometry (handles 16:9, 1:1, 4:3, 9:16 cleanly!)
    const padPx = Math.round(clamp(frame.padding, 0, 0.24) * Math.min(width, height));
    const availW = Math.max(64, width - padPx * 2);
    const availH = Math.max(64, height - padPx * 2);

    const chromeH =
      frame.windowFrame === 'none'
        ? 0
        : Math.max(24, Math.round((frame.windowFrame === 'windows-11' ? 34 : 38) * uiScale));

    const srcW = Math.max(1, project.sourceWidth || 1920);
    const srcH = Math.max(1, project.sourceHeight || 1080);
    const srcAspect = srcW / srcH;

    // For vertical 9:16 or square 1:1 social videos, gracefully fill viewport height/width while zooming cleanly
    let vidW: number;
    let vidH: number;
    const isPortraitOrSquare = project.aspectRatio === '9:16' || project.aspectRatio === '1:1';
    if (isPortraitOrSquare) {
      // Slightly taller cinema viewport window that crops/follows the spring camera focal point
      const targetWinAspect = project.aspectRatio === '9:16' ? 0.72 : 1.18;
      if (availW / (availH - chromeH) > targetWinAspect) {
        vidH = Math.max(48, availH - chromeH);
        vidW = Math.round(vidH * targetWinAspect);
      } else {
        vidW = availW;
        vidH = Math.max(48, Math.round(vidW / targetWinAspect));
      }
    } else {
      const maxVidH = Math.max(48, availH - chromeH);
      if (availW / maxVidH > srcAspect) {
        vidH = maxVidH;
        vidW = Math.round(vidH * srcAspect);
      } else {
        vidW = availW;
        vidH = Math.round(vidW / srcAspect);
      }
    }

    const winW = vidW;
    const winH = vidH + chromeH;
    const winX = Math.round((width - winW) * 0.5);
    const winY = Math.round((height - winH) * 0.5);
    const radius = Math.round(clamp(frame.borderRadius, 0, 44) * uiScale);

    // 3. Apply Subtle 3D Perspective Tilt Transform (Pro)
    ctx.save();
    if (frame.tilt3D && frame.tiltStrength > 0.01) {
      const str = clamp(frame.tiltStrength, 0, 1);
      const dynSkewX = clamp(-camera.vx * 0.045, -0.055, 0.055) * str;
      const dynSkewY = clamp(camera.vy * 0.028, -0.032, 0.032) * str;
      const staticTilt = (0.018 * (camera.focusX - 0.5) + 0.008) * str;
      const cx = width * 0.5;
      const cy = height * 0.5;
      ctx.translate(cx, cy);
      ctx.transform(1 - Math.abs(staticTilt) * 0.35, dynSkewY, dynSkewX + staticTilt * 0.7, 1 - Math.abs(dynSkewY) * 0.25, 0, 0);
      ctx.translate(-cx, -cy);
    }

    // 4. Multi-Layer Ambient + Contact Drop Shadow
    const sh = clamp(frame.shadowIntensity, 0, 1);
    if (sh > 0.01) {
      // Broad soft ambient studio shadow
      ctx.save();
      roundRect(ctx, winX, winY, winW, winH, radius);
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.58 * sh).toFixed(2)})`;
      ctx.shadowBlur = Math.round(88 * uiScale * sh);
      ctx.shadowOffsetY = Math.round(36 * uiScale * sh);
      ctx.fillStyle = '#090b10';
      ctx.fill();
      ctx.restore();

      // Tight dark contact shadow underneath bezel
      ctx.save();
      roundRect(ctx, winX, winY, winW, winH, radius);
      ctx.shadowColor = `rgba(0, 0, 0, ${(0.45 * sh).toFixed(2)})`;
      ctx.shadowBlur = Math.round(22 * uiScale * sh);
      ctx.shadowOffsetY = Math.round(10 * uiScale * sh);
      ctx.fillStyle = '#090b10';
      ctx.fill();
      ctx.restore();
    }

    // 5. Clip Outer Rounded Window Shell
    ctx.save();
    roundRect(ctx, winX, winY, winW, winH, radius);
    ctx.clip();

    // 5a. Window Chrome Header (macOS Dark / macOS Light / Windows 11)
    if (chromeH > 0) {
      this.renderWindowChrome(ctx, frame, winX, winY, winW, chromeH, uiScale);
    }

    // 5b. Clipped Video Viewport + Spring Camera Transform + Directional Motion Blur
    const vidX = winX;
    const vidY = winY + chromeH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(vidX, vidY, vidW, vidH);
    ctx.clip();

    // Base cover-fit scale so even portrait 9:16 / square 1:1 never shows black letterboxing
    const baseFitScale = Math.max(vidW / srcW, vidH / srcH);

    const drawCameraLayer = (sample: CameraSample, alpha: number) => {
      const totalScale = baseFitScale * sample.scale;
      const drawW = srcW * totalScale;
      const drawH = srcH * totalScale;
      // Map normalized focal point (sample.focusX, sample.focusY) to viewport center, clamped strictly to source bounds
      const rawDx = vidX + vidW * 0.5 - sample.focusX * drawW;
      const rawDy = vidY + vidH * 0.5 - sample.focusY * drawH;
      const dx = clamp(rawDx, vidX + vidW - drawW, vidX);
      const dy = clamp(rawDy, vidY + vidH - drawH, vidY);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(screenDrawable as CanvasImageSource, dx, dy, drawW, drawH);
      ctx.restore();
      return { dx, dy, drawW, drawH };
    };

    // Velocity-based directional motion blur (Pro) during fast spring swoops
    const speedMag = Math.hypot(camera.vx, camera.vy) + Math.abs(camera.vScale) * 0.35;
    let mainRect: { dx: number; dy: number; drawW: number; drawH: number };

    if (frame.motionBlur && frame.motionBlurStrength > 0.02 && speedMag > 0.14) {
      const mbStr = clamp(frame.motionBlurStrength, 0, 1) * clamp((speedMag - 0.14) * 0.9, 0, 1);
      const taps = 4;
      const stepSec = 0.0085 * mbStr;
      mainRect = drawCameraLayer(camera, 1.0);
      for (let t = 1; t <= taps; t++) {
        const lag = t * stepSec;
        const ghost: CameraSample = {
          scale: Math.max(1.0, camera.scale - camera.vScale * lag),
          focusX: clamp(camera.focusX - camera.vx * lag, 0, 1),
          focusY: clamp(camera.focusY - camera.vy * lag, 0, 1),
          vx: camera.vx,
          vy: camera.vy,
          vScale: camera.vScale
        };
        drawCameraLayer(ghost, (0.28 / t) * mbStr);
      }
    } else {
      mainRect = drawCameraLayer(camera, 1.0);
    }

    // 5c. Smoothed Vector Cursor + Click Ripples + Spotlight inside Video Coordinates
    if (project.cursor.visible && project.cursorTrack.length > 0) {
      const sampledCursor = sampleCursorTrack(project.cursorTrack, sourceTime, project.cursor.smoothness);
      if (sampledCursor) {
        const cx = mainRect.dx + sampledCursor.x * mainRect.drawW;
        const cy = mainRect.dy + sampledCursor.y * mainRect.drawH;

        // Optional focus spotlight dimming
        if (project.cursor.spotlight && project.cursor.spotlightDim > 0.02) {
          const spotR = Math.max(80, 175 * uiScale * Math.sqrt(camera.scale));
          const sg = ctx.createRadialGradient(cx, cy, spotR * 0.45, cx, cy, spotR * 1.45);
          sg.addColorStop(0, 'rgba(0,0,0,0)');
          sg.addColorStop(1, `rgba(0,0,0,${clamp(project.cursor.spotlightDim, 0, 0.82).toFixed(2)})`);
          ctx.fillStyle = sg;
          ctx.fillRect(vidX, vidY, vidW, vidH);
        }

        // Click Ripple Rings
        if (project.cursor.clickRipples) {
          for (const rip of sampledCursor.activeRipples) {
            const rx = mainRect.dx + rip.x * mainRect.drawW;
            const ry = mainRect.dy + rip.y * mainRect.drawH;
            const ease = 1 - Math.pow(1 - rip.progress, 3);
            const rRad = (10 + ease * 44) * uiScale * Math.sqrt(camera.scale);
            ctx.save();
            ctx.globalAlpha = (1 - rip.progress) * 0.85;
            ctx.strokeStyle = project.cursor.rippleColor || '#38bdf8';
            ctx.lineWidth = Math.max(2, 3.2 * uiScale);
            ctx.beginPath();
            ctx.arc(rx, ry, rRad, 0, Math.PI * 2);
            ctx.stroke();

            ctx.globalAlpha = (1 - rip.progress) * 0.22;
            ctx.fillStyle = project.cursor.rippleColor || '#38bdf8';
            ctx.fill();
            ctx.restore();
          }
        }

        // Crisp macOS-style vector pointer arrow
        this.renderVectorCursor(ctx, cx, cy, uiScale * project.cursor.size * (sampledCursor.pressed ? 0.88 : 1.0));
      }
    }

    // Editor interactive zoom focal crosshair (only shown in editor preview, never on export)
    if (options.editorOverlay?.showCrosshair) {
      const fx = mainRect.dx + clamp(options.editorOverlay.crosshairX ?? 0.5, 0, 1) * mainRect.drawW;
      const fy = mainRect.dy + clamp(options.editorOverlay.crosshairY ?? 0.5, 0, 1) * mainRect.drawH;
      this.renderFocalCrosshair(ctx, fx, fy, uiScale);
    }

    ctx.restore(); // End video viewport clip
    ctx.restore(); // End outer window shell clip

    // 6. Crisp 1px Specular Glass Window Rim Border
    ctx.save();
    roundRect(ctx, winX + 0.5, winY + 0.5, winW - 1, winH - 1, radius);
    ctx.strokeStyle = frame.windowFrame === 'macos-light'
      ? 'rgba(15, 23, 42, 0.14)'
      : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1, 1.25 * uiScale);
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // End 3D tilt transform

    // 7. Floating Keyboard Shortcut HUD Badges (e.g. ⌘ K)
    if (project.cursor.showKeyBadges && project.keyEvents.length > 0) {
      this.renderKeyBadges(ctx, project, sourceTime, width, height, uiScale);
    }

    // 8. Auto-Shrink Webcam PiP Bubble (auto-clears bottom-right watermark pill cleanly!)
    if (project.webcam.enabled && sources.webcam) {
      this.renderWebcamPiP(ctx, project.webcam, sources.webcam, sourceTime, camera, width, height, uiScale, !!options.watermark);
    }

    // 9. Floating Apple-Style Captions (safe >=12% above bottom for X/Reels scrub bars!)
    if (!skipCaptions && project.captions.length > 0) {
      this.renderCaptions(ctx, project.captions, outputTime, width, height, uiScale);
    }

    // 10. Subtle Free-Tier Watermark Pill (completely hidden in Pro!)
    if (options.watermark) {
      this.renderWatermarkPill(ctx, width, height, uiScale);
    }
  }

  private renderWindowChrome(
    ctx: CanvasRenderingContext2D,
    frame: FrameStyle,
    x: number,
    y: number,
    w: number,
    h: number,
    uiScale: number
  ): void {
    const isLight = frame.windowFrame === 'macos-light';
    const isWin11 = frame.windowFrame === 'windows-11';

    ctx.fillStyle = isLight ? '#edf0f5' : (isWin11 ? '#171a22' : '#181a21');
    ctx.fillRect(x, y, w, h);

    // Subtle bottom separator hairline
    ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.07)';
    ctx.fillRect(x, y + h - 1, w, 1);

    const midY = y + h * 0.5;
    if (!isWin11) {
      // Authentic macOS traffic lights
      const dotR = Math.max(4, 5.5 * uiScale);
      const startX = x + Math.max(14, 20 * uiScale);
      const gap = Math.max(14, 19 * uiScale);
      const colors = ['#ff5f57', '#febc2e', '#28c840'];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        ctx.arc(startX + i * gap, midY, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Windows 11 sleek Fluent controls on right
      const btnW = Math.max(24, 34 * uiScale);
      const rx = x + w - btnW * 3 - 8 * uiScale;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.lineWidth = Math.max(1, 1.3 * uiScale);
      // Minimize
      ctx.beginPath();
      ctx.moveTo(rx + btnW * 0.32, midY);
      ctx.lineTo(rx + btnW * 0.68, midY);
      ctx.stroke();
      // Maximize
      const mx = rx + btnW;
      const ms = Math.max(7, 9 * uiScale);
      ctx.strokeRect(mx + (btnW - ms) * 0.5, midY - ms * 0.5, ms, ms);
      // Close
      const cx = rx + btnW * 2 + btnW * 0.5;
      const cs = Math.max(4, 4.5 * uiScale);
      ctx.beginPath();
      ctx.moveTo(cx - cs, midY - cs);
      ctx.lineTo(cx + cs, midY + cs);
      ctx.moveTo(cx + cs, midY - cs);
      ctx.lineTo(cx - cs, midY + cs);
      ctx.stroke();
    }

    // Center frosted URL / Title pill
    const labelText = (frame.windowUrl || frame.windowTitle || '').trim();
    if (labelText) {
      const pillW = Math.min(w * 0.46, Math.max(140, 340 * uiScale));
      const pillH = Math.max(16, Math.round(h * 0.62));
      const px = x + (w - pillW) * 0.5;
      const py = y + (h - pillH) * 0.5;
      roundRect(ctx, px, py, pillW, pillH, Math.max(5, 7 * uiScale));
      ctx.fillStyle = isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fill();

      ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
      ctx.font = `500 ${Math.max(9, Math.round(12 * uiScale))}px ${FONT_UI}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const trimmed = labelText.length > 38 ? labelText.slice(0, 37) + '…' : labelText;
      ctx.fillText(trimmed, x + w * 0.5, midY + 0.5);
    }
  }

  private renderVectorCursor(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
    ctx.save();
    ctx.translate(x, y);
    const s = Math.max(0.65, scale * 1.15);
    ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 3;

    // Classic crisp macOS pointer geometry
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 22);
    ctx.lineTo(5.8, 16.8);
    ctx.lineTo(10.2, 25.5);
    ctx.lineTo(13.6, 23.8);
    ctx.lineTo(9.2, 15.2);
    ctx.lineTo(16.2, 15.2);
    ctx.closePath();

    ctx.fillStyle = '#0b0d12';
    ctx.fill();
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  private renderFocalCrosshair(ctx: CanvasRenderingContext2D, x: number, y: number, uiScale: number): void {
    const r = Math.max(12, 18 * uiScale);
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
    ctx.lineWidth = Math.max(1.5, 2 * uiScale);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x - r * 1.45, y);
    ctx.lineTo(x + r * 1.45, y);
    ctx.moveTo(x, y - r * 1.45);
    ctx.lineTo(x, y + r * 1.45);
    ctx.stroke();
    ctx.restore();
  }

  private renderKeyBadges(
    ctx: CanvasRenderingContext2D,
    project: ProjectState,
    sourceTime: number,
    width: number,
    height: number,
    uiScale: number
  ): void {
    const active = project.keyEvents.find((ev) => sourceTime >= ev.time && sourceTime <= ev.time + ev.duration);
    if (!active || active.keys.length === 0) return;

    const age = sourceTime - active.time;
    const fadeIn = clamp(age / 0.16, 0, 1);
    const fadeOut = clamp((active.duration - age) / 0.22, 0, 1);
    const alpha = Math.min(fadeIn, fadeOut);
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const fontSz = Math.max(13, Math.round(18 * uiScale));
    ctx.font = `700 ${fontSz}px ${FONT_MONO}`;
    const keyH = Math.max(30, Math.round(42 * uiScale));
    const padX = Math.max(10, Math.round(15 * uiScale));
    const gap = Math.max(6, Math.round(9 * uiScale));

    const widths = active.keys.map((k) => Math.max(keyH, Math.round(ctx.measureText(k).width + padX * 2)));
    const totalW = widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1);
    const boxPad = Math.max(8, Math.round(10 * uiScale));
    const bx = Math.round(width * 0.055);
    const by = Math.round(height * 0.80 - keyH);

    roundRect(ctx, bx, by, totalW + boxPad * 2, keyH + boxPad * 2, Math.max(10, 14 * uiScale));
    ctx.fillStyle = 'rgba(10, 12, 18, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = Math.max(1, 1.3 * uiScale);
    ctx.stroke();

    let cx = bx + boxPad;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    active.keys.forEach((k, i) => {
      const kw = widths[i];
      roundRect(ctx, cx, by + boxPad, kw, keyH, Math.max(6, 9 * uiScale));
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(k, cx + kw * 0.5, by + boxPad + keyH * 0.5 + 1);
      cx += kw + gap;
    });
    ctx.restore();
  }

  private renderWebcamPiP(
    ctx: CanvasRenderingContext2D,
    cfg: WebcamConfig,
    source: NonNullable<RenderSources['webcam']>,
    sourceTime: number,
    camera: CameraSample,
    width: number,
    height: number,
    uiScale: number,
    avoidBottomRightWatermark = false
  ): void {
    // Auto-Shrink on Zoom: smoothly scales webcam bubble down as zoom rises from 1.0x -> 2.2x
    const zoomFrac = clamp((camera.scale - 1.0) / 1.2, 0, 1);
    const shrinkMul = cfg.autoShrinkOnZoom ? 1 - zoomFrac * (1 - clamp(cfg.shrinkFactor, 0.45, 0.9)) : 1.0;
    const sizePx = Math.round(clamp(cfg.size, 0.08, 0.34) * Math.min(width, height) * shrinkMul);
    const margin = Math.round(Math.max(18, 34 * uiScale));
    const watermarkClearance = avoidBottomRightWatermark ? Math.round(Math.max(36, 46 * uiScale)) : 0;

    let cx: number;
    let cy: number;
    if (cfg.corner === 'custom') {
      cx = clamp(cfg.customX, 0.08, 0.92) * width;
      cy = clamp(cfg.customY, 0.08, 0.92) * height;
    } else if (cfg.corner === 'bottom-left') {
      cx = margin + sizePx * 0.5;
      cy = height - margin - sizePx * 0.5;
    } else if (cfg.corner === 'top-left') {
      cx = margin + sizePx * 0.5;
      cy = margin + sizePx * 0.5;
    } else if (cfg.corner === 'top-right') {
      cx = width - margin - sizePx * 0.5;
      cy = margin + sizePx * 0.5;
    } else {
      cx = width - margin - sizePx * 0.5;
      cy = height - margin - watermarkClearance - sizePx * 0.5;
    }

    const x = Math.round(cx - sizePx * 0.5);
    const y = Math.round(cy - sizePx * 0.5);
    const r = cfg.shape === 'circle' ? sizePx * 0.5 : (cfg.shape === 'squircle' ? sizePx * 0.28 : sizePx * 0.14);

    ctx.save();
    if (cfg.shadow) {
      roundRect(ctx, x, y, sizePx, sizePx, r);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
      ctx.shadowBlur = Math.round(32 * uiScale);
      ctx.shadowOffsetY = Math.round(12 * uiScale);
      ctx.fillStyle = '#0c0e14';
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    roundRect(ctx, x, y, sizePx, sizePx, r);
    ctx.clip();

    if (typeof source === 'function') {
      if (!this.scratchWebcamCanvas && typeof document !== 'undefined') {
        this.scratchWebcamCanvas = document.createElement('canvas');
      }
      if (this.scratchWebcamCanvas) {
        if (this.scratchWebcamCanvas.width !== sizePx || this.scratchWebcamCanvas.height !== sizePx) {
          this.scratchWebcamCanvas.width = sizePx;
          this.scratchWebcamCanvas.height = sizePx;
        }
        const wctx = this.scratchWebcamCanvas.getContext('2d');
        if (wctx) source(wctx, sourceTime, sizePx);
        ctx.drawImage(this.scratchWebcamCanvas, x, y, sizePx, sizePx);
      }
    } else {
      const el = source as HTMLVideoElement | HTMLCanvasElement;
      const vw = 'videoWidth' in el ? el.videoWidth || 640 : el.width;
      const vh = 'videoHeight' in el ? el.videoHeight || 480 : el.height;
      const cover = Math.max(sizePx / Math.max(1, vw), sizePx / Math.max(1, vh));
      const dw = vw * cover;
      const dh = vh * cover;
      if (cfg.mirror) {
        ctx.translate(cx, cy);
        ctx.scale(-1, 1);
        ctx.drawImage(el as CanvasImageSource, -dw * 0.5, -dh * 0.5, dw, dh);
      } else {
        ctx.drawImage(el as CanvasImageSource, cx - dw * 0.5, cy - dh * 0.5, dw, dh);
      }
    }
    ctx.restore();

    if (cfg.borderWidth > 0) {
      ctx.save();
      roundRect(ctx, x, y, sizePx, sizePx, r);
      ctx.strokeStyle = cfg.borderColor || 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(1.5, cfg.borderWidth * uiScale);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderCaptions(
    ctx: CanvasRenderingContext2D,
    captions: CaptionItem[],
    outputTime: number,
    width: number,
    height: number,
    uiScale: number
  ): void {
    const active = captions.find((c) => outputTime >= c.startTime && outputTime <= c.endTime && c.text.trim().length > 0);
    if (!active) return;

    const fadeIn = clamp((outputTime - active.startTime) / 0.22, 0, 1);
    const fadeOut = clamp((active.endTime - outputTime) / 0.22, 0, 1);
    const alpha = Math.min(fadeIn, fadeOut);
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const fontSz = Math.max(16, Math.round(28 * uiScale));
    ctx.font = `700 ${fontSz}px ${FONT_UI}`;
    const text = active.text.trim();
    const textW = ctx.measureText(text).width;
    const padX = Math.max(18, Math.round(28 * uiScale));
    const padY = Math.max(10, Math.round(14 * uiScale));
    const pillW = Math.min(width * 0.88, textW + padX * 2);
    const pillH = fontSz + padY * 2;
    const px = Math.round((width - pillW) * 0.5);
    // Keep bottom captions >= 13% above bottom edge so X/Reels scrub bars never overlap!
    const py =
      active.position === 'top'
        ? Math.round(height * 0.07)
        : active.position === 'center'
          ? Math.round((height - pillH) * 0.5)
          : Math.round(height * 0.865 - pillH);

    if (active.style === 'apple-glass') {
      roundRect(ctx, px, py, pillW, pillH, pillH * 0.5);
      ctx.fillStyle = 'rgba(10, 12, 18, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
      ctx.lineWidth = Math.max(1, 1.4 * uiScale);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
    } else if (active.style === 'bold-pill') {
      roundRect(ctx, px, py, pillW, pillH, Math.max(10, 14 * uiScale));
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.fillStyle = '#090b10';
    } else {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 16 * uiScale;
      ctx.fillStyle = '#ffffff';
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width * 0.5, py + pillH * 0.5 + 1, pillW - padX * 1.4);
    ctx.restore();
  }

  private renderWatermarkPill(ctx: CanvasRenderingContext2D, width: number, height: number, uiScale: number): void {
    ctx.save();
    const label = 'Made with CineShot · jungal.live';
    const fontSz = Math.max(11, Math.round(13.5 * uiScale));
    ctx.font = `600 ${fontSz}px ${FONT_UI}`;
    const padX = Math.max(11, Math.round(15 * uiScale));
    const pillW = Math.round(ctx.measureText(label).width + padX * 2);
    const pillH = Math.max(24, Math.round(30 * uiScale));
    const margin = Math.max(14, Math.round(22 * uiScale));
    const x = width - margin - pillW;
    const y = height - margin - pillH;

    roundRect(ctx, x, y, pillW, pillH, pillH * 0.5);
    ctx.fillStyle = 'rgba(10, 12, 18, 0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(1, uiScale);
    ctx.stroke();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + pillW * 0.5, y + pillH * 0.5 + 0.5);
    ctx.restore();
  }
}
