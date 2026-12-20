/**
 * CineShot Studio v1.2 — Local Motion-Activity Auto-Zoom Analyzer
 *
 * Brings Screen-Studio-grade automatic zoom detection to ANY raw imported `.mp4` / `.webm`
 * (OBS Studio, Windows Snipping Tool, Loom downloads, QuickTime) with ZERO click telemetry
 * and ZERO external dependencies or cloud uploads:
 *
 * 1. Samples frames downscaled to 160x90 (~2.5-3.0 fps) along the edited non-linear timeline
 *    via a local offscreen canvas (`willReadFrequently: true`, <2s for a 15s clip).
 * 2. Computes per-frame luminance+chroma pixel-diff energy with noise thresholding and a
 *    16x9 spatial energy grid to lock razor-sharp onto localized UI hotspots while rejecting
 *    codec shimmer, blinking cursors, full-screen page cuts, and timeline splice jumps.
 * 3. Clusters contiguous UI activity bursts into 2-5 clean, non-overlapping damped-spring
 *    `ZoomKeyframe`s (`scale: 1.65x-2.25x`, smart viewport clamp) aimed at each UI hotspot.
 */
import type {
  MotionAnalysisProgress,
  MotionAnalysisResult,
  MotionAnalyzerOptions,
  MotionFrameActivity,
  MotionHotspotCluster,
  RenderSources,
  SpringPreset,
  TimelineClip,
  ZoomKeyframe
} from './types.ts';
import { TimelineMapper } from './spring-camera.ts';

const GRID_COLS = 16;
const GRID_ROWS = 9;
const TOTAL_CELLS = GRID_COLS * GRID_ROWS;

export type MotionAnalysisSource = RenderSources['screen'];

export interface SampledRgbaFrame {
  outputTime: number;
  sourceTime: number;
  clipIndex?: number;
  rgba: Uint8ClampedArray;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const err = new Error('Motion analysis aborted');
    err.name = 'AbortError';
    throw err;
  }
}

function createAnalysisSurface(width: number, height: number): {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
} {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Unable to acquire 2D canvas context for motion analysis');
    return { canvas, ctx };
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Unable to acquire OffscreenCanvas 2D context for motion analysis');
    return { canvas, ctx };
  }
  throw new Error('No 2D canvas surface available in this runtime');
}

async function ensureVideoReady(video: HTMLVideoElement, timeoutMs = 2500): Promise<void> {
  if (video.readyState >= 2) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('loadeddata', done);
      video.removeEventListener('canplay', done);
      video.removeEventListener('error', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    video.addEventListener('loadeddata', done, { once: true });
    video.addEventListener('canplay', done, { once: true });
    video.addEventListener('error', done, { once: true });
  });
}

async function seekVideoFast(video: HTMLVideoElement, targetSec: number, timeoutMs = 350): Promise<void> {
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetSec + 1;
  // Keep 50ms clear of exact EOF so Chromium H.264 decoder never stalls on end-of-stream frames
  const maxSafe = dur > 0.12 ? dur - 0.05 : Math.max(0, dur - 0.005);
  const clamped = clamp(targetSec, 0, maxSafe);
  if (Math.abs(video.currentTime - clamped) < 0.008 && video.readyState >= 2) {
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', done);
      video.removeEventListener('error', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    video.addEventListener('seeked', done, { once: true });
    video.addEventListener('error', done, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      done();
    }
  });
}

/**
 * Pure frame-pair pixel-diff & localized spatial hotspot estimator.
 * Runs in ~0.08ms per 160x90 RGBA frame pair with zero allocations inside the inner loop.
 */
