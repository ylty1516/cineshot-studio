/**
 * CineShot Engine — Real Headless Chrome WebCodecs H.264 MP4 + GIF89a + Visual Compositor Test
 * Proves:
 * 1. Real WebCodecs VideoEncoder + mp4-muxer exports a playable H.264 .mp4 (verified by decoding back in <video>!)
 * 2. Pure-TS Gif89aEncoder exports a valid animated .gif (verified by decoding back in <img>!)
 * 3. Renders live visual previews of the 1080p SaaS demo + spring zoom + Before/After split-screen for visual audit
 * 4. 0 console errors, 0 JS exceptions, 0 external network requests
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_DIR = path.resolve(__dirname, '..');
const BRAIN_DIR = 'C:\\Users\\yyx\\.gemini\\antigravity\\brain\\fefc561b-c55c-4070-86a8-7a5df76fc2d3';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ]) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome/Edge not found');
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res);
      this.ws.addEventListener('error', rej);
    });
    this.ws.addEventListener('message', (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) rej(new Error(m.error.message));
        else res(m.result);
      } else if (m.method && this.listeners.has(m.method)) {
        for (const fn of this.listeners.get(m.method)) fn(m.params);
      }
    });
  }
  on(ev, fn) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, []);
    this.listeners.get(ev).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('Browser exception: ' + JSON.stringify(r.exceptionDetails));
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch {} }
}

function findFfmpeg() {
  const pyFfmpeg = 'C:\\Users\\yyx\\AppData\\Roaming\\Python\\Python312\\site-packages\\imageio_ffmpeg\\binaries\\ffmpeg-win-x86_64-v9.0.2.exe';
  if (fs.existsSync(pyFfmpeg)) return pyFfmpeg;
  try {
    const out = execFileSync('python', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim();
    if (out && fs.existsSync(out)) return out;
  } catch {}
  return null;
}

function generateSyntheticAvFixture(ffmpegBin, outMp4Path) {
  // Generate 5.0s 1280x720 30fps H.264 video + 440Hz audible stereo AAC audio fixture
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=5',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=5',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      '-c:a', 'aac', '-ac', '2', '-b:a', '128k',
      '-movflags', '+faststart',
      outMp4Path
    ],
    { stdio: 'pipe' }
  );
}

function generateSyntheticMotionFixture(ffmpegBin, outMp4Path) {
  // Generate 7.0s 1280x720 30fps H.264 video with ZERO click telemetry and 2 distinct UI activity bursts:
  // - Burst 1 (t=1.0..2.6s): top-left centered at (0.22, 0.25) -> px (282, 180), box 188x112
  // - Burst 2 (t=4.0..5.6s): bottom-right centered at (0.78, 0.72) -> px (998, 518), box 188x112
  // Inner highlight strips toggle every ~0.35s so real multi-frame UI motion occurs inside each card.
  const vf = [
    // Subtle static app shell chrome (header bar + sidebar) so it resembles a real desktop app
    'drawbox=x=0:y=0:w=1280:h=52:color=0x1e293b@1.0:t=fill',
    'drawbox=x=0:y=52:w=190:h=668:color=0x151e30@1.0:t=fill',
    // Burst 1: Top-left card at (282-94=188, 180-56=124, 188x112) active during 1.0..2.6s
    "drawbox=x=188:y=124:w=188:h=112:color=0x38bdf8@1.0:t=fill:enable='between(t,1.0,2.6)'",
    "drawbox=x=206:y=142:w=152:h=76:color=0xf8fafc@1.0:t=fill:enable='between(t,1.35,1.75)+between(t,2.05,2.45)'",
    // Burst 2: Bottom-right popover at (998-94=904, 518-56=462, 188x112) active during 4.0..5.6s
    "drawbox=x=904:y=462:w=188:h=112:color=0x10b981@1.0:t=fill:enable='between(t,4.0,5.6)'",
    "drawbox=x=922:y=480:w=152:h=76:color=0xfef08a@1.0:t=fill:enable='between(t,4.35,4.75)+between(t,5.05,5.45)'"
  ].join(',');

  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-f', 'lavfi', '-i', 'color=c=0x0f172a:s=1280x720:r=30:d=7',
      '-vf', vf,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30', '-preset', 'ultrafast',
      '-movflags', '+faststart',
      outMp4Path
    ],
    { stdio: 'pipe' }
  );
}

function startTranspilingEngineServer(fixtureMp4Path, motionMp4Path) {
  const mp4MuxerPath = path.join(ENGINE_DIR, 'node_modules', 'mp4-muxer', 'build', 'mp4-muxer.mjs');
  const testPage = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  body { margin: 0; background: #0a0b0e; display: grid; place-items: center; min-height: 100vh; }
  canvas { width: 1280px; height: 720px; display: block; }
</style></head>
<body>
  <canvas id="stage" width="1280" height="720"></canvas>
  <script type="module">
    import * as Engine from '/engine/index.ts';
    window.CS_ENGINE = Engine;
  </script>
</body></html>`;

  const srv = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(testPage);
      return;
    }
    if (urlPath === '/fixture-av.mp4' && fixtureMp4Path && fs.existsSync(fixtureMp4Path)) {
      res.writeHead(200, { 'Content-Type': 'video/mp4' });
      res.end(fs.readFileSync(fixtureMp4Path));
      return;
    }
    if (urlPath === '/fixture-motion.mp4' && motionMp4Path && fs.existsSync(motionMp4Path)) {
      res.writeHead(200, { 'Content-Type': 'video/mp4' });
      res.end(fs.readFileSync(motionMp4Path));
      return;
    }
    if (urlPath === '/vendor/mp4-muxer.mjs') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(fs.readFileSync(mp4MuxerPath));
      return;
    }
    if (urlPath.startsWith('/engine/') && urlPath.endsWith('.ts')) {
      const rel = urlPath.slice('/engine/'.length);
      const abs = path.join(ENGINE_DIR, rel);
      if (fs.existsSync(abs)) {
        const raw = fs.readFileSync(abs, 'utf8');
        let js = ts.transpileModule(raw, {
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext
          }
        }).outputText;
        js = js.replace(/from\s+['"]mp4-muxer['"]/g, "from '/vendor/mp4-muxer.mjs'");
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        res.end(js);
        return;
      }
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

async function run() {
  console.log('=== CineShot Engine Real Chrome WebCodecs H.264 + AAC MP4 + GIF + Visual Render Test ===');
  const ffmpegBin = findFfmpeg();
  const fixtureMp4Path = path.join(ENGINE_DIR, '.tmp-fixture-av.mp4');
  const motionMp4Path = path.join(ENGINE_DIR, '.tmp-fixture-motion.mp4');
  const exportedAvPath = path.join(ENGINE_DIR, '.tmp-exported-av.mp4');
  if (ffmpegBin) {
    generateSyntheticAvFixture(ffmpegBin, fixtureMp4Path);
    generateSyntheticMotionFixture(ffmpegBin, motionMp4Path);
  }
  const { srv, port } = await startTranspilingEngineServer(fixtureMp4Path, motionMp4Path);
  const debugPort = 9355;
  const userDataDir = path.join(ENGINE_DIR, '.tmp-chrome-engine-test');
  fs.rmSync(userDataDir, { recursive: true, force: true });

  const proc = spawn(
    findChrome(),
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,720',
      '--disable-gpu-sandbox',
      '--no-first-run',
      'about:blank'
    ],
    { stdio: 'ignore' }
  );

  let target = null;
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
      if (target) break;
    } catch {}
    await sleep(150);
  }

  const cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');

  const errors = [];
  const externalReqs = [];
  cdp.on('Runtime.exceptionThrown', (p) => errors.push(JSON.stringify(p.exceptionDetails)));
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') errors.push(JSON.stringify(p.args)); });
  cdp.on('Network.requestWillBeSent', (p) => {
    const u = p.request.url || '';
    if (/^https?:\/\//i.test(u) && !u.startsWith('http://127.0.0.1')) externalReqs.push(u);
  });

  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    for (let w = 0; w < 40; w++) {
      const ready = await cdp.eval(`Boolean(window.CS_ENGINE && window.CS_ENGINE.createDemoProject)`);
      if (ready) break;
      await sleep(150);
    }

    // 1. Render zoomed KPI click moment (t=2.12s) & save visual audit PNG
    const renderInfo = await cdp.eval(`(() => {
      const E = window.CS_ENGINE;
      const { project, sources } = E.createDemoProject();
      const comp = new E.CineShotCompositor();
      const c = document.getElementById('stage');
      const ctx = c.getContext('2d');
      const res = comp.renderFrame(ctx, project, sources, 1280, 720, { outputTime: 2.12, watermark: false });
      return {
        scale: res.camera.scale,
        focusX: res.camera.focusX,
        webCodecsAvailable: E.isWebCodecsMp4Supported()
      };
    })()`);
    assert.ok(renderInfo.scale > 1.4, `Expected active spring zoom at t=2.12s, got ${renderInfo.scale}`);
    assert.equal(renderInfo.webCodecsAvailable, true, 'WebCodecs VideoEncoder must be available in Chrome');

    fs.mkdirSync(BRAIN_DIR, { recursive: true });
    const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(BRAIN_DIR, 'cineshot-engine-zoom-preview.png'), Buffer.from(shot1.data, 'base64'));
    console.log(`  [PASS] Live Compositor spring-zoom frame rendered (scale=${renderInfo.scale.toFixed(2)}x)`);

    // 2. Render Before/After split-screen comparison at t=6.15s (chart peak zoom)
    await cdp.eval(`(() => {
      const E = window.CS_ENGINE;
      const { project, sources } = E.createDemoProject();
      const comp = new E.CineShotCompositor();
      const ctx = document.getElementById('stage').getContext('2d');
      comp.renderFrame(ctx, project, sources, 1280, 720, {
        outputTime: 6.15,
        watermark: true,
        splitComparison: { enabled: true, position: 0.45, beforeLabel: 'RAW WINDOWS CAPTURE', afterLabel: 'CINESHOT STUDIO' }
      });
    })()`);
    const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(BRAIN_DIR, 'cineshot-engine-split-preview.png'), Buffer.from(shot2.data, 'base64'));
    console.log('  [PASS] Live Before/After Split-Screen compositor frame rendered');

    // 3. Export REAL Hardware/WebCodecs H.264 MP4 (2s segment at 720p 30fps) & decode back in <video>!
    const mp4Audit = await cdp.eval(`(async () => {
      const E = window.CS_ENGINE;
      const { project, sources } = E.createDemoProject();
      project.clips = [{ id: 'c1', sourceStart: 1.5, sourceEnd: 3.5, speed: 1 }];
      project.zoomKeyframes = [{ id: 'z1', time: 0.2, duration: 1.5, scale: 2.0, targetX: 0.72, targetY: 0.16, preset: 'silky' }];
      const progressEvents = [];
      const res = await E.exportProject(project, sources, {
        format: 'mp4',
        resolution: '720p',
        fps: 30,
        aspectRatio: '16:9',
        watermark: false
      }, {
        onProgress: (p) => progressEvents.push(p.percent)
      });

      // Verify ISO BMFF boxes in exported bytes
      const str = new TextDecoder('latin1').decode(res.bytes);
      const hasFtyp = str.slice(4, 8) === 'ftyp';
      const moovIdx = str.indexOf('moov');
      const mdatIdx = str.indexOf('mdat');
      const hasAvcC = str.includes('avcC');

      // Decode real MP4 back in browser <video> element!
      const url = URL.createObjectURL(res.blob);
      const v = document.createElement('video');
      v.muted = true;
      v.src = url;
      await new Promise((resolve, reject) => {
        v.onloadedmetadata = resolve;
        v.onerror = () => reject(new Error('Exported MP4 failed to decode in <video>'));
      });
      const decoded = { width: v.videoWidth, height: v.videoHeight, duration: v.duration };
      URL.revokeObjectURL(url);

      return {
        encoderUsed: res.encoderUsed,
        byteLength: res.bytes.length,
        hasFtyp,
        fastStart: moovIdx > 0 && mdatIdx > moovIdx,
        hasAvcC,
        decoded,
        progressCount: progressEvents.length,
        finalPct: progressEvents[progressEvents.length - 1]
      };
    })()`);

    assert.equal(mp4Audit.encoderUsed, 'webcodecs-h264', 'Must use real WebCodecs H.264 encoder');
    assert.equal(mp4Audit.hasFtyp, true, 'Valid MP4 ftyp header required');
    assert.equal(mp4Audit.fastStart, true, 'fastStart moov-before-mdat required for X/web streaming');
    assert.equal(mp4Audit.hasAvcC, true, 'Valid H.264 avcC config box required');
    assert.ok(mp4Audit.byteLength > 20_000, `Expected real encoded MP4 (>20KB), got ${mp4Audit.byteLength}`);
    assert.equal(mp4Audit.decoded.width, 1280);
    assert.equal(mp4Audit.decoded.height, 720);
    assert.ok(mp4Audit.decoded.duration >= 1.85, `Expected ~2.0s MP4 duration, got ${mp4Audit.decoded.duration}`);
    assert.equal(mp4Audit.finalPct, 100);
    console.log(`  [PASS] Real WebCodecs H.264 MP4 exported & decoded cleanly (${(mp4Audit.byteLength / 1024).toFixed(1)} KB, ${mp4Audit.decoded.width}x${mp4Audit.decoded.height}, ${mp4Audit.decoded.duration.toFixed(2)}s, fastStart=true)`);

    // 4. Export REAL Animated GIF89a (1.0s at 10fps, 480x270) & decode back in <img>!
    const gifAudit = await cdp.eval(`(async () => {
      const E = window.CS_ENGINE;
      const { project, sources } = E.createDemoProject();
      project.clips = [{ id: 'c1', sourceStart: 1.8, sourceEnd: 2.8, speed: 1 }];
      const res = await E.exportProject(project, sources, {
        format: 'gif',
        resolution: '720p',
        fps: 30,
        gifFps: 10,
        gifWidth: 480,
        aspectRatio: '16:9',
        watermark: true
      });
      const magic = new TextDecoder('ascii').decode(res.bytes.subarray(0, 6));
      const url = URL.createObjectURL(res.blob);
      const img = new Image();
      img.src = url;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error('Exported GIF failed to decode in <img>'));
      });
      URL.revokeObjectURL(url);
      return {
        encoderUsed: res.encoderUsed,
        magic,
        trailer: res.bytes[res.bytes.length - 1],
        byteLength: res.bytes.length,
        decodedW: img.naturalWidth,
        decodedH: img.naturalHeight
      };
    })()`);

    assert.equal(gifAudit.encoderUsed, 'gif89a-lzw');
    assert.equal(gifAudit.magic, 'GIF89a');
    assert.equal(gifAudit.trailer, 0x3b);
    assert.equal(gifAudit.decodedW, 480);
    assert.equal(gifAudit.decodedH, 270);
    assert.ok(gifAudit.byteLength > 15_000);
    console.log(`  [PASS] Real Animated GIF89a exported & decoded cleanly (${(gifAudit.byteLength / 1024).toFixed(1)} KB, ${gifAudit.decodedW}x${gifAudit.decodedH})`);

    // 5. v1.1 Imported Audio+Video Extraction, Waveform Peaks, Non-Linear Edit (Trim+Cut+2x Speed -> 2.50s) & Synced H.264+AAC MP4 Export + ffmpeg stream/RMS audit!
    if (ffmpegBin && fs.existsSync(fixtureMp4Path)) {
      const avExport = await cdp.eval(`(async () => {
        const E = window.CS_ENGINE;
        const resp = await fetch('/fixture-av.mp4');
        const blob = await resp.blob();
        const extracted = await E.extractAudioFromMedia(blob, 320);
        if (!extracted || !extracted.hasAudibleSignal) {
          throw new Error('Failed to extract audible audio from synthetic fixture MP4');
        }

        const vidUrl = URL.createObjectURL(blob);
        const video = document.createElement('video');
        video.muted = true;
        video.preload = 'auto';
        video.src = vidUrl;
        await new Promise((res, rej) => {
          video.onloadedmetadata = res;
          video.onerror = () => rej(new Error('Fixture video metadata load failed'));
        });

        const project = E.createMediaProject({
          name: 'Voiceover Sync Test',
          width: video.videoWidth,
          height: video.videoHeight,
          duration: video.duration,
          waveformPeaks: extracted.waveformPeaks
        });
        // Non-linear timeline edit: [0.5..2.0 @ 1.0x] (1.5s) + [3.0..5.0 @ 2.0x] (1.0s) => EXACT 2.50s edited output!
        project.clips = [
          { id: 'c1', sourceStart: 0.5, sourceEnd: 2.0, speed: 1.0 },
          { id: 'c2', sourceStart: 3.0, sourceEnd: 5.0, speed: 2.0 }
        ];
        project.zoomKeyframes = [
          { id: 'z1', time: 0.3, duration: 1.5, scale: 1.85, targetX: 0.5, targetY: 0.5, preset: 'silky' }
        ];
        const sources = { screen: video, audio: extracted.audioBuffer };

        const res = await E.exportProject(project, sources, {
          format: 'mp4',
          resolution: '720p',
          fps: 30,
          aspectRatio: '16:9',
          watermark: false
        });

        // Also verify mute cleanly strips audio stream
        const mutedRes = await E.exportProject(project, sources, {
          format: 'mp4',
          resolution: '720p',
          fps: 30,
          aspectRatio: '16:9',
          watermark: false,
          audioMuted: true
        });
        URL.revokeObjectURL(vidUrl);

        // Return base64 MP4 bytes to Node for real ffmpeg stream + volumedetect audit
        let bin = '';
        for (let i = 0; i < res.bytes.length; i += 8192) {
          bin += String.fromCharCode(...res.bytes.subarray(i, i + 8192));
        }
        return {
          waveformBins: extracted.waveformPeaks.length,
          hasAudio: res.hasAudio,
          audioCodec: res.audioCodec,
          mutedHasAudio: mutedRes.hasAudio,
          duration: res.duration,
          byteLength: res.bytes.length,
          mp4Base64: btoa(bin)
        };
      })()`);

      assert.equal(avExport.waveformBins, 320);
      assert.equal(avExport.hasAudio, true, 'Exported MP4 must include AAC audio stream');
      assert.equal(avExport.audioCodec, 'aac');
      assert.equal(avExport.mutedHasAudio, false, 'Muted export must cleanly omit audio stream');

      fs.writeFileSync(exportedAvPath, Buffer.from(avExport.mp4Base64, 'base64'));
      const probe = spawnSync(
        ffmpegBin,
        ['-i', exportedAvPath, '-af', 'volumedetect', '-f', 'null', '-'],
        { encoding: 'utf8' }
      );
      const stderr = probe.stderr || '';
      assert.ok(/Stream #0:\d+.*Video: h264/i.test(stderr), 'ffmpeg must verify H.264 video stream:\n' + stderr);
      assert.ok(/Stream #0:\d+.*Audio: aac/i.test(stderr), 'ffmpeg must verify AAC audio stream:\n' + stderr);
      const durMatch = /Duration:\s*00:00:(\d+\.\d+)/.exec(stderr);
      assert.ok(durMatch, 'ffmpeg must report valid container duration:\n' + stderr);
      const actualDur = parseFloat(durMatch[1]);
      assert.ok(actualDur >= 2.38 && actualDur <= 2.65, `Synced edited H.264+AAC duration must be ~2.50s (not 5.0s!), got ${actualDur}s`);
      const volMatch = /mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(stderr);
      assert.ok(volMatch && parseFloat(volMatch[1]) > -30, `AAC audio must contain audible 440Hz tone (mean_volume > -30 dB), got: ${volMatch ? volMatch[0] : 'none'}`);
      console.log(`  [PASS] Real ffmpeg verified synced H.264 + AAC MP4 (${(avExport.byteLength / 1024).toFixed(1)} KB, duration=${actualDur.toFixed(2)}s vs 2.50s edited, ${volMatch[0]}, muted strip=OK)`);
    }

    // 6. Real Chrome Motion-Activity Auto-Zoom on synthetic H.264 MP4 (ZERO click telemetry!)
    if (ffmpegBin && fs.existsSync(motionMp4Path)) {
      const motionAudit = await cdp.eval(`(async () => {
        const E = window.CS_ENGINE;
        const resp = await fetch('/fixture-motion.mp4');
        const blob = await resp.blob();
        const vidUrl = URL.createObjectURL(blob);
        const video = document.createElement('video');
        video.muted = true;
        video.preload = 'auto';
        video.src = vidUrl;
        await new Promise((res, rej) => {
          video.onloadeddata = res;
          video.onerror = () => rej(new Error('Motion fixture video load failed'));
        });
        video.currentTime = 0.25;
        await new Promise((res) => { video.onseeked = res; setTimeout(res, 250); });

        const clips = [{ id: 'mc1', sourceStart: 0, sourceEnd: video.duration, speed: 1.0 }];
        const progressPcts = [];
        const res = await E.analyzeMotionHotspots(video, clips, {
          onProgress: (p) => progressPcts.push(p.percent)
        });
        const restoredTime = video.currentTime;
        URL.revokeObjectURL(vidUrl);

        return {
          elapsedMs: res.elapsedMs,
          sampledFrames: res.sampledFrames,
          keyframes: res.keyframes,
          hotspots: res.hotspots,
          finalPct: progressPcts[progressPcts.length - 1] ?? 0,
          progressCount: progressPcts.length,
          restoredTime
        };
      })()`);

      assert.ok(motionAudit.elapsedMs < 2000, `Expected <2000ms scan on 7s MP4, took ${motionAudit.elapsedMs}ms`);
      assert.equal(motionAudit.finalPct, 100);
      assert.equal(motionAudit.keyframes.length, 2, `Expected 2 discovered UI hotspots, got ${motionAudit.keyframes.length}: ${JSON.stringify(motionAudit.keyframes)}`);

      const [k1, k2] = motionAudit.keyframes;
      const [h1, h2] = motionAudit.hotspots;
      assert.ok(Math.abs(k1.targetX - 0.22) <= 0.12 && Math.abs(k1.targetY - 0.25) <= 0.12, `MP4 Hotspot 1 out of +-12% tolerance: (${k1.targetX}, ${k1.targetY})`);
      assert.ok(Math.abs(k2.targetX - 0.78) <= 0.12 && Math.abs(k2.targetY - 0.72) <= 0.12, `MP4 Hotspot 2 out of +-12% tolerance: (${k2.targetX}, ${k2.targetY})`);
      assert.ok(Math.abs(h1.centroidX - 0.22) <= 0.05 && Math.abs(h1.centroidY - 0.25) <= 0.05, `Raw hotspot 1 centroid drifted: (${h1.centroidX}, ${h1.centroidY})`);
      assert.ok(Math.abs(h2.centroidX - 0.78) <= 0.05 && Math.abs(h2.centroidY - 0.72) <= 0.05, `Raw hotspot 2 centroid drifted: (${h2.centroidX}, ${h2.centroidY})`);

      for (const kf of motionAudit.keyframes) {
        assert.ok(kf.scale >= 1.65 && kf.scale <= 2.25, `MP4 keyframe scale out of [1.65..2.25]: ${kf.scale}`);
        const half = 0.5 / kf.scale;
        assert.ok(kf.targetX >= half - 0.002 && kf.targetX <= 1 - half + 0.002, `targetX violated smart viewport clamp`);
        assert.ok(kf.targetY >= half - 0.002 && kf.targetY <= 1 - half + 0.002, `targetY violated smart viewport clamp`);
      }
      assert.ok(k2.time >= k1.time + k1.duration, `MP4 auto-zoom keyframes overlapped: k1 end=${k1.time + k1.duration}, k2 start=${k2.time}`);
      assert.ok(Math.abs(motionAudit.restoredTime - 0.25) < 0.12, `Video playhead not restored cleanly: ${motionAudit.restoredTime}`);
      console.log(`  [PASS] Real Chrome Motion Auto-Zoom on raw H.264 MP4 (${motionAudit.elapsedMs}ms, ${motionAudit.sampledFrames} frames -> 2 hotspots: (${k1.targetX},${k1.targetY})@${k1.scale}x & (${k2.targetX},${k2.targetY})@${k2.scale}x)`);
    }

    // 7. Motion-Activity Auto-Zoom on built-in 14s PulseMetrics Demo Clip
    const demoMotion = await cdp.eval(`(async () => {
      const E = window.CS_ENGINE;
      const { project, sources } = E.createDemoProject();
      const res = await E.analyzeMotionHotspots(sources.screen, project.clips);
      const cam = new E.SpringCameraEngine(res.keyframes, project.sourceDuration);
      const mid = res.keyframes[0] ? cam.sample(res.keyframes[0].time + 0.6) : null;
      return {
        elapsedMs: res.elapsedMs,
        sampledFrames: res.sampledFrames,
        keyframes: res.keyframes,
        midScale: mid ? mid.scale : 1
      };
    })()`);
    assert.ok(demoMotion.elapsedMs < 2000, `Demo clip motion scan must finish in <2000ms, took ${demoMotion.elapsedMs}ms`);
    assert.ok(demoMotion.keyframes.length >= 2 && demoMotion.keyframes.length <= 5, `Expected 2-5 demo hotspots, got ${demoMotion.keyframes.length}: ${JSON.stringify(demoMotion.keyframes)}`);
    for (let i = 0; i < demoMotion.keyframes.length; i++) {
      const kf = demoMotion.keyframes[i];
      assert.ok(kf.scale >= 1.65 && kf.scale <= 2.25);
      if (i > 0) {
        const prev = demoMotion.keyframes[i - 1];
        assert.ok(kf.time >= prev.time + prev.duration, 'Demo auto-zoom keyframes must not overlap');
      }
    }
    assert.ok(demoMotion.midScale > 1.35, `SpringCameraEngine must smoothly zoom into detected hotspot, got ${demoMotion.midScale}`);
    console.log(`  [PASS] Real Chrome Motion Auto-Zoom on 14s Demo clip (${demoMotion.elapsedMs}ms, ${demoMotion.sampledFrames} frames -> ${demoMotion.keyframes.length} clean keyframes)`);

    assert.equal(errors.length, 0, 'Zero console/JS errors expected: ' + errors.join('\n'));
    assert.equal(externalReqs.length, 0, 'Zero external CDN requests expected: ' + externalReqs.join('\n'));
    console.log('\n🎉 All CineShot Engine Real Chrome WebCodecs H.264+AAC MP4 + GIF + Motion Auto-Zoom + Visual tests passed!');
  } finally {
    cdp.close();
    proc.kill();
    srv.close();
    await sleep(500);
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
    try { fs.rmSync(fixtureMp4Path, { force: true }); } catch {}
    try { fs.rmSync(motionMp4Path, { force: true }); } catch {}
    try { fs.rmSync(exportedAvPath, { force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('❌ Chrome export test failed:', err);
  process.exit(1);
});
