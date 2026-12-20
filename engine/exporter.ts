/**
 * CineShot Studio v1.1 — Hardware-Accelerated WebCodecs H.264 + AAC MP4 + GIF89a + WebM Exporter
 *
 * - Primary MP4 path: Native browser WebCodecs `VideoEncoder` (H.264 High/Main/Baseline) +
 *   non-linear timeline-synced WebCodecs `AudioEncoder` (`mp4a.40.2` AAC 48kHz stereo 160kbps),
 *   muxed cleanly via `mp4-muxer` (`fastStart: 'in-memory'`, valid ISO BMFF `ftyp`/`moov`/`mdat`).
 * - Crisp Animated GIF path: Pure local `Gif89aEncoder` (Median-Cut 256-color palette + Bayer dithering + LZW).
 * - Graceful fallback: `MediaRecorder` WebM with synchronized AudioContext stream routing when audio exists.
 */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type {
  AssembledAudioPCM,
  ExportConfig,
  ExportProgress,
  ExportResult,
  ProjectState,
  RenderSources
} from './types.ts';
import { assembleTimelineAudio } from './audio-processor.ts';
import { CineShotCompositor, getOutputDimensions } from './compositor.ts';
import { Gif89aEncoder } from './gif-encoder.ts';
import { TimelineMapper } from './spring-camera.ts';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function defaultBitrate(width: number, height: number, fps: number): number {
  const pixels = width * height;
  if (pixels >= 3840 * 2160) return fps >= 60 ? 28_000_000 : 18_000_000;
  if (pixels >= 1920 * 1080) return fps >= 60 ? 11_000_000 : 8_000_000;
  return fps >= 60 ? 6_500_000 : 4_500_000;
}

async function seekVideoElement(video: HTMLVideoElement, targetSec: number): Promise<void> {
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetSec + 1;
  const clamped = Math.max(0, Math.min(dur - 0.001, targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.004 && video.readyState >= 2) {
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
    const timer = setTimeout(done, 450);
    video.addEventListener('seeked', done, { once: true });
    video.addEventListener('error', done, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      done();
    }
  });
}

async function syncVideoSources(sources: RenderSources, sourceTime: number): Promise<void> {
  const tasks: Promise<void>[] = [];
  if (typeof HTMLVideoElement !== 'undefined') {
    if (sources.screen instanceof HTMLVideoElement) {
      tasks.push(seekVideoElement(sources.screen, sourceTime));
    }
    if (sources.webcam instanceof HTMLVideoElement) {
      tasks.push(seekVideoElement(sources.webcam, sourceTime));
    }
  }
  if (tasks.length) await Promise.all(tasks);
}

export function isWebCodecsMp4Supported(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

export async function isWebCodecsAacSupported(): Promise<boolean> {
  return (await pickSupportedAacConfig()) !== null;
}

async function pickSupportedH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (!isWebCodecsMp4Supported()) return null;

  const codecs =
    width >= 3000 || height >= 2000
      ? ['avc1.640033', 'avc1.640032', 'avc1.4d0033', 'avc1.420033']
      : ['avc1.64002a', 'avc1.640028', 'avc1.4d002a', 'avc1.42001f'];

  const accelModes: HardwareAcceleration[] = ['prefer-hardware', 'no-preference', 'prefer-software'];

  for (const hardwareAcceleration of accelModes) {
    for (const codec of codecs) {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        avc: { format: 'avc' }
      };
      try {
        const support = await VideoEncoder.isConfigSupported(cfg);
        if (support.supported) {
          return support.config || cfg;
        }
      } catch {
        // try next profile
      }
    }
  }
  return null;
}

async function pickSupportedAacConfig(): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;

  const candidates: AudioEncoderConfig[] = [
    { codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 48000, bitrate: 160_000 },
    { codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 48000, bitrate: 128_000 },
    { codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 44100, bitrate: 128_000 }
  ];

  for (const cfg of candidates) {
    try {
      const sup = await AudioEncoder.isConfigSupported(cfg);
      if (sup.supported) return sup.config || cfg;
    } catch {
      // try next AAC config
    }
  }
  return null;
}

export interface ExportHooks {
  onProgress?: (progress: ExportProgress) => void;
  signal?: AbortSignal;
}

/**
 * Exports a CineShot ProjectState to a real local `.mp4` (H.264 + synced AAC audio), `.gif`, or `.webm` file.
 */