export function computeFrameMotionActivity(
  prevRgba: Uint8ClampedArray,
  currRgba: Uint8ClampedArray,
  width: number,
  height: number,
  outputTime: number,
  sourceTime: number,
  noiseThreshold = 18
): MotionFrameActivity {
  const totalPixels = Math.max(1, width * height);
  const thr = clamp(noiseThreshold, 4, 80);
  const invSpan = 1 / Math.max(1, 255 - thr);

  const cellSum = new Float32Array(TOTAL_CELLS);
  const cellSumX = new Float32Array(TOTAL_CELLS);
  const cellSumY = new Float32Array(TOTAL_CELLS);

  let changedPixels = 0;
  let totalEnergy = 0;

  for (let y = 0; y < height; y++) {
    const gy = Math.min(GRID_ROWS - 1, Math.floor((y * GRID_ROWS) / height));
    const ny = (y + 0.5) / height;
    const rowOff = y * width * 4;
    const cellRow = gy * GRID_COLS;

    for (let x = 0; x < width; x++) {
      const p = rowOff + x * 4;
      const dR = Math.abs(currRgba[p] - prevRgba[p]);
      const dG = Math.abs(currRgba[p + 1] - prevRgba[p + 1]);
      const dB = Math.abs(currRgba[p + 2] - prevRgba[p + 2]);

      // Combine perceptual luminance diff with strongest channel delta so vivid accent buttons pop
      const lumaDiff = 0.299 * dR + 0.587 * dG + 0.114 * dB;
      const maxCh = dR >= dG ? (dR >= dB ? dR : dB) : (dG >= dB ? dG : dB);
      const diff = 0.65 * lumaDiff + 0.35 * maxCh;

      if (diff <= thr) continue;

      const norm = (diff - thr) * invSpan;
      const w = norm * Math.sqrt(norm); // smooth ^1.5 contrast emphasis
      changedPixels++;
      totalEnergy += w;

      const gx = Math.min(GRID_COLS - 1, Math.floor((x * GRID_COLS) / width));
      const cIdx = cellRow + gx;
      const nx = (x + 0.5) / width;

      cellSum[cIdx] += w;
      cellSumX[cIdx] += nx * w;
      cellSumY[cIdx] += ny * w;
    }
  }

  const minChangedPixels = Math.max(4, Math.floor(totalPixels * 0.0004));
  if (changedPixels < minChangedPixels || totalEnergy <= 1e-6) {
    return {
      outputTime,
      sourceTime,
      changedRatio: 0,
      energy: 0,
      peakCellEnergy: 0,
      centroidX: 0.5,
      centroidY: 0.5,
      spread: 0,
      isSceneCut: false
    };
  }

  const cellPixels = Math.max(1, totalPixels / TOTAL_CELLS);
  let peakCellIdx = 0;
  let peakCellEnergy = 0;
  let activeCells = 0;
  let sumCellEnergy = 0;

  for (let c = 0; c < TOTAL_CELLS; c++) {
    const ce = cellSum[c] / cellPixels;
    sumCellEnergy += ce;
    if (ce > 0.008) activeCells++;
    if (ce > peakCellEnergy) {
      peakCellEnergy = ce;
      peakCellIdx = c;
    }
  }

  const changedRatio = changedPixels / totalPixels;
  const meanEnergy = totalEnergy / totalPixels;
  const meanCellEnergy = sumCellEnergy / TOTAL_CELLS;
  const activeCellRatio = activeCells / TOTAL_CELLS;
  const concentration = meanCellEnergy > 1e-6 ? peakCellEnergy / meanCellEnergy : 0;

  // Reject uniform full-screen page switches / rapid full-window scrolls while keeping modal dialogs over dimmed backdrops
  const isSceneCut = changedRatio > 0.62 && activeCellRatio > 0.72 && concentration < 3.0;

  const pkW = Math.max(1e-6, cellSum[peakCellIdx]);
  const pkX = cellSumX[peakCellIdx] / pkW;
  const pkY = cellSumY[peakCellIdx] / pkW;

  // Compute localized hotspot centroid from qualifying cells within a local radius of the peak cell
  const cellGate = peakCellEnergy * 0.2;
  let locSumW = 0;
  let locSumX = 0;
  let locSumY = 0;
  const keptIndices: number[] = [];
  const keptWeights: number[] = [];

  for (let c = 0; c < TOTAL_CELLS; c++) {
    const ce = cellSum[c] / cellPixels;
    if (ce < cellGate || cellSum[c] <= 1e-6) continue;
    const cx = cellSumX[c] / cellSum[c];
    const cy = cellSumY[c] / cellSum[c];
    if (Math.hypot(cx - pkX, cy - pkY) > 0.36) continue;

    // Emphasize high-energy core cells so minor background motion never drags the focus away
    const wCell = cellSum[c] * (0.45 + 0.55 * (ce / Math.max(1e-6, peakCellEnergy)));
    locSumW += wCell;
    locSumX += cx * wCell;
    locSumY += cy * wCell;
    keptIndices.push(c);
    keptWeights.push(wCell);
  }

  const centroidX = locSumW > 1e-6 ? clamp(locSumX / locSumW, 0.02, 0.98) : clamp(pkX, 0.02, 0.98);
  const centroidY = locSumW > 1e-6 ? clamp(locSumY / locSumW, 0.02, 0.98) : clamp(pkY, 0.02, 0.98);

  // Estimate weighted spatial spread (radius) around hotspot centroid to size zoom scale naturally
  let varSum = 0;
  for (let i = 0; i < keptIndices.length; i++) {
    const c = keptIndices[i];
    const wCell = keptWeights[i];
    const cx = cellSumX[c] / cellSum[c];
    const cy = cellSumY[c] / cellSum[c];
    const d2 = (cx - centroidX) * (cx - centroidX) + (cy - centroidY) * (cy - centroidY);
    varSum += d2 * wCell;
  }
  // Add small base cell half-diagonal floor so single-cell bursts have realistic ~0.045 spread
  const spread = clamp(Math.sqrt(varSum / Math.max(1e-6, locSumW) + 0.045 * 0.045), 0.04, 0.6);

  return {
    outputTime,
    sourceTime,
    changedRatio,
    energy: meanEnergy,
    peakCellEnergy,
    centroidX,
    centroidY,
    spread,
    isSceneCut
  };
}

