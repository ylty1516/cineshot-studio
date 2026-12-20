/**
 * CineShot Studio v1.1 — Non-Linear Audio Extraction, Waveform Peak Analysis & Timeline PCM Assembler
 *
 * - Extracts decoded PCM audio cleanly from imported .mp4 / .webm / .mov / .wav / .mp3 Blobs via Web Audio API.
 * - Computes normalized waveform peak bars (200–400 bins) for Apple/Screen-Studio timeline visualization,
 *   plus exact `sliceWaveformForRange()` so split & trimmed clips render accurate synced waveforms.
 * - Assembles frame-accurate 48kHz stereo PCM matching `TimelineMapper` (trim, split, cut pauses, 0.5x–4x speed,
 *   volume boost with soft-clip protection, mute toggle, and 5ms de-click cosine ramps between cut boundaries!).
 * - Zero browser-only deps for pure PCM math & WAV encoding => 100% unit-testable in Node.js AND fast in browser!
 */
import type { AssembledAudioPCM, ExtractedMediaAudio, TimelineClip } from './types.ts';
import { TimelineMapper } from './spring-camera.ts';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Pure PCM input accepted by `computeWaveformPeaks` and `assembleTimelineAudio`.
 * Works seamlessly with browser `AudioBuffer` OR plain `AssembledAudioPCM` objects in Node tests.
 */
export type AudioSourceLike = AudioBuffer | AssembledAudioPCM;

export function isAudioBufferLike(src: AudioSourceLike): src is AudioBuffer {
  return typeof (src as AudioBuffer).getChannelData === 'function';
}

export function extractChannels(src: AudioSourceLike): {
  sampleRate: number;
  numberOfChannels: number;
  numberOfFrames: number;
  duration: number;
  channels: Float32Array[];
} {
  if (isAudioBufferLike(src)) {
    const chCount = Math.max(1, src.numberOfChannels);
    const channels: Float32Array[] = [];
    for (let c = 0; c < chCount; c++) {
      channels.push(src.getChannelData(c));
    }
    return {
      sampleRate: src.sampleRate,
      numberOfChannels: chCount,
      numberOfFrames: src.length,
      duration: src.duration || src.length / Math.max(1, src.sampleRate),
      channels
    };
  }
  return {
    sampleRate: src.sampleRate,
    numberOfChannels: Math.max(1, src.channels.length),
    numberOfFrames: src.numberOfFrames,
    duration: src.duration || src.numberOfFrames / Math.max(1, src.sampleRate),
    channels: src.channels
  };
}

/**
 * Computes normalized [0..1] waveform peak bars for timeline UI rendering.
 * Uses a peak+RMS hybrid curve so speech dynamics stay legible even at varying mic volumes.
 */