export async function exportProject(
  project: ProjectState,
  sources: RenderSources,
  config: ExportConfig,
  hooks?: ExportHooks
): Promise<ExportResult> {
  const signal = hooks?.signal;
  const emitProgress = (stage: ExportProgress['stage'], frame: number, totalFrames: number, startMs: number) => {
    if (!hooks?.onProgress) return;
    const elapsedMs = Math.max(1, performance.now() - startMs);
    const ratio = totalFrames > 0 ? Math.min(1, frame / totalFrames) : 0;
    const etaMs = frame > 0 ? Math.round((elapsedMs / frame) * Math.max(0, totalFrames - frame)) : 0;
    hooks.onProgress({
      stage,
      frame,
      totalFrames,
      percent: Math.round(ratio * 100),
      elapsedMs: Math.round(elapsedMs),
      etaMs
    });
  };

  const mapper = new TimelineMapper(project.clips, project.sourceDuration);
  const totalDuration = Math.max(0.2, mapper.getTotalOutputDuration());
  const exportProjectState: ProjectState = {
    ...project,
    aspectRatio: config.aspectRatio || project.aspectRatio
  };
  const compositor = new CineShotCompositor();
  const baseName = (project.name || 'cineshot-demo')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'cineshot-demo';

  // Pause HTMLVideoElements during deterministic frame stepping
  if (typeof HTMLVideoElement !== 'undefined') {
    if (sources.screen instanceof HTMLVideoElement) sources.screen.pause();
    if (sources.webcam instanceof HTMLVideoElement) sources.webcam.pause();
  }

  // Resolve effective audio source & mute/volume controls
  const rawAudio = config.audioTrack !== undefined ? config.audioTrack : (sources.audio ?? null);
  const audioMuted = config.audioMuted !== undefined ? config.audioMuted : !!project.audio?.muted;
  const audioVolume = config.audioVolume !== undefined ? config.audioVolume : (project.audio?.volume ?? 1.0);

  // ==================== Path A: Animated GIF89a Export ====================
  if (config.format === 'gif') {
    const startMs = performance.now();
    const targetFps = Math.max(8, Math.min(24, Math.round(config.gifFps ?? 15)));
    const rawDims = getOutputDimensions(exportProjectState.aspectRatio, config.resolution);
    const maxW = Math.max(320, Math.min(960, Math.round(config.gifWidth ?? 720)));
    const scale = Math.min(1, maxW / rawDims.width);
    const width = Math.max(2, Math.round(rawDims.width * scale) & ~1);
    const height = Math.max(2, Math.round(rawDims.height * scale) & ~1);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Failed to create 2D canvas context for GIF export');

    const totalFrames = Math.max(2, Math.ceil(totalDuration * targetFps));
    const delayMs = Math.round(1000 / targetFps);
    const encoder = new Gif89aEncoder(width, height);

    emitProgress('preparing', 0, totalFrames, startMs);

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      const outTime = Math.min(totalDuration, f / targetFps);
      const mapped = mapper.outputToSource(outTime);
      await syncVideoSources(sources, mapped.sourceTime);

      compositor.renderFrame(ctx, exportProjectState, sources, width, height, {
        outputTime: outTime,
        watermark: config.watermark,
        splitComparison: config.splitComparison
      });
      const imgData = ctx.getImageData(0, 0, width, height);
      encoder.addFrame(imgData.data, delayMs);

      emitProgress('encoding', f + 1, totalFrames, startMs);
      if (f % 3 === 0) await sleep(0);
    }

    emitProgress('muxing', totalFrames, totalFrames, startMs);
    const bytes = encoder.finish();
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/gif' });
    emitProgress('done', totalFrames, totalFrames, startMs);

    return {
      blob,
      bytes,
      format: 'gif',
      mimeType: 'image/gif',
      filename: `${baseName}-${width}x${height}.gif`,
      width,
      height,
      fps: targetFps,
      duration: totalDuration,
      encoderUsed: 'gif89a-lzw',
      hasAudio: false,
      audioCodec: 'none'
    };
  }

  // ==================== Path B: WebCodecs H.264 + AAC MP4 (Primary) ====================
  const { width, height } = getOutputDimensions(exportProjectState.aspectRatio, config.resolution);
  const fps = config.fps === 60 ? 60 : 30;
  const bitrate = config.bitrate || defaultBitrate(width, height, fps);

  if (config.format === 'mp4') {
    const videoCfg = await pickSupportedH264Config(width, height, fps, bitrate);
    if (videoCfg) {
      const startMs = performance.now();
      const totalFrames = Math.max(2, Math.ceil(totalDuration * fps));
      emitProgress('preparing', 0, totalFrames, startMs);

      // Proactively probe AAC support & assemble timeline-edited audio BEFORE initializing mp4-muxer!
      let aacCfg: AudioEncoderConfig | null = null;
      let assembledAudio: AssembledAudioPCM | null = null;
      if (rawAudio && !audioMuted && audioVolume > 0.001) {
        aacCfg = await pickSupportedAacConfig();
        if (aacCfg) {
          assembledAudio = assembleTimelineAudio(rawAudio, exportProjectState.clips, {
            sampleRate: aacCfg.sampleRate || 48000,
            volume: audioVolume,
            muted: audioMuted
          });
        }
      }
      const includeAac = !!(aacCfg && assembledAudio && assembledAudio.numberOfFrames > 0);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Failed to create 2D canvas context for MP4 export');

      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: {
          codec: 'avc',
          width,
          height
        },
        audio: includeAac && aacCfg
          ? {
              codec: 'aac',
              numberOfChannels: aacCfg.numberOfChannels,
              sampleRate: aacCfg.sampleRate
            }
          : undefined,
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset'
      });

      let encoderError: Error | null = null;
      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => {
          muxer.addVideoChunk(chunk, meta);
        },
        error: (err) => {
          encoderError = err instanceof Error ? err : new Error(String(err));
        }
      });
      videoEncoder.configure(videoCfg);

      const frameDurationUs = Math.round(1_000_000 / fps);
      const keyFrameInterval = fps * 2;

      try {
        for (let f = 0; f < totalFrames; f++) {
          if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
          if (encoderError) throw encoderError;

          while (videoEncoder.encodeQueueSize > 8) {
            await sleep(8);
            if (encoderError) throw encoderError;
          }

          const outTime = Math.min(totalDuration, f / fps);
          const mapped = mapper.outputToSource(outTime);
          await syncVideoSources(sources, mapped.sourceTime);

          compositor.renderFrame(ctx, exportProjectState, sources, width, height, {
            outputTime: outTime,
            watermark: config.watermark,
            splitComparison: config.splitComparison
          });

          const vf = new VideoFrame(canvas, {
            timestamp: f * frameDurationUs,
            duration: frameDurationUs
          });
          videoEncoder.encode(vf, { keyFrame: f % keyFrameInterval === 0 });
          vf.close();

          if (f % 2 === 0 || f === totalFrames - 1) {
            emitProgress('encoding', f + 1, totalFrames, startMs);
          }
          if (f % 8 === 0) await sleep(0);
        }

        emitProgress('muxing', totalFrames, totalFrames, startMs);
        await videoEncoder.flush();
        videoEncoder.close();
        if (encoderError) throw encoderError;

        if (includeAac && aacCfg && assembledAudio) {
          await encodeAssembledAudioToMuxer(assembledAudio, aacCfg, muxer, signal);
        }

        muxer.finalize();
      } catch (err) {
        try { videoEncoder.close(); } catch {}
        throw err;
      }

      const bytes = new Uint8Array(target.buffer);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
      emitProgress('done', totalFrames, totalFrames, startMs);

      return {
        blob,
        bytes,
        format: 'mp4',
        mimeType: 'video/mp4',
        filename: `${baseName}-${width}x${height}-${fps}fps.mp4`,
        width,
        height,
        fps,
        duration: totalDuration,
        encoderUsed: 'webcodecs-h264',
        hasAudio: includeAac,
        audioCodec: includeAac ? 'aac' : 'none'
      };
    }
  }

  // ==================== Path C: MediaRecorder WebM Fallback (with optional synced AudioContext stream) ====================
  const assembledForWebM =
    rawAudio && !audioMuted && audioVolume > 0.001
      ? assembleTimelineAudio(rawAudio, exportProjectState.clips, {
          sampleRate: 48000,
          volume: audioVolume,
          muted: audioMuted
        })
      : null;

  return exportViaMediaRecorderWebM(
    exportProjectState,
    sources,
    compositor,
    mapper,
    totalDuration,
    width,
    height,
    fps,
    bitrate,
    baseName,
    config,
    assembledForWebM,
    emitProgress,
    signal
  );
}