interface InternalCluster {
  startTime: number;
  endTime: number;
  peakTime: number;
  peakEnergy: number;
  totalEnergy: number;
  weightSum: number;
  sumX: number;
  sumY: number;
  sumSpread: number;
  frameCount: number;
}

/**
 * Pure clustering & damped-spring ZoomKeyframe planner over per-frame motion activity records.
 * Guarantees 0..maxHotspots clean, non-overlapping, viewport-clamped ZoomKeyframes.
 */
export function clusterMotionFramesToKeyframes(
  frames: MotionFrameActivity[],
  totalOutputDuration: number,
  options?: MotionAnalyzerOptions
): { keyframes: ZoomKeyframe[]; hotspots: MotionHotspotCluster[] } {
  const safeDur = Math.max(0, totalOutputDuration);
  if (safeDur < 0.8 || frames.length === 0) {
    return { keyframes: [], hotspots: [] };
  }

  const maxHotspots = Math.round(clamp(options?.maxHotspots ?? 5, 1, 8));
  const minScale = clamp(options?.minScale ?? 1.65, 1.25, 2.8);
  const maxScale = clamp(options?.maxScale ?? 2.25, minScale, 3.2);
  const preset: SpringPreset = options?.preset ?? 'silky';
  const minGapSec = clamp(options?.minGapSec ?? 0.65, 0.2, 2.5);

  const floorPeak = 0.018;
  const floorEnergy = 0.00018;

  const nonCut = frames.filter((f) => !f.isSceneCut && f.peakCellEnergy >= floorPeak && f.energy >= floorEnergy);
  if (nonCut.length === 0) {
    return { keyframes: [], hotspots: [] };
  }

  let maxPeak = 0;
  for (let i = 0; i < nonCut.length; i++) {
    if (nonCut[i].peakCellEnergy > maxPeak) maxPeak = nonCut[i].peakCellEnergy;
  }
  const activeThreshold = clamp(maxPeak * 0.24, floorPeak, 0.11);
  const activeFrames = nonCut.filter((f) => f.peakCellEnergy >= activeThreshold);
  if (activeFrames.length === 0) {
    return { keyframes: [], hotspots: [] };
  }

  // Group contiguous and spatially-coherent UI bursts into clusters
  const rawClusters: InternalCluster[] = [];
  for (let i = 0; i < activeFrames.length; i++) {
    const f = activeFrames[i];
    const fw = f.peakCellEnergy * (0.5 + Math.min(2.0, f.energy * 18));
    const current = rawClusters.length ? rawClusters[rawClusters.length - 1] : null;

    if (current) {
      const curX = current.sumX / Math.max(1e-6, current.weightSum);
      const curY = current.sumY / Math.max(1e-6, current.weightSum);
      const dt = f.outputTime - current.endTime;
      const dist = Math.hypot(f.centroidX - curX, f.centroidY - curY);
      const span = f.outputTime - current.startTime;

      const sameBurst =
        span <= 3.6 &&
        ((dt <= 0.9 && dist <= 0.24) || (dt <= 1.65 && dist <= 0.14));

      if (sameBurst) {
        current.endTime = f.outputTime;
        current.totalEnergy += f.energy;
        current.weightSum += fw;
        current.sumX += f.centroidX * fw;
        current.sumY += f.centroidY * fw;
        current.sumSpread += f.spread * fw;
        current.frameCount++;
        if (f.peakCellEnergy > current.peakEnergy) {
          current.peakEnergy = f.peakCellEnergy;
          current.peakTime = f.outputTime;
        }
        continue;
      }
    }

    rawClusters.push({
      startTime: f.outputTime,
      endTime: f.outputTime,
      peakTime: f.outputTime,
      peakEnergy: f.peakCellEnergy,
      totalEnergy: f.energy,
      weightSum: fw,
      sumX: f.centroidX * fw,
      sumY: f.centroidY * fw,
      sumSpread: f.spread * fw,
      frameCount: 1
    });
  }

  // Score candidate hotspots and drop stray single-frame low-energy blips
  const singleFrameGate = Math.max(0.035, activeThreshold * 1.15);
  const candidates: MotionHotspotCluster[] = [];
  for (let i = 0; i < rawClusters.length; i++) {
    const c = rawClusters[i];
    if (c.frameCount < 2 && c.peakEnergy < singleFrameGate) continue;
    const invW = 1 / Math.max(1e-6, c.weightSum);
    const centroidX = clamp(c.sumX * invW, 0.02, 0.98);
    const centroidY = clamp(c.sumY * invW, 0.02, 0.98);
    const spread = clamp(c.sumSpread * invW, 0.04, 0.6);
    const score =
      c.peakEnergy *
      (0.65 + 0.35 * Math.min(4, c.frameCount)) *
      (1 + Math.min(1.5, c.totalEnergy * 10));

    candidates.push({
      startTime: Number(c.startTime.toFixed(3)),
      endTime: Number(c.endTime.toFixed(3)),
      peakTime: Number(c.peakTime.toFixed(3)),
      centroidX: Number(centroidX.toFixed(4)),
      centroidY: Number(centroidY.toFixed(4)),
      spread: Number(spread.toFixed(4)),
      peakEnergy: Number(c.peakEnergy.toFixed(4)),
      score: Number(score.toFixed(5)),
      frameCount: c.frameCount
    });
  }

  if (candidates.length === 0) {
    return { keyframes: [], hotspots: [] };
  }

  // Greedily pick strongest non-conflicting hotspots (up to maxHotspots)
  const ranked = candidates.slice().sort((a, b) => b.score - a.score);
  const picked: MotionHotspotCluster[] = [];
  for (let i = 0; i < ranked.length && picked.length < maxHotspots; i++) {
    const cand = ranked[i];
    const conflicts = picked.some(
      (sel) => cand.startTime <= sel.endTime + 0.35 && cand.endTime >= sel.startTime - 0.35
    );
    if (!conflicts) picked.push(cand);
  }

  // Restore chronological order
  picked.sort((a, b) => a.startTime - b.startTime);

  // Convert clusters into strictly non-overlapping, smart viewport-clamped ZoomKeyframes
  const keyframes: ZoomKeyframe[] = [];
  const chosenHotspots: MotionHotspotCluster[] = [];

  for (let i = 0; i < picked.length; i++) {
    const h = picked[i];
    // Tighter UI bursts receive deeper magnification within [minScale, maxScale]
    const spreadNorm = clamp((h.spread - 0.045) / 0.19, 0, 1);
    const scale = Number(clamp(maxScale - spreadNorm * (maxScale - minScale), minScale, maxScale).toFixed(2));

    // Smart viewport clamp guarantees zoomed frame never exposes out-of-bounds edges
    const halfSpan = 0.5 / scale;
    const targetX = Number(clamp(h.centroidX, halfSpan, 1 - halfSpan).toFixed(3));
    const targetY = Number(clamp(h.centroidY, halfSpan, 1 - halfSpan).toFixed(3));

    const leadIn = 0.25;
    let start = Math.max(0.12, h.startTime - leadIn);
    const burstSpan = Math.max(0.35, h.endTime - h.startTime);
    let dur = clamp(burstSpan + 0.65, 1.45, 3.1);

    // Ensure strict non-overlapping gap after previous keyframe
    if (keyframes.length > 0) {
      const prev = keyframes[keyframes.length - 1];
      const prevHotspot = chosenHotspots[chosenHotspots.length - 1];
      const prevEnd = prev.time + prev.duration;

      if (start < prevEnd + minGapSec) {
        // First gently trim previous tail down to just after its active burst
        const minPrevDur = Math.max(0.9, prevHotspot.endTime - prev.time + 0.15);
        const desiredPrevEnd = start - Math.min(minGapSec, 0.35);
        if (desiredPrevEnd - prev.time >= minPrevDur) {
          prev.duration = Number((desiredPrevEnd - prev.time).toFixed(2));
        } else {
          prev.duration = Number(Math.min(prev.duration, minPrevDur).toFixed(2));
        }

        const updatedPrevEnd = prev.time + prev.duration;
        const hardMinGap = Math.min(minGapSec, 0.25);
        if (start < updatedPrevEnd + hardMinGap) {
          start = updatedPrevEnd + hardMinGap;
        }
      }
    }

    const maxEnd = safeDur - 0.1;
    if (start >= maxEnd - 0.65) {
      continue;
    }
    dur = Math.min(dur, maxEnd - start);
    if (dur < 0.65) {
      continue;
    }

    keyframes.push({
      id: `zoom_motion_${keyframes.length + 1}_${Math.random().toString(36).slice(2, 6)}`,
      time: Number(start.toFixed(2)),
      duration: Number(dur.toFixed(2)),
      scale,
      targetX,
      targetY,
      preset
    });
    chosenHotspots.push(h);
  }

  return { keyframes, hotspots: chosenHotspots };
}

