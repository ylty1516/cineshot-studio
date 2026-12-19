/**
 * CineShot Studio — Damped Harmonic Spring Camera Physics & Non-Linear Timeline Remapper
 *
 * - True physical damped harmonic oscillator (semi-implicit symplectic Euler at 120Hz)
 *   for authentic Screen-Studio-grade smooth swoops, zero linear jumps, and exact velocity vectors
 *   used by directional motion blur and dynamic 3D perspective tilt.
 * - Deterministic baked trajectory cache => scrubbing backwards/forwards or out-of-order
 *   WebCodecs frame export ALWAYS yields bit-exact camera coordinates & velocity!
 */
import type {
  CameraSample,
  CursorPoint,
  SpringParams,
  SpringPreset,
  TimelineClip,
  ZoomKeyframe
} from './types.ts';

export const SPRING_PRESETS: Record<SpringPreset, SpringParams> = {
  snappy: { stiffness: 280, damping: 29, mass: 1.0 },
  silky: { stiffness: 155, damping: 24, mass: 1.0 },
  cinematic: { stiffness: 86, damping: 19.5, mass: 1.15 }
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ==================== Non-Linear Timeline Mapper (Trim / Split / Cut / Speed) ====================

export interface MappedTimelineSegment {
  clip: TimelineClip;
  outputStart: number;
  outputEnd: number;
  outputDuration: number;
  sourceDuration: number;
}

export interface MappedSourcePosition {
  clipId: string;
  clipIndex: number;
  sourceTime: number;
  speed: number;
}

export class TimelineMapper {
  private readonly segments: MappedTimelineSegment[] = [];
  private readonly totalOutputDuration: number;

  constructor(clips: TimelineClip[], fallbackSourceDuration = 14) {
    const valid = clips
      .filter((c) => Number.isFinite(c.sourceStart) && Number.isFinite(c.sourceEnd) && c.sourceEnd > c.sourceStart + 0.02)
      .map((c) => ({
        ...c,
        speed: clamp(Number(c.speed) || 1, 0.25, 8)
      }));

    const list: TimelineClip[] = valid.length
      ? valid
      : [{ id: 'clip_default', sourceStart: 0, sourceEnd: Math.max(0.5, fallbackSourceDuration), speed: 1 }];

    let cursor = 0;
    for (const clip of list) {
      const sourceDuration = clip.sourceEnd - clip.sourceStart;
      const outputDuration = sourceDuration / clip.speed;
      this.segments.push({
        clip,
        outputStart: cursor,
        outputEnd: cursor + outputDuration,
        outputDuration,
        sourceDuration
      });
      cursor += outputDuration;
    }
    this.totalOutputDuration = cursor;
  }

  getSegments(): readonly MappedTimelineSegment[] {
    return this.segments;
  }

  getTotalOutputDuration(): number {
    return this.totalOutputDuration;
  }

  outputToSource(outputTime: number): MappedSourcePosition {
    if (this.segments.length === 0) {
      return { clipId: 'clip_default', clipIndex: 0, sourceTime: Math.max(0, outputTime), speed: 1 };
    }
    const t = clamp(outputTime, 0, Math.max(0, this.totalOutputDuration - 1e-6));
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      if (t <= seg.outputEnd || i === this.segments.length - 1) {
        const localOut = clamp(t - seg.outputStart, 0, seg.outputDuration);
        const sourceTime = clamp(
          seg.clip.sourceStart + localOut * seg.clip.speed,
          seg.clip.sourceStart,
          seg.clip.sourceEnd
        );
        return {
          clipId: seg.clip.id,
          clipIndex: i,
          sourceTime,
          speed: seg.clip.speed
        };
      }
    }
    const last = this.segments[this.segments.length - 1];
    return {
      clipId: last.clip.id,
      clipIndex: this.segments.length - 1,
      sourceTime: last.clip.sourceEnd,
      speed: last.clip.speed
    };
  }

  sourceToOutput(sourceTime: number): number | null {
    for (const seg of this.segments) {
      if (sourceTime >= seg.clip.sourceStart - 1e-6 && sourceTime <= seg.clip.sourceEnd + 1e-6) {
        const localSrc = clamp(sourceTime - seg.clip.sourceStart, 0, seg.sourceDuration);
        return seg.outputStart + localSrc / seg.clip.speed;
      }
    }
    return null;
  }
}