async function encodeAssembledAudioToMuxer(
  pcm: AssembledAudioPCM,
  aacCfg: AudioEncoderConfig,
  muxer: Muxer<ArrayBufferTarget>,
  signal?: AbortSignal
): Promise<void> {
  let audioErr: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      audioErr = err instanceof Error ? err : new Error(String(err));
    }
  });
  encoder.configure(aacCfg);

  const channels = aacCfg.numberOfChannels;
  const sampleRate = pcm.sampleRate;
  const totalFrames = pcm.numberOfFrames;
  const chunkFrames = 1024;

  try {
    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (audioErr) throw audioErr;
      while (encoder.encodeQueueSize > 16) {
        await sleep(4);
        if (audioErr) throw audioErr;
      }

      const count = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(count * channels);
      for (let ch = 0; ch < channels; ch++) {
        const srcCh = pcm.channels[ch] || pcm.channels[0];
        planar.set(srcCh.subarray(offset, offset + count), ch * count);
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: count,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar
      });
      encoder.encode(audioData);
      audioData.close();
    }
    await encoder.flush();
    if (audioErr) throw audioErr;
  } finally {
    try { encoder.close(); } catch {}
  }
}

async function exportViaMediaRecorderWebM(
  project: ProjectState,
  sources: RenderSources,
  compositor: CineShotCompositor,
  mapper: TimelineMapper,
  totalDuration: number,
  width: number,
  height: number,
  fps: number,
  bitrate: number,
  baseName: string,
  config: ExportConfig,
  assembledAudio: AssembledAudioPCM | null,
  emitProgress: (stage: ExportProgress['stage'], frame: number, totalFrames: number, startMs: number) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Neither WebCodecs VideoEncoder nor MediaRecorder is supported in this browser.');
  }
  const startMs = performance.now();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Failed to create canvas context for WebM export');

  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let audioSrcNode: AudioBufferSourceNode | null = null;
  let hasAudio = false;

  if (assembledAudio && assembledAudio.numberOfFrames > 0 && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext({ sampleRate: assembledAudio.sampleRate });
      const buf = audioCtx.createBuffer(assembledAudio.numberOfChannels, assembledAudio.numberOfFrames, assembledAudio.sampleRate);
      for (let c = 0; c < assembledAudio.numberOfChannels; c++) {
        buf.getChannelData(c).set(assembledAudio.channels[c]);
      }
      const dest = audioCtx.createMediaStreamDestination();
      audioSrcNode = audioCtx.createBufferSource();
      audioSrcNode.buffer = buf;
      audioSrcNode.connect(dest);
      tracks.push(...dest.stream.getAudioTracks());
      hasAudio = true;
    } catch {
      hasAudio = false;
    }
  }

  const combinedStream = new MediaStream(tracks);
  const mimeType = hasAudio
    ? (MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm')
    : (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm');

  const recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: bitrate });
  const parts: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) parts.push(ev.data);
  };

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  const totalFrames = Math.max(2, Math.ceil(totalDuration * fps));
  emitProgress('preparing', 0, totalFrames, startMs);
  recorder.start(250);
  if (audioSrcNode && audioCtx) {
    try {
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      audioSrcNode.start(0);
    } catch {}
  }

  const frameIntervalMs = 1000 / fps;
  try {
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        recorder.stop();
        throw new DOMException('Export cancelled', 'AbortError');
      }
      const t0 = performance.now();
      const outTime = Math.min(totalDuration, f / fps);
      const mapped = mapper.outputToSource(outTime);
      await syncVideoSources(sources, mapped.sourceTime);
      compositor.renderFrame(ctx, project, sources, width, height, {
        outputTime: outTime,
        watermark: config.watermark,
        splitComparison: config.splitComparison
      });
      emitProgress('encoding', f + 1, totalFrames, startMs);
      const spent = performance.now() - t0;
      if (spent < frameIntervalMs) await sleep(frameIntervalMs - spent);
    }

    emitProgress('muxing', totalFrames, totalFrames, startMs);
    recorder.stop();
    await stopped;
  } finally {
    try { audioSrcNode?.stop(); } catch {}
    try { await audioCtx?.close(); } catch {}
    combinedStream.getTracks().forEach((tr) => tr.stop());
  }

  const blob = new Blob(parts, { type: 'video/webm' });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  emitProgress('done', totalFrames, totalFrames, startMs);

  return {
    blob,
    bytes,
    format: 'webm',
    mimeType: 'video/webm',
    filename: `${baseName}-${width}x${height}-${fps}fps.webm`,
    width,
    height,
    fps,
    duration: totalDuration,
    encoderUsed: 'mediarecorder-webm',
    hasAudio,
    audioCodec: hasAudio ? 'opus' : 'none'
  };
}