/**
 * Pure synchronous entry point for analyzing an ordered sequence of downscaled RGBA frames.
 * Useful in both headless Node tests and pre-captured frame buffers.
 */
export function analyzeMotionFrames(
  sampledFrames: SampledRgbaFrame[],
  width: number,
  height: number,
  totalOutputDuration: number,
  options?: MotionAnalyzerOptions
): MotionAnalysisResult {
  const t0 = nowMs();
  const noiseThreshold = options?.noiseThreshold ?? 18;
  const activities: MotionFrameActivity[] = [];

  for (let i = 1; i < sampledFrames.length; i++) {
    const prev = sampledFrames[i - 1];
    const curr = sampledFrames[i];
    // Reset diff across hard non-linear timeline splice cuts so cuts never generate false zooms
    if (prev.clipIndex !== undefined && curr.clipIndex !== undefined && prev.clipIndex !== curr.clipIndex) {
      activities.push({
        outputTime: curr.outputTime,
        sourceTime: curr.sourceTime,
        changedRatio: 0,
        energy: 0,
        peakCellEnergy: 0,
        centroidX: 0.5,
        centroidY: 0.5,
        spread: 0,
        isSceneCut: true
      });
      continue;
    }

    activities.push(
      computeFrameMotionActivity(
        prev.rgba,
        curr.rgba,
        width,
        height,
        curr.outputTime,
        curr.sourceTime,
        noiseThreshold
      )
    );
  }

  const { keyframes, hotspots } = clusterMotionFramesToKeyframes(activities, totalOutputDuration, options);
  return {
    keyframes,
    hotspots,
    frames: activities,
    sampledFrames: sampledFrames.length,
    totalOutputDuration,
    elapsedMs: Math.max(0, Math.round(nowMs() - t0))
  };
}