export function splitClipAtOutputTime(clips: TimelineClip[], outputTime: number): TimelineClip[] {
  const mapper = new TimelineMapper(clips);
  const segs = mapper.getSegments();
  const minPieceOut = 0.25;

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (outputTime > seg.outputStart + minPieceOut && outputTime < seg.outputEnd - minPieceOut) {
      const splitSrc = seg.clip.sourceStart + (outputTime - seg.outputStart) * seg.clip.speed;
      const first: TimelineClip = {
        ...seg.clip,
        sourceEnd: splitSrc
      };
      const second: TimelineClip = {
        id: 'clip_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        sourceStart: splitSrc,
        sourceEnd: seg.clip.sourceEnd,
        speed: seg.clip.speed,
        label: seg.clip.label
      };
      const next = clips.slice();
      next.splice(i, 1, first, second);
      return next;
    }
  }
  return clips.slice();
}

export function deleteClipById(clips: TimelineClip[], clipId: string): TimelineClip[] {
  if (clips.length <= 1) return clips.slice();
  const filtered = clips.filter((c) => c.id !== clipId);
  return filtered.length ? filtered : clips.slice();
}

export function updateClipSpeed(clips: TimelineClip[], clipId: string, speed: number): TimelineClip[] {
  const safeSpeed = clamp(Number(speed) || 1, 0.5, 4.0);
  return clips.map((c) => (c.id === clipId ? { ...c, speed: safeSpeed } : c));
}

export function trimClipBounds(
  clips: TimelineClip[],
  clipId: string,
  sourceStart: number,
  sourceEnd: number,
  maxSourceDuration: number
): TimelineClip[] {
  const minDur = 0.25;
  return clips.map((c) => {
    if (c.id !== clipId) return c;
    const s = clamp(sourceStart, 0, Math.max(0, maxSourceDuration - minDur));
    const e = clamp(sourceEnd, s + minDur, maxSourceDuration);
    return { ...c, sourceStart: s, sourceEnd: e };
  });
}

// ==================== Deterministic 120Hz Spring Camera Solver ====================

export class SpringCameraEngine {
  private readonly sampleRate = 120;
  private readonly dt = 1 / 120;
  private duration: number;
  private baked: Float32Array; // stride 6: [scale, fx, fy, vx, vy, vScale]
  private numSamples: number;
  private cacheSignature = '';

  constructor(keyframes: ZoomKeyframe[] = [], duration = 14) {
    this.duration = Math.max(0.5, duration);
    this.numSamples = 2;
    this.baked = new Float32Array(12);
    this.bake(keyframes, duration);
  }

  private computeSignature(keyframes: ZoomKeyframe[], duration: number): string {
    let sig = duration.toFixed(3) + '|';
    for (let i = 0; i < keyframes.length; i++) {
      const k = keyframes[i];
      sig += `${k.time.toFixed(3)},${k.duration.toFixed(3)},${k.scale.toFixed(3)},${k.targetX.toFixed(4)},${k.targetY.toFixed(4)},${k.preset};`;
    }
    return sig;
  }

