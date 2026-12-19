/**
 * CineShot Studio — Hardware-Accelerated WebCodecs H.264 MP4 + GIF89a + WebM Exporter
 *
 * - Primary MP4 path: Native browser WebCodecs `VideoEncoder` (auto-probing H.264 High/Main/Baseline
 *   with hardware acceleration + software fallback) muxed via bundled `mp4-muxer` (`fastStart: 'in-memory'`,
 *   producing valid `-movflags +faststart` ISO BMFF `ftyp`/`moov`/`mdat` MP4s ready for X, Reddit, YouTube).
 * - Crisp Animated GIF path: Pure local `Gif89aEncoder` (Median-Cut 256-color palette + Bayer dithering + LZW).
 * - Graceful fallback: `MediaRecorder` WebM if a browser lacks WebCodecs `VideoEncoder`.
 */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type {
  ExportConfig,
  ExportProgress,
  ExportResult,
  ProjectState,
  RenderSources
} from './types.ts';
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

export interface ExportHooks {
  onProgress?: (progress: ExportProgress) => void;
  signal?: AbortSignal;
}

/**
 * Exports a CineShot ProjectState to a real local `.mp4`, `.gif`, or `.webm` file.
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
      if (f % 3 === 0) await sleep(0); // keep UI responsive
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
      encoderUsed: 'gif89a-lzw'
    };
  }

  // ==================== Path B: WebCodecs H.264 MP4 (Primary) ====================
  const { width, height } = getOutputDimensions(exportProjectState.aspectRatio, config.resolution);
  const fps = config.fps === 60 ? 60 : 30;
  const bitrate = config.bitrate || defaultBitrate(width, height, fps);

  if (config.format === 'mp4') {
    const videoCfg = await pickSupportedH264Config(width, height, fps, bitrate);
    if (videoCfg) {
      const startMs = performance.now();
      const totalFrames = Math.max(2, Math.ceil(totalDuration * fps));
      emitProgress('preparing', 0, totalFrames, startMs);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Failed to create 2D canvas context for MP4 export');

      const hasAudio =
        !!config.audioTrack &&
        typeof AudioEncoder !== 'undefined' &&
        typeof AudioData !== 'undefined';

      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: {
          codec: 'avc',
          width,
          height
        },
        audio: hasAudio && config.audioTrack
          ? {
              codec: 'aac',
              numberOfChannels: Math.min(2, config.audioTrack.numberOfChannels),
              sampleRate: config.audioTrack.sampleRate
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
      const keyFrameInterval = fps * 2; // 2-second GOP for smooth X/web seeking

      try {
        for (let f = 0; f < totalFrames; f++) {
          if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
          if (encoderError) throw encoderError;

          // Backpressure guard so memory stays flat even at 4K 60fps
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

        // Optional AAC audio track muxing
        if (hasAudio && config.audioTrack) {
          await encodeAudioBufferToMuxer(config.audioTrack, totalDuration, muxer);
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
        encoderUsed: 'webcodecs-h264'
      };
    }
  }

  // ==================== Path C: MediaRecorder WebM Fallback ====================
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
    emitProgress,
    signal
  );
}

async function encodeAudioBufferToMuxer(
  audioBuffer: AudioBuffer,
  maxDurationSec: number,
  muxer: Muxer<ArrayBufferTarget>
): Promise<void> {
  const channels = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const cfg: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    numberOfChannels: channels,
    sampleRate,
    bitrate: 128_000
  };
  const sup = await AudioEncoder.isConfigSupported(cfg);
  if (!sup.supported) return;

  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: () => {}
  });
  encoder.configure(cfg);

  const totalFrames = Math.min(audioBuffer.length, Math.floor(maxDurationSec * sampleRate));
  const chunkFrames = 1024;
  for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
    const count = Math.min(chunkFrames, totalFrames - offset);
    const planar = new Float32Array(count * channels);
    for (let ch = 0; ch < channels; ch++) {
      planar.set(audioBuffer.getChannelData(ch).subarray(offset, offset + count), ch * count);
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
  encoder.close();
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

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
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

  const frameIntervalMs = 1000 / fps;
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
  stream.getTracks().forEach((tr) => tr.stop());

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
    encoderUsed: 'mediarecorder-webm'
  };
}
