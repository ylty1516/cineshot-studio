/**
 * CineShot Studio — Live Screen + Audio + Webcam Recorder with Click/Cursor Telemetry
 *
 * Captures `getDisplayMedia` + optional `getUserMedia` (webcam + mic), records synchronized
 * click/cursor tracks & keyboard shortcuts, and produces ready-to-edit `RecordingResult`
 * with 1-click Auto-Zoom keyframes!
 */
import type { CursorPoint, KeyBadgeEvent, RecordingOptions, RecordingResult } from './types.ts';
import { extractAudioFromMedia } from './audio-processor.ts';
import { generateAutoZoomsFromClicks } from './spring-camera.ts';

function pickRecorderMime(withAudio: boolean): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = withAudio
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return 'video/webm';
}

export class CineShotRecorder {
  private screenStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private webcamStream: MediaStream | null = null;
  private screenRecorder: MediaRecorder | null = null;
  private webcamRecorder: MediaRecorder | null = null;
  private screenChunks: BlobPart[] = [];
  private webcamChunks: BlobPart[] = [];
  private cursorTrack: CursorPoint[] = [];
  private keyEvents: KeyBadgeEvent[] = [];
  private startTs = 0;
  private active = false;
  private videoWidth = 1920;
  private videoHeight = 1080;
  private audioCtx: AudioContext | null = null;

  private boundPointerMove: ((e: PointerEvent) => void) | null = null;
  private boundPointerDown: ((e: PointerEvent) => void) | null = null;
  private boundPointerUp: ((e: PointerEvent) => void) | null = null;
  private boundKeyDown: ((e: KeyboardEvent) => void) | null = null;

  isRecording(): boolean {
    return this.active;
  }

  getLivePreviewStreams(): { screen: MediaStream | null; webcam: MediaStream | null } {
    return { screen: this.screenStream, webcam: this.webcamStream };
  }

  async start(options?: RecordingOptions, onExternalStop?: () => void): Promise<void> {
    if (this.active) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Screen recording (getDisplayMedia) is not supported in this browser.');
    }

