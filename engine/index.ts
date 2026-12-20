/**
 * CineShot Studio — Frozen Core Engine Public Contract (`@cineshot/engine`)
 * Consumed by @office (UI studio), @invoice (desktop + marketing videos), and automated tests.
 */
export * from './types.ts';
export {
  SPRING_PRESETS,
  SpringCameraEngine,
  TimelineMapper,
  splitClipAtOutputTime,
  deleteClipById,
  updateClipSpeed,
  trimClipBounds,
  sampleCursorTrack,
  generateAutoZoomsFromClicks
} from './spring-camera.ts';
export {
  WALLPAPERS,
  getWallpaperById,
  renderWallpaperToContext,
  createFilmGrainTile
} from './wallpapers.ts';
export {
  CineShotCompositor,
  getOutputDimensions
} from './compositor.ts';
export {
  DEMO_DURATION,
  DEMO_WIDTH,
  DEMO_HEIGHT,
  createDemoCursorTrack,
  createDemoKeyEvents,
  createDemoZoomKeyframes,
  createDemoCaptions,
  drawDemoSaaSFrame,
  drawDemoWebcamAvatar
} from './demo-generator.ts';
export { Gif89aEncoder } from './gif-encoder.ts';
export {
  computeWaveformPeaks,
  sliceWaveformForRange,
  extractAudioFromMedia,
  assembleTimelineAudio,
  createSyntheticTonePCM,
  encodeWavBytes
} from './audio-processor.ts';
export type { AudioSourceLike, AssembleAudioOptions } from './audio-processor.ts';
export {
  analyzeMotionHotspots,
  analyzeMotionFrames,
  computeFrameMotionActivity,
  clusterMotionFramesToKeyframes
} from './motion-analyzer.ts';
export type { MotionAnalysisSource, SampledRgbaFrame } from './motion-analyzer.ts';
export { exportProject, isWebCodecsMp4Supported, isWebCodecsAacSupported } from './exporter.ts';
export type { ExportHooks } from './exporter.ts';
export { CineShotRecorder } from './recorder.ts';
export {
  PRODUCT_SKU,
  STUDIO_PUBLIC_KEY_HEX,
  STORE_URL_PLACEHOLDER,
  verifyCineShotKeySync,
  CineShotLicenseManager
} from './license.ts';

import type {
  AudioConfig,
  CursorStyle,
  FrameStyle,
  ProjectState,
  RenderSources,
  WebcamConfig
} from './types.ts';
import {
  DEMO_DURATION,
  DEMO_HEIGHT,
  DEMO_WIDTH,
  createDemoCaptions,
  createDemoCursorTrack,
  createDemoKeyEvents,
  createDemoZoomKeyframes,
  drawDemoSaaSFrame,
  drawDemoWebcamAvatar
} from './demo-generator.ts';

export function createDefaultFrameStyle(): FrameStyle {
  return {
    wallpaperId: 'sonoma-horizon',
    solidColor: '#0e1117',
    customBackdropUrl: null,
    padding: 0.085,
    borderRadius: 18,
    shadowIntensity: 0.82,
    windowFrame: 'macos-dark',
    windowTitle: 'PulseMetrics',
    windowUrl: 'app.pulsemetrics.io/overview',
    tilt3D: true,
    tiltStrength: 0.55,
    filmGrain: 0.14,
    motionBlur: true,
    motionBlurStrength: 0.65
  };
}

export function createDefaultCursorStyle(): CursorStyle {
  return {
    visible: true,
    size: 1.15,
    smoothness: 0.72,
    clickRipples: true,
    rippleColor: '#38bdf8',
    spotlight: false,
    spotlightDim: 0.45,
    showKeyBadges: true
  };
}

export function createDefaultWebcamConfig(): WebcamConfig {
  return {
    enabled: true,
    shape: 'circle',
    corner: 'bottom-right',
    customX: 0.88,
    customY: 0.82,
    size: 0.18,
    autoShrinkOnZoom: true,
    shrinkFactor: 0.68,
    mirror: true,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.78)',
    shadow: true
  };
}

export function createDefaultAudioConfig(waveformPeaks?: Float32Array | number[] | null): AudioConfig {
  const peaksArr = waveformPeaks ? Array.from(waveformPeaks) : undefined;
  return {
    enabled: !!(peaksArr && peaksArr.length > 0),
    muted: false,
    volume: 1.0,
    waveformPeaks: peaksArr
  };
}

/**
 * Creates a ready-to-play 14s 1920x1080 demo project with pre-baked spring zooms,
 * click ripples, keycap HUD badges, captions, and studio presenter webcam bubble!
 */
export function createDemoProject(): { project: ProjectState; sources: RenderSources } {
  const project: ProjectState = {
    id: 'proj_demo_pulsemetrics',
    name: 'PulseMetrics Product Demo',
    aspectRatio: '16:9',
    sourceWidth: DEMO_WIDTH,
    sourceHeight: DEMO_HEIGHT,
    sourceDuration: DEMO_DURATION,
    isDemoSource: true,
    clips: [
      {
        id: 'clip_demo_1',
        sourceStart: 0,
        sourceEnd: DEMO_DURATION,
        speed: 1.0,
        label: 'PulseMetrics 1080p Demo'
      }
    ],
    zoomKeyframes: createDemoZoomKeyframes(),
    captions: createDemoCaptions(),
    cursorTrack: createDemoCursorTrack(),
    keyEvents: createDemoKeyEvents(),
    frame: createDefaultFrameStyle(),
    cursor: createDefaultCursorStyle(),
    webcam: createDefaultWebcamConfig(),
    audio: createDefaultAudioConfig()
  };

  const sources: RenderSources = {
    screen: drawDemoSaaSFrame,
    webcam: drawDemoWebcamAvatar,
    customBackdrop: null,
    audio: null
  };

  return { project, sources };
}

/**
 * Creates a clean ProjectState from an imported MP4/WebM video file or live RecordingResult.
 */
export function createMediaProject(params: {
  name?: string;
  width: number;
  height: number;
  duration: number;
  cursorTrack?: ProjectState['cursorTrack'];
  keyEvents?: ProjectState['keyEvents'];
  zoomKeyframes?: ProjectState['zoomKeyframes'];
  hasWebcam?: boolean;
  waveformPeaks?: Float32Array | number[] | null;
}): ProjectState {
  const safeDur = Math.max(0.5, params.duration || 10);
  return {
    id: 'proj_' + Date.now().toString(36),
    name: params.name || 'Screen Recording',
    aspectRatio: '16:9',
    sourceWidth: Math.max(160, params.width || 1920),
    sourceHeight: Math.max(120, params.height || 1080),
    sourceDuration: safeDur,
    isDemoSource: false,
    clips: [
      {
        id: 'clip_1',
        sourceStart: 0,
        sourceEnd: safeDur,
        speed: 1.0,
        label: params.name || 'Main Recording'
      }
    ],
    zoomKeyframes: params.zoomKeyframes ?? [],
    captions: [],
    cursorTrack: params.cursorTrack ?? [],
    keyEvents: params.keyEvents ?? [],
    frame: {
      ...createDefaultFrameStyle(),
      windowTitle: params.name || 'CineShot Recording',
      windowUrl: 'cineshot.studio/recording'
    },
    cursor: {
      ...createDefaultCursorStyle(),
      visible: (params.cursorTrack?.length ?? 0) > 0
    },
    webcam: {
      ...createDefaultWebcamConfig(),
      enabled: !!params.hasWebcam
    },
    audio: createDefaultAudioConfig(params.waveformPeaks)
  };
}
