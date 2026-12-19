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
import { spawn } from 'node:child_process';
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

function startTranspilingEngineServer() {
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
  console.log('=== CineShot Engine Real Chrome WebCodecs MP4 + GIF + Visual Render Test ===');
  const { srv, port } = await startTranspilingEngineServer();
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

    assert.equal(errors.length, 0, 'Zero console/JS errors expected: ' + errors.join('\n'));
    assert.equal(externalReqs.length, 0, 'Zero external CDN requests expected: ' + externalReqs.join('\n'));
    console.log('\n🎉 All CineShot Engine Real Chrome WebCodecs MP4 + GIF + Visual tests passed!');
  } finally {
    cdp.close();
    proc.kill();
    srv.close();
    await sleep(500);
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
}

run().catch((err) => {
  console.error('❌ Chrome export test failed:', err);
  process.exit(1);
});
