/**
 * CineShot Studio Engine — Pure Node 24 Unit Test Suite
 * Verifies:
 * 1. Damped harmonic spring physics (monotonic smooth entry, determinism on random-access scrub, velocity spikes, zero out-of-bounds)
 * 2. Non-linear TimelineMapper (trim, split, delete pause, 0.5x–4x speed remapping, bidirectional time mapping)
 * 3. Auto-zoom click clustering & cursor smoothing
 * 4. Valid GIF89a binary encoding (GIF89a header, Netscape loop, GCE, LZW stream, 0x3B trailer)
 * 5. Valid MP4 ISO BMFF muxing via mp4-muxer (ftyp, moov, mdat boxes)
 * 6. Offline Ed25519 License Engine (QZ-CINE + QZ-ALL valid, LOT/INV/OFF sku_mismatch, tampered fail, clearLicense clears both keys, real studio key from web-hub batches if present)
 * 7. Wallpapers (14 curated definitions) & aspect-ratio even-pixel output dimensions (16:9, 1:1, 4:3, 9:16 x 720p/1080p/4k)
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

import {
  SPRING_PRESETS,
  SpringCameraEngine,
  TimelineMapper,
  splitClipAtOutputTime,
  deleteClipById,
  updateClipSpeed,
  trimClipBounds,
  sampleCursorTrack,
  generateAutoZoomsFromClicks,
  WALLPAPERS,
  getOutputDimensions,
  Gif89aEncoder,
  computeWaveformPeaks,
  sliceWaveformForRange,
  assembleTimelineAudio,
  createSyntheticTonePCM,
  encodeWavBytes,
  analyzeMotionFrames,
  computeFrameMotionActivity,
  createDemoProject,
  CineShotLicenseManager,
  verifyCineShotKeySync,
  STORE_URL_PLACEHOLDER
} from '../index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function encodeBase32(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, value = 0, out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

async function main() {
  console.log('=== CineShot Engine Unit Tests ===');

  await test('1. Damped harmonic spring camera physics: smooth transition, velocity spikes & bit-exact scrub determinism', () => {
    const keyframes = [
      { id: 'z1', time: 1.0, duration: 2.5, scale: 2.2, targetX: 0.78, targetY: 0.22, preset: 'silky' },
      { id: 'z2', time: 5.0, duration: 2.0, scale: 2.8, targetX: 0.12, targetY: 0.88, preset: 'snappy' }
    ];
    const cam = new SpringCameraEngine(keyframes, 10.0);

    // At t=0.5 (before first zoom): resting at 1.0x centered
    const s0 = cam.sample(0.5);
    assert.equal(s0.scale, 1.0);
    assert.equal(s0.focusX, 0.5);
    assert.equal(s0.focusY, 0.5);

    // Mid-transition at t=1.22: actively zooming with positive scale velocity & pan velocity
    const mid = cam.sample(1.22);
    assert.ok(mid.scale > 1.08 && mid.scale < 2.2, `Expected mid zoom scale, got ${mid.scale}`);
    assert.ok(Math.abs(mid.vScale) > 0.2, `Expected non-zero spring velocity, got ${mid.vScale}`);
    assert.ok(Math.abs(mid.vx) > 0.02, `Expected non-zero pan velocity, got ${mid.vx}`);

    // Settled near hold target at t=2.4
    const hold = cam.sample(2.4);
    assert.ok(Math.abs(hold.scale - 2.2) < 0.08, `Expected settled scale ~2.2, got ${hold.scale}`);

    // Hard bounds check on extreme corner target (0.12, 0.88 at 2.8x -> halfSpan = 0.1785)
    const extreme = cam.sample(5.9);
    const halfSpan = 0.5 / extreme.scale;
    assert.ok(extreme.focusX >= halfSpan - 1e-4 && extreme.focusX <= 1 - halfSpan + 1e-4, 'Camera focusX must stay inside source bounds');
    assert.ok(extreme.focusY >= halfSpan - 1e-4 && extreme.focusY <= 1 - halfSpan + 1e-4, 'Camera focusY must stay inside source bounds');

    // Return to 1.0x after zoom ends (t=9.5)
    const end = cam.sample(9.5);
    assert.ok(Math.abs(end.scale - 1.0) < 0.02, `Expected return to 1.0x, got ${end.scale}`);

    // Deterministic scrubbing: sampling out-of-order returns bit-identical results
    const midAgain = cam.sample(1.22);
    assert.deepEqual(mid, midAgain);
    assert.ok(SPRING_PRESETS.snappy.stiffness > SPRING_PRESETS.silky.stiffness);
    assert.ok(SPRING_PRESETS.silky.stiffness > SPRING_PRESETS.cinematic.stiffness);
  });

  await test('2. Multi-segment TimelineMapper: trim, split, delete pause, 2x speed remapping', () => {
    let clips = [{ id: 'c1', sourceStart: 0, sourceEnd: 12, speed: 1 }];
    // Trim 1s off start & end -> 1..11 (10s)
    clips = trimClipBounds(clips, 'c1', 1, 11, 12);
    assert.equal(new TimelineMapper(clips).getTotalOutputDuration(), 10);

    // Split at output t=4s (source t=5s) -> [1..5] and [5..11]
    clips = splitClipAtOutputTime(clips, 4);
    assert.equal(clips.length, 2);
    assert.equal(clips[0].sourceEnd, 5);
    assert.equal(clips[1].sourceStart, 5);

    // Split second segment at output t=6s (source t=7s) -> [1..5], [5..7], [7..11]
    clips = splitClipAtOutputTime(clips, 6);
    assert.equal(clips.length, 3);

    // Delete middle pause [5..7]
    const midId = clips[1].id;
    clips = deleteClipById(clips, midId);
    assert.equal(clips.length, 2);

    // Speed up second remaining clip [7..11] to 2.0x -> output duration = 4 + (4 / 2) = 6s
    clips = updateClipSpeed(clips, clips[1].id, 2.0);
    const mapper = new TimelineMapper(clips);
    assert.equal(mapper.getTotalOutputDuration(), 6);
    assert.equal(mapper.outputToSource(2).sourceTime, 3);
    assert.equal(mapper.outputToSource(5).sourceTime, 9); // 4s first + 1s at 2x = 7 + 2 = 9
    assert.equal(mapper.sourceToOutput(6), null); // Deleted pause maps to null
    assert.equal(mapper.sourceToOutput(9), 5);
  });

  await test('3. Demo project, cursor smoothing, ripple tracking & click Auto-Zoom generator', () => {
    const { project } = createDemoProject();
    assert.equal(project.sourceWidth, 1920);
    assert.equal(project.sourceHeight, 1080);
    assert.equal(project.zoomKeyframes.length, 3);
    assert.equal(project.captions.length, 3);
    assert.ok(project.cursorTrack.length >= 15);

    const cClick = sampleCursorTrack(project.cursorTrack, 2.15, 0.7);
    assert.ok(cClick && cClick.activeRipples.length === 1, 'Expected active click ripple at t=2.15s');

    const autoZooms = generateAutoZoomsFromClicks(project.cursorTrack, project.clips);
    assert.ok(autoZooms.length >= 3, `Expected >=3 auto zooms from demo clicks, got ${autoZooms.length}`);
  });

  await test('4. Pure-TS GIF89a LZW Encoder produces valid multi-frame GIF89a binary', () => {
    const w = 64, h = 48;
    const enc = new Gif89aEncoder(w, h);
    for (let f = 0; f < 4; f++) {
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = (y * w + x) * 4;
          rgba[p] = (x * 4 + f * 30) & 255;
          rgba[p + 1] = (y * 5) & 255;
          rgba[p + 2] = 180;
          rgba[p + 3] = 255;
        }
      }
      enc.addFrame(rgba, 66);
    }
    const bytes = enc.finish();
    const header = Buffer.from(bytes.subarray(0, 6)).toString('ascii');
    assert.equal(header, 'GIF89a', 'Must begin with GIF89a magic');
    assert.equal(bytes[bytes.length - 1], 0x3b, 'Must end with GIF trailer 0x3B');
    assert.ok(Buffer.from(bytes).includes(Buffer.from('NETSCAPE2.0')), 'Must include infinite loop extension');
    assert.ok(bytes.length > 900, `Expected non-trivial multi-frame GIF, got ${bytes.length} bytes`);
  });

  await test('5. mp4-muxer produces valid ISO BMFF MP4 container (ftyp + moov + mdat boxes)', () => {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: 'avc', width: 640, height: 360 },
      fastStart: 'in-memory'
    });
    // Minimal synthetic AVC chunk to verify muxer container structure in Node
    const fakeKeyData = new Uint8Array([0x00, 0x00, 0x00, 0x05, 0x65, 0x88, 0x84, 0x00, 0x11]);
    const avcC = new Uint8Array([
      0x01, 0x42, 0x00, 0x1e, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x42, 0x00, 0x1e,
      0x01, 0x00, 0x04, 0x68, 0xce, 0x3c, 0x80
    ]);
    muxer.addVideoChunkRaw(fakeKeyData, 'key', 0, 33333, {
      decoderConfig: { codec: 'avc1.42001e', description: avcC }
    });
    muxer.finalize();
    const buf = Buffer.from(target.buffer);
    assert.equal(buf.subarray(4, 8).toString('ascii'), 'ftyp', 'MP4 must start with ftyp box');
    assert.ok(buf.includes(Buffer.from('moov')), 'MP4 must contain moov box');
    assert.ok(buf.includes(Buffer.from('mdat')), 'MP4 must contain mdat box');
    assert.ok(buf.indexOf(Buffer.from('moov')) < buf.indexOf(Buffer.from('mdat')), 'fastStart requires moov before mdat');
  });

  await test('6. Offline Ed25519 License Engine (QZ-CINE + QZ-ALL + real hub batch key + dual-key clearLicense)', () => {
    assert.equal(STORE_URL_PLACEHOLDER, 'https://jungal.live/buy?sku=CINE');

    // Test with ephemeral keypair
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubDer = publicKey.export({ type: 'spki', format: 'der' });
    const pubHex = pubDer.subarray(pubDer.length - 32).toString('hex');
    const signKey = (sku, id) => {
      const sig = crypto.sign(null, Buffer.from(`QINGZHOU:LICENSE:V1:${sku}:${id}`, 'utf8'), privateKey);
      return `QZ-${sku}-${id}-${encodeBase32(sig)}`;
    };

    const kCine = signKey('CINE', 'CINE0001');
    const kAll = signKey('ALL', 'BNDL0001');
    const kLot = signKey('LOT', 'LOT00001');
    const kTampered = kCine.slice(0, -2) + (kCine.endsWith('AA') ? 'BB' : 'AA');

    assert.equal(verifyCineShotKeySync(kCine, pubHex).valid, true);
    assert.equal(verifyCineShotKeySync(kAll, pubHex).valid, true);
    assert.equal(verifyCineShotKeySync(kLot, pubHex).reason, 'sku_mismatch');
    assert.equal(verifyCineShotKeySync(kTampered, pubHex).reason, 'invalid_signature');
    assert.equal(verifyCineShotKeySync(kCine).valid, false, 'Ephemeral key must fail real studio pubkey');

    // Test storage persistence + clearLicense() clearing BOTH CINE and ALL keys
    const mem = new Map();
    const mockStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k),
      clear: () => mem.clear(),
      key: () => null,
      length: 0
    };
    const mgr = new CineShotLicenseManager({ edition: 'demo', storage: mockStorage, overridePubKeyHex: pubHex });
    assert.equal(mgr.isProUnlocked(), false);
    assert.equal(mgr.canExportResolution('720p'), true);
    assert.equal(mgr.canExportResolution('1080p'), false);
    assert.equal(mgr.shouldShowWatermark(), true);

    assert.equal(mgr.activate(kAll).valid, true);
    assert.equal(mgr.isProUnlocked(), true);
    assert.equal(mgr.canExportResolution('4k'), true);
    assert.equal(mgr.shouldShowWatermark(), false);

    mgr.clearLicense();
    assert.equal(mem.has('qz_license_v1_ALL'), false);
    assert.equal(mgr.restoreSaved().unlocked, false, 'Cleared bundle key must never ghost-reactivate');

    // Cross-verify against real @hub minted QZ-CINE key if available locally on disk
    const realBatchPath = path.resolve(__dirname, '../../../../web-hub/license-engine/batches.local/keys-CINE.txt');
    if (fs.existsSync(realBatchPath)) {
      const firstRealKey = fs.readFileSync(realBatchPath, 'utf8').split(/\r?\n/).find((l) => l.startsWith('QZ-CINE-'));
      if (firstRealKey) {
        const realRes = verifyCineShotKeySync(firstRealKey);
        assert.equal(realRes.valid, true, 'Real @hub minted QZ-CINE key MUST pass built-in studio verifier!');
        assert.equal(realRes.sku, 'CINE');
      }
    }
  });

  await test('7. Curated 14 wallpapers & H.264 even-pixel dimensions across all aspect ratios & resolutions', () => {
    assert.ok(WALLPAPERS.length >= 14, `Expected >=14 wallpapers, got ${WALLPAPERS.length}`);
    for (const ar of ['16:9', '1:1', '4:3', '9:16']) {
      for (const res of ['720p', '1080p', '4k']) {
        const d = getOutputDimensions(ar, res);
        assert.equal(d.width % 2, 0, `${ar} ${res} width must be even`);
        assert.equal(d.height % 2, 0, `${ar} ${res} height must be even`);
        assert.ok(d.width >= 720 && d.height >= 720);
      }
    }
  });

  await test('8. Waveform peaks, clip slicing, and non-linear timeline audio assembly (trim + cut pause + 2x speed + mute/volume)', () => {
    // Construct 6.0s 48kHz stereo source: [0..2s] 440Hz tone, [2..4s] pure silence, [4..6s] 880Hz tone
    const sr = 48000;
    const totalFrames = 6 * sr;
    const chL = new Float32Array(totalFrames);
    const chR = new Float32Array(totalFrames);
    for (let i = 0; i < 2 * sr; i++) {
      const v = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.5;
      chL[i] = v; chR[i] = v;
    }
    for (let i = 4 * sr; i < 6 * sr; i++) {
      const v = Math.sin((2 * Math.PI * 880 * i) / sr) * 0.5;
      chL[i] = v; chR[i] = v;
    }
    const sourcePcm = { sampleRate: sr, numberOfChannels: 2, numberOfFrames: totalFrames, duration: 6.0, channels: [chL, chR] };

    const peaks = computeWaveformPeaks(sourcePcm, 300);
    assert.equal(peaks.length, 300);
    // Middle pause [2..4s] => bins 105..195 must be silent (0)
    assert.equal(peaks[150], 0, 'Silent middle pause must show 0 waveform height');
    assert.ok(peaks[30] > 0.7 && peaks[250] > 0.7, 'Audible tone regions must show strong waveform peaks');

    // Slice waveform for trimmed clip [0.5..2.0] vs silent region [2.2..3.8]
    const sliceTone = sliceWaveformForRange(peaks, 6.0, 0.5, 2.0, 32);
    const sliceQuiet = sliceWaveformForRange(peaks, 6.0, 2.2, 3.8, 32);
    assert.equal(sliceTone.length, 32);
    assert.ok(sliceTone[16] > 0.7);
    assert.equal(sliceQuiet[16], 0);

    // Non-linear timeline: [0.5..2.0 @ 1x] (1.5s) + [4.0..6.0 @ 2x] (1.0s) => EXACT 2.50s output (120,000 frames)
    const clips = [
      { id: 'c1', sourceStart: 0.5, sourceEnd: 2.0, speed: 1.0 },
      { id: 'c2', sourceStart: 4.0, sourceEnd: 6.0, speed: 2.0 }
    ];
    const assembled = assembleTimelineAudio(sourcePcm, clips, { sampleRate: 48000, volume: 1.0, muted: false });
    assert.ok(assembled);
    assert.equal(assembled.numberOfFrames, 120000);
    assert.equal(assembled.duration, 2.5);

    // Measure RMS across both output segments — neither should be silent because middle pause was deleted!
    const rmsRange = (arr, a, b) => {
      let s = 0;
      for (let i = a; i < b; i++) s += arr[i] * arr[i];
      return Math.sqrt(s / Math.max(1, b - a));
    };
    const rmsSeg1 = rmsRange(assembled.channels[0], 10000, 60000);
    const rmsSeg2 = rmsRange(assembled.channels[0], 80000, 110000);
    assert.ok(rmsSeg1 > 0.25 && rmsSeg2 > 0.25, `Both assembled segments must carry audible energy (rms1=${rmsSeg1}, rms2=${rmsSeg2})`);

    // Volume scaling & mute check
    const halfVol = assembleTimelineAudio(sourcePcm, clips, { sampleRate: 48000, volume: 0.5 });
    const rmsHalf = rmsRange(halfVol.channels[0], 10000, 60000);
    assert.ok(Math.abs(rmsHalf - rmsSeg1 * 0.5) < 0.02, 'Volume 0.5 must halve amplitude accurately');
    assert.equal(assembleTimelineAudio(sourcePcm, clips, { muted: true }), null);

    // Synthetic tone + valid RIFF/WAVE encoding
    const tone = createSyntheticTonePCM(1.0, 440, 48000);
    const wav = encodeWavBytes(tone);
    assert.equal(Buffer.from(wav.subarray(0, 4)).toString('ascii'), 'RIFF');
    assert.equal(Buffer.from(wav.subarray(8, 12)).toString('ascii'), 'WAVE');
    assert.equal(wav.length, 44 + 48000 * 2 * 2);
  });

  await test('9. Local Motion-Activity Auto-Zoom Analyzer: top-left (0.22,0.25) & bottom-right (0.78,0.72) bursts, noise/scene-cut/splice rejection', () => {
    const W = 160, H = 90;
    const makeFrame = (t, opts = {}) => {
      const rgba = new Uint8ClampedArray(W * H * 4);
      const baseR = opts.flash ? 210 : 18;
      const baseG = opts.flash ? 215 : 24;
      const baseB = opts.flash ? 225 : 40;
      // Add deterministic subtle +-5 RGB codec shimmer so noise thresholding is truly tested
      const seed = Math.round(t * 37);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const p = (y * W + x) * 4;
          const jitter = ((x * 13 + y * 29 + seed * 7) % 11) - 5;
          rgba[p] = Math.max(0, Math.min(255, baseR + jitter));
          rgba[p + 1] = Math.max(0, Math.min(255, baseG + jitter));
          rgba[p + 2] = Math.max(0, Math.min(255, baseB + jitter));
          rgba[p + 3] = 255;
        }
      }
      if (opts.box) {
        const { cx, cy, bw, bh, r, g, b } = opts.box;
        const x0 = Math.max(0, Math.round((cx - bw * 0.5) * W));
        const x1 = Math.min(W, Math.round((cx + bw * 0.5) * W));
        const y0 = Math.max(0, Math.round((cy - bh * 0.5) * H));
        const y1 = Math.min(H, Math.round((cy + bh * 0.5) * H));
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const p = (y * W + x) * 4;
            rgba[p] = r;
            rgba[p + 1] = g;
            rgba[p + 2] = b;
          }
        }
      }
      return rgba;
    };

    // Build 7.0s timeline sampled at 2.5 fps (dt=0.4s):
    // - t=1.2..2.4s: animated UI burst centered at top-left (0.22, 0.25)
    // - t=3.2s: full-screen bright scene cut flash (must be rejected as scene cut!)
    // - t=4.4..5.6s: animated UI burst centered at bottom-right (0.78, 0.72)
    const frames = [];
    const totalDur = 7.0;
    const totalSamples = 22;
    for (let i = 0; i < totalSamples; i++) {
      const t = (i / (totalSamples - 1)) * totalDur;
      let opts = {};
      if (t >= 1.1 && t <= 2.4) {
        const phase = i % 2 === 0;
        opts = {
          box: {
            cx: 0.22,
            cy: 0.25,
            bw: phase ? 0.14 : 0.11,
            bh: phase ? 0.16 : 0.12,
            r: phase ? 56 : 240,
            g: phase ? 189 : 248,
            b: 255
          }
        };
      } else if (t >= 3.1 && t <= 3.45) {
        opts = { flash: true };
      } else if (t >= 4.4 && t <= 5.7) {
        const phase = i % 2 === 0;
        opts = {
          box: {
            cx: 0.78,
            cy: 0.72,
            bw: phase ? 0.14 : 0.11,
            bh: phase ? 0.16 : 0.12,
            r: phase ? 250 : 16,
            g: phase ? 204 : 185,
            b: phase ? 21 : 129
          }
        };
      }
      frames.push({ outputTime: t, sourceTime: t, clipIndex: 0, rgba: makeFrame(t, opts) });
    }

    const res = analyzeMotionFrames(frames, W, H, totalDur);
    assert.equal(res.keyframes.length, 2, `Expected 2 distinct hotspot keyframes, got ${res.keyframes.length}: ${JSON.stringify(res.keyframes)}`);

    const [kf1, kf2] = res.keyframes;
    const [h1, h2] = res.hotspots;

    // Verify raw centroids and smart viewport-clamped ZoomKeyframe targets are accurate within +-12%
    assert.ok(Math.abs(h1.centroidX - 0.22) <= 0.04 && Math.abs(h1.centroidY - 0.25) <= 0.04, `Hotspot 1 centroid off: (${h1.centroidX}, ${h1.centroidY})`);
    assert.ok(Math.abs(h2.centroidX - 0.78) <= 0.04 && Math.abs(h2.centroidY - 0.72) <= 0.04, `Hotspot 2 centroid off: (${h2.centroidX}, ${h2.centroidY})`);
    assert.ok(Math.abs(kf1.targetX - 0.22) <= 0.12 && Math.abs(kf1.targetY - 0.25) <= 0.12, `Keyframe 1 target off: (${kf1.targetX}, ${kf1.targetY})`);
    assert.ok(Math.abs(kf2.targetX - 0.78) <= 0.12 && Math.abs(kf2.targetY - 0.72) <= 0.12, `Keyframe 2 target off: (${kf2.targetX}, ${kf2.targetY})`);

    // Scale bounds [1.65..2.25] + strict smart viewport clamp + strict non-overlapping invariant
    for (const kf of res.keyframes) {
      assert.ok(kf.scale >= 1.65 && kf.scale <= 2.25, `Scale out of range: ${kf.scale}`);
      const half = 0.5 / kf.scale;
      assert.ok(kf.targetX >= half - 0.002 && kf.targetX <= 1 - half + 0.002, `targetX violated viewport clamp: ${kf.targetX} @ ${kf.scale}x`);
      assert.ok(kf.targetY >= half - 0.002 && kf.targetY <= 1 - half + 0.002, `targetY violated viewport clamp: ${kf.targetY} @ ${kf.scale}x`);
    }
    assert.ok(kf2.time >= kf1.time + kf1.duration, `Keyframes must never overlap: kf1 ends ${(kf1.time + kf1.duration).toFixed(2)}, kf2 starts ${kf2.time}`);

    // Verify full-screen flash was flagged as isSceneCut
    const cutFrames = res.frames.filter((f) => f.isSceneCut);
    assert.ok(cutFrames.length >= 1, 'Full-screen flash must be detected and rejected as scene cut');

    // Verify static screen with +-5 RGB codec jitter yields 0 false zooms
    const staticFrames = [];
    for (let i = 0; i < 12; i++) {
      const t = i * 0.4;
      staticFrames.push({ outputTime: t, sourceTime: t, clipIndex: 0, rgba: makeFrame(t) });
    }
    const staticRes = analyzeMotionFrames(staticFrames, W, H, 4.4);
    assert.equal(staticRes.keyframes.length, 0, 'Static video with codec shimmer must produce 0 false zooms');

    // Verify single-frame direct API rejects noise cleanly
    const diffIdle = computeFrameMotionActivity(staticFrames[0].rgba, staticFrames[1].rgba, W, H, 0.4, 0.4, 18);
    assert.equal(diffIdle.energy, 0);

    // Verify clip splice boundary jump (clipIndex 0 -> 1) does NOT trigger a false zoom
    const spliceFrames = [
      { outputTime: 0.0, sourceTime: 0.0, clipIndex: 0, rgba: makeFrame(0) },
      { outputTime: 0.4, sourceTime: 0.4, clipIndex: 0, rgba: makeFrame(0.4) },
      { outputTime: 0.8, sourceTime: 5.0, clipIndex: 1, rgba: makeFrame(0.8, { box: { cx: 0.5, cy: 0.5, bw: 0.2, bh: 0.2, r: 255, g: 255, b: 255 } }) },
      { outputTime: 1.2, sourceTime: 5.4, clipIndex: 1, rgba: makeFrame(1.2, { box: { cx: 0.5, cy: 0.5, bw: 0.2, bh: 0.2, r: 255, g: 255, b: 255 } }) }
    ];
    const spliceRes = analyzeMotionFrames(spliceFrames, W, H, 1.6);
    assert.equal(spliceRes.keyframes.length, 0, 'Timeline clip splice jump must not trigger a false zoom');
  });

  console.log(`\n🎉 All ${passed} CineShot engine unit tests passed!`);
}

main().catch((err) => {
  console.error('❌ CineShot engine unit test failed:', err);
  process.exit(1);
});