  /**
   * Re-simulates the spring trajectory deterministically at 120Hz.
   * No-op if keyframes & duration haven't changed (O(1) signature check).
   */
  bake(keyframes: ZoomKeyframe[], duration: number): void {
    const safeDur = Math.max(0.5, duration);
    const sorted = keyframes
      .filter((k) => Number.isFinite(k.time) && k.duration > 0.05 && k.scale >= 1.0)
      .slice()
      .sort((a, b) => a.time - b.time);

    const sig = this.computeSignature(sorted, safeDur);
    if (sig === this.cacheSignature) return;
    this.cacheSignature = sig;
    this.duration = safeDur;

    // Extra 0.5s tail padding so boundary sampling at t === duration stays smooth
    const steps = Math.max(2, Math.ceil((safeDur + 0.5) * this.sampleRate) + 1);
    this.numSamples = steps;
    const buf = new Float32Array(steps * 6);

    let scale = 1.0;
    let fx = 0.5;
    let fy = 0.5;
    let vScale = 0.0;
    let vx = 0.0;
    let vy = 0.0;

    // Track last active preset so zoom-out returns with the same smooth physics
    let activePreset: SpringPreset = 'silky';

    for (let i = 0; i < steps; i++) {
      const t = i * this.dt;

      // Determine active target keyframe at output time t
      let targetScale = 1.0;
      let targetX = 0.5;
      let targetY = 0.5;
      let activeKf: ZoomKeyframe | null = null;

      for (let j = 0; j < sorted.length; j++) {
        const kf = sorted[j];
        if (t >= kf.time && t < kf.time + kf.duration) {
          activeKf = kf;
        }
      }

      if (activeKf) {
        targetScale = clamp(activeKf.scale, 1.0, 3.5);
        targetX = clamp(activeKf.targetX, 0.05, 0.95);
        targetY = clamp(activeKf.targetY, 0.05, 0.95);
        activePreset = activeKf.preset || 'silky';
      }

      // Clamp focus target inside visible half-viewport bounds so source video never reveals empty edges
      const halfSpan = 0.5 / Math.max(1, targetScale);
      const clampedTargetX = targetScale <= 1.001 ? 0.5 : clamp(targetX, halfSpan, 1 - halfSpan);
      const clampedTargetY = targetScale <= 1.001 ? 0.5 : clamp(targetY, halfSpan, 1 - halfSpan);

      const p = SPRING_PRESETS[activePreset] || SPRING_PRESETS.silky;
      const invMass = 1 / p.mass;

      // Symplectic Euler integration of damped harmonic spring: a = (-k(x - x0) - c*v) / m
      const aScale = (-p.stiffness * (scale - targetScale) - p.damping * vScale) * invMass;
      const ax = (-p.stiffness * (fx - clampedTargetX) - p.damping * vx) * invMass;
      const ay = (-p.stiffness * (fy - clampedTargetY) - p.damping * vy) * invMass;

      vScale += aScale * this.dt;
      vx += ax * this.dt;
      vy += ay * this.dt;

      scale += vScale * this.dt;
      fx += vx * this.dt;
      fy += vy * this.dt;

      // Hard physical safety clamps (never zoom below 1.0x or drift outside frame bounds)
      if (scale < 1.0) {
        scale = 1.0;
        if (vScale < 0) vScale = 0;
      }
      const curHalf = 0.5 / scale;
      fx = scale <= 1.001 ? 0.5 : clamp(fx, curHalf, 1 - curHalf);
      fy = scale <= 1.001 ? 0.5 : clamp(fy, curHalf, 1 - curHalf);

      const off = i * 6;
      buf[off] = scale;
      buf[off + 1] = fx;
      buf[off + 2] = fy;
      buf[off + 3] = vx;
      buf[off + 4] = vy;
      buf[off + 5] = vScale;
    }

    this.baked = buf;
  }

  sample(outputTime: number): CameraSample {
    const t = clamp(outputTime, 0, this.duration);
    const exactIdx = t * this.sampleRate;
    const i0 = clamp(Math.floor(exactIdx), 0, this.numSamples - 1);
    const i1 = Math.min(this.numSamples - 1, i0 + 1);
    const frac = exactIdx - i0;
    const o0 = i0 * 6;
    const o1 = i1 * 6;
    const b = this.baked;

    return {
      scale: lerp(b[o0], b[o1], frac),
      focusX: lerp(b[o0 + 1], b[o1 + 1], frac),
      focusY: lerp(b[o0 + 2], b[o1 + 2], frac),
      vx: lerp(b[o0 + 3], b[o1 + 3], frac),
      vy: lerp(b[o0 + 4], b[o1 + 4], frac),
      vScale: lerp(b[o0 + 5], b[o1 + 5], frac)
    };
  }
}

// ==================== Cursor Track Smoother & Click Auto-Zoom Generator ====================

export interface SampledCursor {
  x: number;
  y: number;
  pressed: boolean;
  activeRipples: Array<{ x: number; y: number; progress: number }>;
}

/**
 * Evaluates smoothed cursor position & active click ripple rings at a given sourceTime.
 */