/**
 * Analyzes ANY imported HTMLVideoElement (`.mp4`/`.webm`), canvas, ImageBitmap, or procedural
 * screen renderer along the edited non-linear timeline (`clips`) to automatically detect
 * 2-5 clean, non-overlapping damped-spring `ZoomKeyframe`s targeting real UI activity hotspots.
 */
export async function analyzeMotionHotspots(
  source: MotionAnalysisSource,
  clips: TimelineClip[],
  options?: MotionAnalyzerOptions
): Promise<MotionAnalysisResult> {
  const t0 = nowMs();
  const signal = options?.signal;
  throwIfAborted(signal);

  const sampleWidth = Math.round(clamp(options?.sampleWidth ?? 160, 64, 320));
  const sampleHeight = Math.round(clamp(options?.sampleHeight ?? 90, 36, 180));
  const noiseThreshold = options?.noiseThreshold ?? 18;
  const maxSamples = Math.round(clamp(options?.maxSamples ?? 42, 10, 120));

  const isVideo = typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement;
  let videoSavedTime = 0;
  let videoWasPaused = true;

  if (isVideo) {
    await ensureVideoReady(source);
    throwIfAborted(signal);
    videoSavedTime = Number.isFinite(source.currentTime) ? source.currentTime : 0;
    videoWasPaused = source.paused;
    if (!videoWasPaused) {
      try {
        source.pause();
      } catch {
        // ignore pause failures on detached elements
      }
    }
  }

  const fallbackDur =
    options?.fallbackDuration ??
    (isVideo && Number.isFinite(source.duration) && source.duration > 0 ? source.duration : 14);
  const mapper = new TimelineMapper(clips, fallbackDur);
  const totalOutputDuration = mapper.getTotalOutputDuration();

  const emitProgress = (p: MotionAnalysisProgress) => {
    try {
      options?.onProgress?.(p);
    } catch {
      // keep engine resilient to UI callback exceptions
    }
  };

  if (totalOutputDuration < 0.8) {
    emitProgress({ percent: 100, sampleIndex: 0, totalSamples: 0, outputTime: 0, stage: 'done' });
    return {
      keyframes: [],
      hotspots: [],
      frames: [],
      sampledFrames: 0,
      totalOutputDuration,
      elapsedMs: Math.max(0, Math.round(nowMs() - t0))
    };
  }

  // Default ~2.2-2.5 fps, capped by maxSamples so even a 15-60s clip finishes comfortably in <2s
  const baseFps =
    options?.sampleFps !== undefined
      ? clamp(options.sampleFps, 1.0, 6.0)
      : totalOutputDuration <= 10.5
        ? 2.4
        : 2.2;
  const effectiveFps = Math.min(baseFps, Math.max(0.8, (maxSamples - 1) / totalOutputDuration));
  const totalSamples = Math.max(4, Math.min(maxSamples, Math.ceil(totalOutputDuration * effectiveFps) + 1));
  const scanStart = Math.min(0.04, totalOutputDuration * 0.02);
  const scanEnd = Math.max(scanStart + 0.1, totalOutputDuration - 0.08);
  const stepSec = (scanEnd - scanStart) / Math.max(1, totalSamples - 1);

  const { ctx } = createAnalysisSurface(sampleWidth, sampleHeight);
  const activities: MotionFrameActivity[] = [];
  let prevRgba: Uint8ClampedArray | null = null;
  let prevClipIndex = -1;
  let sampledCount = 0;

  try {
    for (let i = 0; i < totalSamples; i++) {
      throwIfAborted(signal);
      const outputTime = scanStart + i * stepSec;
      const mapped = mapper.outputToSource(outputTime);

      if (isVideo) {
        await seekVideoFast(source, mapped.sourceTime);
        throwIfAborted(signal);
      }

      ctx.clearRect(0, 0, sampleWidth, sampleHeight);
      if (typeof source === 'function') {
        source(ctx as CanvasRenderingContext2D, mapped.sourceTime, sampleWidth, sampleHeight);
      } else {
        ctx.drawImage(source as CanvasImageSource, 0, 0, sampleWidth, sampleHeight);
      }

      const currRgba = ctx.getImageData(0, 0, sampleWidth, sampleHeight).data;
      sampledCount++;

      if (prevRgba) {
        if (prevClipIndex !== mapped.clipIndex) {
          // Do not false-trigger across a timeline cut boundary
          activities.push({
            outputTime,
            sourceTime: mapped.sourceTime,
            changedRatio: 0,
            energy: 0,
            peakCellEnergy: 0,
            centroidX: 0.5,
            centroidY: 0.5,
            spread: 0,
            isSceneCut: true
          });
        } else {
          activities.push(
            computeFrameMotionActivity(
              prevRgba,
              currRgba,
              sampleWidth,
              sampleHeight,
              outputTime,
              mapped.sourceTime,
              noiseThreshold
            )
          );
        }
      }

      prevRgba = currRgba;
      prevClipIndex = mapped.clipIndex;

      emitProgress({
        percent: Math.min(92, Math.round(((i + 1) / totalSamples) * 92)),
        sampleIndex: i + 1,
        totalSamples,
        outputTime,
        stage: 'sampling'
      });

      // Yield briefly on procedural draws so UI scanning progress renders smoothly without jank
      if (!isVideo && i % 6 === 5) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  } finally {
    if (isVideo) {
      await seekVideoFast(source, videoSavedTime, 180);
    }
  }

  emitProgress({
    percent: 96,
    sampleIndex: sampledCount,
    totalSamples,
    outputTime: totalOutputDuration,
    stage: 'clustering'
  });

  const { keyframes, hotspots } = clusterMotionFramesToKeyframes(activities, totalOutputDuration, options);
  const elapsedMs = Math.max(0, Math.round(nowMs() - t0));

  emitProgress({
    percent: 100,
    sampleIndex: sampledCount,
    totalSamples,
    outputTime: totalOutputDuration,
    stage: 'done'
  });

  return {
    keyframes,
    hotspots,
    frames: activities,
    sampledFrames: sampledCount,
    totalOutputDuration,
    elapsedMs
  };
}
