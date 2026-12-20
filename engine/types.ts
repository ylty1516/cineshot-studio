/**
 * CineShot Studio — Core Engine TypeScript Contract
 * Shared strictly between @lottery (engine), @office (UI), and @invoice (desktop + marketing videos).
 */

export type AspectRatio = '16:9' | '1:1' | '4:3' | '9:16';
export type ResolutionPreset = '720p' | '1080p' | '4k';
export type SpringPreset = 'snappy' | 'silky' | 'cinematic';
export type WindowFrameStyle = 'none' | 'macos-dark' | 'macos-light' | 'windows-11';
export type WebcamShape = 'circle' | 'squircle' | 'rounded';
export type WebcamCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'custom';
export type CaptionPosition = 'bottom' | 'top' | 'center';
export type CaptionStyle = 'apple-glass' | 'bold-pill' | 'minimal';
export type ExportFormat = 'mp4' | 'gif' | 'webm';
export type EditionMode = 'demo' | 'pro' | 'oss';

export interface TimelineClip {
  id: string;
  /** Start timestamp in original source media (seconds) */
  sourceStart: number;
  /** End timestamp in original source media (seconds) */
  sourceEnd: number;
  /** Playback speed multiplier (0.5 to 4.0) */
  speed: number;
  /** Optional label for UI track display */
  label?: string;
}

export interface ZoomKeyframe {
  id: string;
  /** Start time on the OUTPUT timeline (seconds) */
  time: number;
  /** Total hold + transition duration on the OUTPUT timeline (seconds) */
  duration: number;
  /** Zoom magnification factor (1.0 to 3.5) */
  scale: number;
  /** Normalized focal point X on source video (0.0 = left, 1.0 = right) */
  targetX: number;
  /** Normalized focal point Y on source video (0.0 = top, 1.0 = bottom) */
  targetY: number;
  /** Physics feel preset */
  preset: SpringPreset;
}

export interface CaptionItem {
  id: string;
  /** Output timeline start time (seconds) */
  startTime: number;
  /** Output timeline end time (seconds) */
  endTime: number;
  text: string;
  position: CaptionPosition;
  style: CaptionStyle;
}

export interface CursorPoint {
  /** Timestamp in source video time (seconds) */
  time: number;
  /** Normalized X (0..1) relative to source video width */
  x: number;
  /** Normalized Y (0..1) relative to source video height */
  y: number;
  /** True while primary mouse button is held down */
  pressed?: boolean;
  /** Non-empty unique ID on exact click down moment for ripple rings & auto-zoom */
  clickId?: string;
}

export interface KeyBadgeEvent {
  /** Source time (seconds) */
  time: number;
  /** Display duration (seconds) */
  duration: number;
  /** Keys to display, e.g. ['⌘', 'K'] or ['Ctrl', 'S'] */
  keys: string[];
}

export interface FrameStyle {
  /** Built-in wallpaper ID from WALLPAPERS, or 'custom' / 'solid' */
  wallpaperId: string;
  /** Optional custom solid background hex when wallpaperId === 'solid' */
  solidColor: string;
  /** Optional uploaded custom backdrop data URL or blob URL */
  customBackdropUrl: string | null;
  /** Padding around framed screen as fraction of output canvas min dimension (0..0.24) */
  padding: number;
  /** Corner radius in logical px at 1080p reference (0..40) */
  borderRadius: number;
  /** Multi-layer ambient + contact drop shadow intensity (0..1) */
  shadowIntensity: number;
  /** Window frame bezel */
  windowFrame: WindowFrameStyle;
  /** Editable browser/app title shown in window chrome */
  windowTitle: string;
  /** Editable URL pill shown in macOS/Windows browser chrome */
  windowUrl: string;
  /** Pro feature: Subtle 3D perspective tilt responding to pan velocity & static elegance */
  tilt3D: boolean;
  /** Tilt strength (0..1) */
  tiltStrength: number;
  /** Subtle organic film grain overlay on backdrop (0..1) */
  filmGrain: number;
  /** Pro feature: Velocity-based directional motion blur during fast spring camera swoops */
  motionBlur: boolean;
  /** Motion blur strength (0..1) */
  motionBlurStrength: number;
}

export interface CursorStyle {
  visible: boolean;
  /** Scale multiplier (0.7..2.0) */
  size: number;
  /** Exponential cursor smoothing (0 = raw, 1 = ultra-smooth glide) */
  smoothness: number;
  clickRipples: boolean;
  rippleColor: string;
  /** Dim everything except spotlight circle around cursor */
  spotlight: boolean;
  spotlightDim: number;
  /** Render floating macOS/Windows keycap badges */
  showKeyBadges: boolean;
}