export function sampleCursorTrack(
  track: CursorPoint[],
  sourceTime: number,
  smoothness = 0.65,
  rippleDuration = 0.55
): SampledCursor | null {
  if (!track || track.length === 0) return null;

  // Binary search for index around sourceTime
  let lo = 0;
  let hi = track.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track[mid].time <= sourceTime) lo = mid;
    else hi = mid - 1;
  }

  const p0 = track[lo];
  const p1 = track[Math.min(track.length - 1, lo + 1)];
  let rawX = p0.x;
  let rawY = p0.y;
  if (p1 && p1.time > p0.time && sourceTime >= p0.time) {
    const u = clamp((sourceTime - p0.time) / (p1.time - p0.time), 0, 1);
    // Smoothstep interpolation between discrete cursor samples
    const s = u * u * (3 - 2 * u);
    rawX = lerp(p0.x, p1.x, s);
    rawY = lerp(p0.y, p1.y, s);
  }

  // Gaussian-like temporal smoothing window over nearby points for buttery glide
  let x = rawX;
  let y = rawY;
  const sm = clamp(smoothness, 0, 1);
  if (sm > 0.02 && track.length > 2) {
    const radiusSec = 0.04 + sm * 0.14;
    let sumW = 1.0;
    let sumX = rawX;
    let sumY = rawY;
    for (let i = Math.max(0, lo - 12); i <= Math.min(track.length - 1, lo + 12); i++) {
      const pt = track[i];
      const dt = Math.abs(pt.time - sourceTime);
      if (dt > radiusSec) continue;
      const w = Math.exp(-(dt * dt) / (2 * (radiusSec * 0.45) * (radiusSec * 0.45))) * sm;
      sumW += w;
      sumX += pt.x * w;
      sumY += pt.y * w;
    }
    x = sumX / sumW;
    y = sumY / sumW;
  }

  const activeRipples: Array<{ x: number; y: number; progress: number }> = [];
  for (let i = 0; i < track.length; i++) {
    const pt = track[i];
    if (!pt.clickId) continue;
    const age = sourceTime - pt.time;
    if (age >= 0 && age <= rippleDuration) {
      activeRipples.push({
        x: pt.x,
        y: pt.y,
        progress: age / rippleDuration
      });
    }
  }

  return {
    x: clamp(x, 0, 1),
    y: clamp(y, 0, 1),
    pressed: !!p0.pressed,
    activeRipples
  };
}

/**
 * Generates clean, non-overlapping Screen-Studio-style zoom keyframes from recorded click events.
 */
export function generateAutoZoomsFromClicks(
  cursorTrack: CursorPoint[],
  clips: TimelineClip[],
  options?: { scale?: number; duration?: number; preset?: SpringPreset; minGapSec?: number }
): ZoomKeyframe[] {
  const scale = clamp(options?.scale ?? 2.0, 1.2, 3.2);
  const duration = clamp(options?.duration ?? 2.3, 0.8, 6.0);
  const preset: SpringPreset = options?.preset ?? 'silky';
  const minGap = options?.minGapSec ?? 1.6;

  const mapper = new TimelineMapper(clips);
  const clicks = cursorTrack.filter((pt) => !!pt.clickId);
  const zooms: ZoomKeyframe[] = [];
  let lastEnd = -Infinity;

  for (let i = 0; i < clicks.length; i++) {
    const clk = clicks[i];
    const outTime = mapper.sourceToOutput(clk.time);
    if (outTime === null) continue;

    // Anticipate zoom slightly before click (0.28s lead-in) for cinematic feel
    const startTime = Math.max(0.15, outTime - 0.28);
    if (startTime < lastEnd + minGap * 0.5) continue;

    const remainingOut = mapper.getTotalOutputDuration() - startTime;
    if (remainingOut < 0.7) continue;

    const kfDur = Math.min(duration, remainingOut - 0.2);
    zooms.push({
      id: 'zoom_auto_' + (zooms.length + 1) + '_' + Math.random().toString(36).slice(2, 6),
      time: Number(startTime.toFixed(2)),
      duration: Number(Math.max(0.6, kfDur).toFixed(2)),
      scale,
      targetX: clamp(clk.x, 0.1, 0.9),
      targetY: clamp(clk.y, 0.1, 0.9),
      preset
    });
    lastEnd = startTime + kfDur;
  }

  return zooms;
}