    const fps = options?.preferredFps ?? 60;
    const screenStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: fps, max: 60 } },
      audio: !!options?.includeSystemAudio
    });
    this.screenStream = screenStream;

    const vTrack = screenStream.getVideoTracks()[0];
    const settings = vTrack?.getSettings();
    this.videoWidth = settings?.width || 1920;
    this.videoHeight = settings?.height || 1080;

    // Optional mic audio + optional webcam stream
    if (options?.includeMic) {
      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch {
        this.micStream = null;
      }
    }

    if (options?.includeWebcam) {
      try {
        this.webcamStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 640 }, facingMode: 'user' },
          audio: false
        });
      } catch {
        this.webcamStream = null;
      }
    }

    // Merge video + optional system/mic audio cleanly
    const combinedTracks: MediaStreamTrack[] = [...screenStream.getVideoTracks()];
    const audioTracks = [
      ...screenStream.getAudioTracks(),
      ...(this.micStream ? this.micStream.getAudioTracks() : [])
    ];

    if (audioTracks.length === 1) {
      combinedTracks.push(audioTracks[0]);
    } else if (audioTracks.length > 1 && typeof AudioContext !== 'undefined') {
      this.audioCtx = new AudioContext();
      const dest = this.audioCtx.createMediaStreamDestination();
      for (const tr of audioTracks) {
        const src = this.audioCtx.createMediaStreamSource(new MediaStream([tr]));
        src.connect(dest);
      }
      combinedTracks.push(...dest.stream.getAudioTracks());
    }

    const recordStream = new MediaStream(combinedTracks);
    const mime = pickRecorderMime(audioTracks.length > 0);
    this.screenChunks = [];
    this.webcamChunks = [];
    this.cursorTrack = [];
    this.keyEvents = [];

    this.screenRecorder = new MediaRecorder(recordStream, {
      mimeType: mime,
      videoBitsPerSecond: 10_000_000
    });
    this.screenRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.screenChunks.push(ev.data);
    };

    if (this.webcamStream) {
      this.webcamRecorder = new MediaRecorder(this.webcamStream, {
        mimeType: pickRecorderMime(false),
        videoBitsPerSecond: 2_500_000
      });
      this.webcamRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.webcamChunks.push(ev.data);
      };
    }

    this.startTs = performance.now();
    this.active = true;
    this.bindTelemetryListeners();

    if (vTrack && onExternalStop) {
      vTrack.addEventListener('ended', () => {
        if (this.active) onExternalStop();
      }, { once: true });
    }

    this.screenRecorder.start(250);
    this.webcamRecorder?.start(250);
  }

  /**
   * Manually push a normalized click event (useful when capturing app/canvas interactions directly).
   */
  recordClick(normX: number, normY: number): void {
    if (!this.active) return;
    const t = Math.max(0, (performance.now() - this.startTs) / 1000);
    this.cursorTrack.push({
      time: t,
      x: Math.max(0, Math.min(1, normX)),
      y: Math.max(0, Math.min(1, normY)),
      pressed: true,
      clickId: 'rec_click_' + this.cursorTrack.length
    });
  }

  private bindTelemetryListeners(): void {
    if (typeof window === 'undefined') return;
    let lastMoveTs = 0;

    this.boundPointerMove = (e: PointerEvent) => {
      if (!this.active) return;
      const now = performance.now();
      if (now - lastMoveTs < 30) return; // ~33Hz smooth telemetry
      lastMoveTs = now;
      this.cursorTrack.push({
        time: (now - this.startTs) / 1000,
        x: Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth))),
        y: Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight))),
        pressed: e.buttons > 0
      });
    };

    this.boundPointerDown = (e: PointerEvent) => {
      if (!this.active) return;
      this.recordClick(
        e.clientX / Math.max(1, window.innerWidth),
        e.clientY / Math.max(1, window.innerHeight)
      );
    };

    this.boundPointerUp = (e: PointerEvent) => {
      if (!this.active) return;
      this.cursorTrack.push({
        time: (performance.now() - this.startTs) / 1000,
        x: Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth))),
        y: Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight))),
        pressed: false
      });
    };

    this.boundKeyDown = (e: KeyboardEvent) => {
      if (!this.active) return;
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      const keys: string[] = [];
      if (e.metaKey) keys.push('⌘');
      if (e.ctrlKey) keys.push('Ctrl');
      if (e.altKey) keys.push('Alt');
      if (e.shiftKey) keys.push('Shift');
      const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (!['Control', 'Meta', 'Alt', 'Shift'].includes(k)) {
        keys.push(k);
        this.keyEvents.push({
          time: (performance.now() - this.startTs) / 1000,
          duration: 1.35,
          keys
        });
      }
    };

    window.addEventListener('pointermove', this.boundPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.boundPointerDown, { passive: true });
    window.addEventListener('pointerup', this.boundPointerUp, { passive: true });
    window.addEventListener('keydown', this.boundKeyDown, { passive: true });
  }

  private unbindTelemetryListeners(): void {
    if (typeof window === 'undefined') return;
    if (this.boundPointerMove) window.removeEventListener('pointermove', this.boundPointerMove);
    if (this.boundPointerDown) window.removeEventListener('pointerdown', this.boundPointerDown);
    if (this.boundPointerUp) window.removeEventListener('pointerup', this.boundPointerUp);
    if (this.boundKeyDown) window.removeEventListener('keydown', this.boundKeyDown);
    this.boundPointerMove = null;
    this.boundPointerDown = null;
    this.boundPointerUp = null;
    this.boundKeyDown = null;
  }

  async stop(): Promise<RecordingResult> {
    if (!this.active) {
      throw new Error('Recorder is not active.');
    }
    this.active = false;
    this.unbindTelemetryListeners();
    const duration = Math.max(0.5, (performance.now() - this.startTs) / 1000);

    const stopRec = (rec: MediaRecorder | null) =>
      new Promise<void>((resolve) => {
        if (!rec || rec.state === 'inactive') return resolve();
        rec.onstop = () => resolve();
        rec.stop();
      });

    await Promise.all([stopRec(this.screenRecorder), stopRec(this.webcamRecorder)]);

    this.screenStream?.getTracks().forEach((tr) => tr.stop());
    this.micStream?.getTracks().forEach((tr) => tr.stop());
    this.webcamStream?.getTracks().forEach((tr) => tr.stop());
    try { await this.audioCtx?.close(); } catch {}

    this.screenStream = null;
    this.micStream = null;
    this.webcamStream = null;
    this.audioCtx = null;

    const screenBlob = new Blob(this.screenChunks, { type: 'video/webm' });
    const screenUrl = URL.createObjectURL(screenBlob);
    const webcamBlob = this.webcamChunks.length ? new Blob(this.webcamChunks, { type: 'video/webm' }) : null;
    const webcamUrl = webcamBlob ? URL.createObjectURL(webcamBlob) : null;

    const clips = [{ id: 'clip_1', sourceStart: 0, sourceEnd: duration, speed: 1, label: 'Screen Recording' }];
    const autoZooms = generateAutoZoomsFromClicks(this.cursorTrack, clips);
    const extracted = await extractAudioFromMedia(screenBlob).catch(() => null);

    return {
      screenBlob,
      screenUrl,
      webcamBlob,
      webcamUrl,
      duration,
      width: this.videoWidth,
      height: this.videoHeight,
      cursorTrack: this.cursorTrack.slice(),
      keyEvents: this.keyEvents.slice(),
      autoZooms,
      audioBuffer: extracted?.audioBuffer ?? null,
      waveformPeaks: extracted?.waveformPeaks ?? null
    };
  }
}