export interface WebcamConfig {
  enabled: boolean;
  shape: WebcamShape;
  corner: WebcamCorner;
  /** Custom normalized X center (0.08..0.92) when corner === 'custom' */
  customX: number;
  /** Custom normalized Y center (0.08..0.92) when corner === 'custom' */
  customY: number;
  /** Diameter/width as fraction of output canvas height (0.10..0.34) */
  size: number;
  /** Pro feature: smoothly shrink webcam bubble while camera zooms in */
  autoShrinkOnZoom: boolean;
  /** Minimum scale factor at max zoom (0.5..0.85) */
  shrinkFactor: number;
  mirror: boolean;
  borderWidth: number;
  borderColor: string;
  shadow: boolean;
}

export interface AssembledAudioPCM {
  sampleRate: number;
  numberOfChannels: number;
  numberOfFrames: number;
  duration: number;
  channels: Float32Array[];
}

export interface ExtractedMediaAudio {
  audioBuffer: AudioBuffer;
  sampleRate: number;
  channels: number;
  duration: number;
  waveformPeaks: Float32Array;
  hasAudibleSignal: boolean;
}

export interface AudioConfig {
  /** Whether source media has an audio track available */
  enabled: boolean;
  /** Mute audio during preview & export */
  muted: boolean;
  /** Gain multiplier (0.0 to 2.0, default 1.0) */
  volume: number;
  /** Normalized 0..1 waveform peak bars (200–400 bins) for timeline rendering */
  waveformPeaks?: number[];
}

export interface MotionAnalysisProgress {
  /** Overall scan completion percentage (0..100) */
  percent: number;
  /** Current sampled frame index (1-based) */
  sampleIndex: number;
  /** Total frames to sample along edited timeline */
  totalSamples: number;
  /** Output timeline timestamp currently scanned (seconds) */
  outputTime: number;
  stage: 'sampling' | 'clustering' | 'done';
}

export interface MotionAnalyzerOptions {
  /** Downscale analysis width (default 160) */
  sampleWidth?: number;
  /** Downscale analysis height (default 90) */
  sampleHeight?: number;
  /** Sampling frame rate along edited output timeline (default 2.5 fps, auto-bumps to 3.0 on short <=10s clips) */
  sampleFps?: number;
  /** Upper bound on sampled frames so long recordings still finish in <2s (default 54) */
  maxSamples?: number;
  /** Maximum zoom keyframes to generate (default 5) */
  maxHotspots?: number;
  /** Minimum zoom scale for detected UI bursts (default 1.65) */
  minScale?: number;
  /** Maximum zoom scale for tight UI bursts (default 2.25) */
  maxScale?: number;
  /** Default spring physics preset for generated keyframes (default 'silky') */
  preset?: SpringPreset;
  /** Minimum breathing gap between consecutive keyframes in seconds (default 0.65) */
  minGapSec?: number;
  /** Pixel diff noise floor (0..255, default 18) to ignore codec shimmer & cursor blink */
  noiseThreshold?: number;
  /** Fallback source duration if clips are empty */
  fallbackDuration?: number;
  /** Live scanning progress hook for UI progress bar */
  onProgress?: (progress: MotionAnalysisProgress) => void;
  /** Optional AbortSignal to cancel scanning cleanly */
  signal?: AbortSignal;
}

export interface MotionFrameActivity {
  /** Output timeline timestamp (seconds) */
  outputTime: number;
  /** Source media timestamp (seconds) */
  sourceTime: number;
  /** Fraction of sampled pixels exceeding noiseThreshold (0..1) */
  changedRatio: number;
  /** Mean normalized diff energy across the frame (0..1) */
  energy: number;
  /** Strongest localized 16x9 spatial cell energy (0..1) */
  peakCellEnergy: number;
  /** Energy-weighted local hotspot centroid X (0..1) */
  centroidX: number;
  /** Energy-weighted local hotspot centroid Y (0..1) */
  centroidY: number;
  /** Weighted spatial spread radius around hotspot (0..0.7) */
  spread: number;
  /** True when frame represents a full-screen page jump / scene cut / clip splice */
  isSceneCut: boolean;
}

export interface MotionHotspotCluster {
  startTime: number;
  endTime: number;
  peakTime: number;
  centroidX: number;
  centroidY: number;
  spread: number;
  peakEnergy: number;
  score: number;
  frameCount: number;
}

export interface MotionAnalysisResult {
  keyframes: ZoomKeyframe[];
  hotspots: MotionHotspotCluster[];
  frames: MotionFrameActivity[];
  sampledFrames: number;
  totalOutputDuration: number;
  elapsedMs: number;
}

export interface SplitComparisonState {
  enabled: boolean;
  /** Normalized horizontal split line position (0.05..0.95) */
  position: number;
  beforeLabel?: string;
  afterLabel?: string;
}

export interface ProjectState {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  sourceWidth: number;
  sourceHeight: number;
  sourceDuration: number;
  isDemoSource: boolean;
  clips: TimelineClip[];
  zoomKeyframes: ZoomKeyframe[];
  captions: CaptionItem[];
  cursorTrack: CursorPoint[];
  keyEvents: KeyBadgeEvent[];
  frame: FrameStyle;
  cursor: CursorStyle;
  webcam: WebcamConfig;
  /** v1.1 Audio track settings & normalized waveform peaks (optional for backwards compatibility) */
  audio?: AudioConfig;
}