export function computeWaveformPeaks(source: AudioSourceLike, binCount = 320): Float32Array {
  const bins = Math.max(16, Math.min(2048, Math.round(binCount)));
  const out = new Float32Array(bins);
  const { channels, numberOfFrames } = extractChannels(source);
  if (numberOfFrames <= 0 || channels.length === 0) return out;

  const ch0 = channels[0];
  const ch1 = channels.length > 1 ? channels[1] : null;
  const samplesPerBin = numberOfFrames / bins;

  let maxVal = 0;
  for (let b = 0; b < bins; b++) {
    const start = Math.floor(b * samplesPerBin);
    const end = Math.min(numberOfFrames, Math.max(start + 1, Math.floor((b + 1) * samplesPerBin)));
    const step = Math.max(1, Math.floor((end - start) / 256)); // cap inner work for huge 1hr clips
    let peak = 0;
    let sumSq = 0;
    let count = 0;

    for (let i = start; i < end; i += step) {
      const s = ch1 ? (Math.abs(ch0[i]) + Math.abs(ch1[i])) * 0.5 : Math.abs(ch0[i]);
      if (s > peak) peak = s;
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    const blended = peak * 0.65 + rms * 0.35;
    out[b] = blended;
    if (blended > maxVal) maxVal = blended;
  }

  // Normalize gracefully (preserve silence if completely silent clip!)
  if (maxVal > 0.002) {
    const inv = 1 / maxVal;
    for (let b = 0; b < bins; b++) {
      // Mild perceptual gamma lift so subtle speech stays clearly visible
      out[b] = clamp(Math.pow(out[b] * inv, 0.82), 0, 1);
    }
  } else {
    out.fill(0);
  }
  return out;
}

/**
 * Slices a source media's full waveform peaks to match a specific trimmed/split TimelineClip's sourceStart..sourceEnd.
 */
export function sliceWaveformForRange(
  sourcePeaks: Float32Array | number[] | null | undefined,
  sourceDuration: number,
  rangeStart: number,
  rangeEnd: number,
  targetBars = 48
): number[] {
  const bars = Math.max(4, Math.min(512, Math.round(targetBars)));
  if (!sourcePeaks || sourcePeaks.length === 0 || sourceDuration <= 0.01) {
    return [];
  }
  const n = sourcePeaks.length;
  const uStart = clamp(rangeStart / sourceDuration, 0, 1);
  const uEnd = clamp(rangeEnd / sourceDuration, uStart, 1);
  const res = new Array<number>(bars);

  for (let i = 0; i < bars; i++) {
    const f0 = uStart + (i / bars) * (uEnd - uStart);
    const f1 = uStart + ((i + 1) / bars) * (uEnd - uStart);
    const i0 = clamp(Math.floor(f0 * n), 0, n - 1);
    const i1 = clamp(Math.ceil(f1 * n), i0 + 1, n);
    let maxP = 0;
    for (let j = i0; j < i1; j++) {
      const v = sourcePeaks[j] || 0;
      if (v > maxP) maxP = v;
    }
    res[i] = Number(clamp(maxP, 0, 1).toFixed(3));
  }
  return res;
}

/**
 * Decodes audio track from an imported video/audio Blob or ArrayBuffer inside the browser.
 * Returns `null` gracefully if the media has no audio track or cannot be decoded.
 */
export async function extractAudioFromMedia(
  input: Blob | ArrayBuffer,
  waveformBins = 320
): Promise<ExtractedMediaAudio | null> {
  const AC =
    typeof window !== 'undefined'
      ? (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
  if (!AC) return null;

  let arrayBuf: ArrayBuffer;
  try {
    arrayBuf = input instanceof ArrayBuffer ? input.slice(0) : await input.arrayBuffer();
  } catch {
    return null;
  }
  if (!arrayBuf || arrayBuf.byteLength < 64) return null;

  let ctx: AudioContext | null = null;
  try {
    ctx = new AC();
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    if (!decoded || decoded.length === 0 || decoded.numberOfChannels === 0) {
      return null;
    }
    const waveformPeaks = computeWaveformPeaks(decoded, waveformBins);
    // Check if audio has actual signal or pure zero-amplitude silence
    let hasAudibleSignal = false;
    for (let i = 0; i < waveformPeaks.length; i++) {
      if (waveformPeaks[i] > 0.005) {
        hasAudibleSignal = true;
        break;
      }
    }
    return {
      audioBuffer: decoded,
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
      duration: decoded.duration,
      waveformPeaks,
      hasAudibleSignal
    };
  } catch {
    // Video without audio track (e.g. silent screen recording) throws EncodingError in decodeAudioData -> return null cleanly
    return null;
  } finally {
    if (ctx) {
      try { await ctx.close(); } catch {}
    }
  }
}

export interface AssembleAudioOptions {
  /** Target sample rate in Hz (default 48000 for broadcast AAC) */
  sampleRate?: number;
  /** Output volume multiplier (0..2, default 1.0) */
  volume?: number;
  /** Mute audio completely (returns null) */
  muted?: boolean;
  /** Anti-click fade duration at clip cut edges in seconds (default 0.006s) */
  fadeSec?: number;
}

/**
 * Assembles non-linear edited stereo PCM matching `TimelineMapper` (trim, split, deleted pauses, per-clip speed).
 * Applies 6ms cosine edge ramps between cut boundaries so deleted pauses NEVER pop or click!
 */
export function assembleTimelineAudio(
  source: AudioSourceLike | null | undefined,
  clips: TimelineClip[],
  options?: AssembleAudioOptions
): AssembledAudioPCM | null {
  if (!source) return null;
  const muted = !!options?.muted;
  const volume = clamp(options?.volume ?? 1.0, 0, 2.0);
  if (muted || volume <= 0.001) return null;

  const src = extractChannels(source);
  if (src.numberOfFrames <= 0 || src.sampleRate <= 0) return null;

  const targetRate = options?.sampleRate ?? 48000;
  const mapper = new TimelineMapper(clips, src.duration);
  const totalOutDur = mapper.getTotalOutputDuration();
  if (totalOutDur <= 0.01) return null;

  const totalOutFrames = Math.max(1, Math.round(totalOutDur * targetRate));
  const outL = new Float32Array(totalOutFrames);
  const outR = new Float32Array(totalOutFrames);

  const srcL = src.channels[0];
  const srcR = src.channels.length > 1 ? src.channels[1] : src.channels[0];
  const fadeSamples = Math.max(1, Math.round((options?.fadeSec ?? 0.006) * targetRate));

  const segments = mapper.getSegments();
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    const startFrame = clamp(Math.round(seg.outputStart * targetRate), 0, totalOutFrames);
    const endFrame = clamp(Math.round(seg.outputEnd * targetRate), startFrame, totalOutFrames);
    const segLen = endFrame - startFrame;
    if (segLen <= 0) continue;

    const srcRate = src.sampleRate;
    const speed = seg.clip.speed;
    const srcStartSample = seg.clip.sourceStart * srcRate;
    const srcStep = (speed * srcRate) / targetRate;
    const maxSrcIdx = src.numberOfFrames - 1;
    const edgeFade = Math.min(fadeSamples, Math.floor(segLen * 0.25));

    for (let i = 0; i < segLen; i++) {
      const srcPos = srcStartSample + i * srcStep;
      if (srcPos < 0 || srcPos > maxSrcIdx) continue;

      const idx0 = Math.floor(srcPos);
      const idx1 = idx0 < maxSrcIdx ? idx0 + 1 : maxSrcIdx;
      const frac = srcPos - idx0;

      // Linear interpolated resample
      let sampleL = srcL[idx0] + (srcL[idx1] - srcL[idx0]) * frac;
      let sampleR = srcR[idx0] + (srcR[idx1] - srcR[idx0]) * frac;

      // Cosine edge de-click envelope at segment cut start/end
      let env = 1.0;
      if (edgeFade > 1) {
        if (i < edgeFade) {
          env = 0.5 - 0.5 * Math.cos((Math.PI * i) / edgeFade);
        } else if (i >= segLen - edgeFade) {
          const rem = segLen - 1 - i;
          env = 0.5 - 0.5 * Math.cos((Math.PI * rem) / edgeFade);
        }
      }

      // Apply gain + smooth soft-clip limiter above 0.96
      sampleL *= volume * env;
      sampleR *= volume * env;
      if (Math.abs(sampleL) > 0.96) sampleL = Math.tanh(sampleL);
      if (Math.abs(sampleR) > 0.96) sampleR = Math.tanh(sampleR);

      outL[startFrame + i] = sampleL;
      outR[startFrame + i] = sampleR;
    }
  }

  return {
    sampleRate: targetRate,
    numberOfChannels: 2,
    numberOfFrames: totalOutFrames,
    duration: totalOutFrames / targetRate,
    channels: [outL, outR]
  };
}

/**
 * Generates a clean stereo synthetic sine tone PCM buffer (great for automated audio sync tests!).
 */
export function createSyntheticTonePCM(
  durationSec: number,
  freqHz = 440,
  sampleRate = 48000,
  amplitude = 0.45
): AssembledAudioPCM {
  const frames = Math.max(1, Math.round(durationSec * sampleRate));
  const chL = new Float32Array(frames);
  const chR = new Float32Array(frames);
  const omega = (2 * Math.PI * freqHz) / sampleRate;
  const fade = Math.min(Math.round(sampleRate * 0.02), Math.floor(frames * 0.1));

  for (let i = 0; i < frames; i++) {
    let env = 1;
    if (fade > 1 && i < fade) env = i / fade;
    else if (fade > 1 && i >= frames - fade) env = (frames - 1 - i) / fade;
    const v = Math.sin(omega * i) * amplitude * env;
    chL[i] = v;
    chR[i] = v;
  }

  return {
    sampleRate,
    numberOfChannels: 2,
    numberOfFrames: frames,
    duration: frames / sampleRate,
    channels: [chL, chR]
  };
}

/**
 * Encodes stereo/mono PCM into a standards-compliant 16-bit PCM WAV binary (`RIFF` / `WAVE`).
 */
export function encodeWavBytes(pcm: AssembledAudioPCM): Uint8Array {
  const numCh = Math.min(2, Math.max(1, pcm.channels.length));
  const frames = pcm.numberOfFrames;
  const bytesPerSample = 2;
  const dataSize = frames * numCh * bytesPerSample;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true); // PCM fmt chunk size
  v.setUint16(20, 1, true);  // PCM format
  v.setUint16(22, numCh, true);
  v.setUint32(24, pcm.sampleRate, true);
  v.setUint32(28, pcm.sampleRate * numCh * bytesPerSample, true);
  v.setUint16(32, numCh * bytesPerSample, true);
  v.setUint16(34, 16, true);
  writeStr(36, 'data');
  v.setUint32(40, dataSize, true);

  let pos = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = clamp(pcm.channels[c][i] ?? 0, -1, 1);
      v.setInt16(pos, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
      pos += 2;
    }
  }
  return new Uint8Array(buf);
}