export interface CameraSample {
  /** Active zoom magnification (1.0..3.5) */
  scale: number;
  /** Normalized focal point X (0..1) */
  focusX: number;
  /** Normalized focal point Y (0..1) */
  focusY: number;
  /** Normalized horizontal velocity (units/sec) for motion blur & 3D tilt */
  vx: number;
  /** Normalized vertical velocity (units/sec) */
  vy: number;
  /** Scale velocity (scale-units/sec) */
  vScale: number;
}

export interface SpringParams {
  stiffness: number;
  damping: number;
  mass: number;
}

export interface WallpaperDefinition {
  id: string;
  name: string;
  category: 'apple' | 'studio' | 'minimal' | 'mesh';
  proOnly: boolean;
  /** CSS gradient preview swatch for instant UI thumbnails */
  previewCss: string;
  /** Primary stops for procedural 4K Canvas renderer */
  baseColors: [string, string, string];
  blobs: Array<{
    x: number;
    y: number;
    r: number;
    color: string;
    alpha: number;
  }>;
  gridOverlay?: boolean;
  vignetteStrength?: number;
}

export interface RenderSources {
  /** Either an HTMLVideoElement, HTMLCanvasElement, ImageBitmap, or procedural draw callback */
  screen: HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap | ((ctx: CanvasRenderingContext2D, sourceTime: number, width: number, height: number) => void);
  /** Optional webcam video/canvas/procedural presenter bubble */
  webcam?: HTMLVideoElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap | ((ctx: CanvasRenderingContext2D, sourceTime: number, size: number) => void) | null;
  /** Optional custom backdrop image element/bitmap */
  customBackdrop?: HTMLImageElement | HTMLCanvasElement | ImageBitmap | null;
  /** v1.1 Optional decoded audio source (AudioBuffer or assembled PCM) for timeline-synced AAC/WebM export */
  audio?: AudioBuffer | AssembledAudioPCM | null;
}

export interface RenderOptions {
  /** Output timeline time in seconds */
  outputTime: number;
  /** Whether to show subtle free watermark pill */
  watermark?: boolean;
  /** Optional Before/After split-screen comparison state */
  splitComparison?: SplitComparisonState;
  /** Optional zoom crosshair editor overlay (never drawn during export) */
  editorOverlay?: {
    showCrosshair?: boolean;
    crosshairX?: number;
    crosshairY?: number;
  };
}

export interface ExportConfig {
  format: ExportFormat;
  resolution: ResolutionPreset;
  fps: 30 | 60;
  aspectRatio: AspectRatio;
  /** Target video bitrate in bits/sec (auto-computed if omitted) */
  bitrate?: number;
  /** GIF frame rate (10..24, default 15) */
  gifFps?: number;
  /** GIF max width (480..960, default 720) */
  gifWidth?: number;
  /** Show subtle free-tier pill badge */
  watermark: boolean;
  /** Optional audio source (overrides sources.audio if provided) */
  audioTrack?: AudioBuffer | AssembledAudioPCM | null;
  /** Override mute flag during export */
  audioMuted?: boolean;
  /** Override volume multiplier (0..2) during export */
  audioVolume?: number;
  /** Optional split comparison baked into exported video (great for marketing videos!) */
  splitComparison?: SplitComparisonState;
}

export interface ExportProgress {
  stage: 'preparing' | 'encoding' | 'muxing' | 'done';
  frame: number;
  totalFrames: number;
  percent: number;
  elapsedMs: number;
  etaMs: number;
}

export interface ExportResult {
  blob: Blob;
  bytes: Uint8Array;
  format: ExportFormat;
  mimeType: string;
  filename: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  encoderUsed: 'webcodecs-h264' | 'mediarecorder-webm' | 'gif89a-lzw';
  hasAudio: boolean;
  audioCodec: 'aac' | 'opus' | 'none';
}

export interface RecordingOptions {
  includeMic?: boolean;
  includeSystemAudio?: boolean;
  includeWebcam?: boolean;
  preferredFps?: 30 | 60;
}

export interface RecordingResult {
  screenBlob: Blob;
  screenUrl: string;
  webcamBlob: Blob | null;
  webcamUrl: string | null;
  duration: number;
  width: number;
  height: number;
  cursorTrack: CursorPoint[];
  keyEvents: KeyBadgeEvent[];
  autoZooms: ZoomKeyframe[];
  audioBuffer?: AudioBuffer | null;
  waveformPeaks?: Float32Array | null;
}

export interface LicenseVerifyResult {
  valid: boolean;
  sku: string | null;
  keyId: string | null;
  isBundle: boolean;
  productName: string | null;
  normalizedKey: string | null;
  reason: string;
  message: string;
}

export interface LicenseStatus {
  edition: EditionMode;
  unlocked: boolean;
  sku: string;
  keyId: string;
  isBundle: boolean;
  productName: string;
  storeUrl: string;
  maxFreeResolution: ResolutionPreset;
  showWatermark: boolean;
}
