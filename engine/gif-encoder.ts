/**
 * CineShot Studio — Pure TypeScript GIF89a Animated GIF Encoder
 * Features: Median-Cut Adaptive 256-Color Palette + 4x4 Ordered Bayer Dithering + Variable-Code LZW Compression.
 * Zero external dependencies — works cleanly in Browser, Web Worker, and Node.js!
 */

const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5
];

interface ColorBox {
  indices: number[];
  rMin: number; rMax: number;
  gMin: number; gMax: number;
  bMin: number; bMax: number;
}

function buildMedianCutPalette(rgba: Uint8ClampedArray, maxColors = 256): Uint8Array {
  // Sample pixels cleanly (stride to keep quantization < 15ms even on 1080p)
  const totalPixels = rgba.length >>> 2;
  const step = Math.max(1, Math.floor(totalPixels / 18000));
  const samplesR: number[] = [];
  const samplesG: number[] = [];
  const samplesB: number[] = [];
  const allIdx: number[] = [];

  for (let p = 0; p < totalPixels; p += step) {
    const off = p << 2;
    allIdx.push(samplesR.length);
    samplesR.push(rgba[off]);
    samplesG.push(rgba[off + 1]);
    samplesB.push(rgba[off + 2]);
  }

  function makeBox(indices: number[]): ColorBox {
    let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
    for (let i = 0; i < indices.length; i++) {
      const id = indices[i];
      const r = samplesR[id], g = samplesG[id], b = samplesB[id];
      if (r < rMin) rMin = r; if (r > rMax) rMax = r;
      if (g < gMin) gMin = g; if (g > gMax) gMax = g;
      if (b < bMin) bMin = b; if (b > bMax) bMax = b;
    }
    return { indices, rMin, rMax, gMin, gMax, bMin, bMax };
  }

  const boxes: ColorBox[] = [makeBox(allIdx)];

  while (boxes.length < maxColors) {
    let bestIdx = -1;
    let bestRange = 0;
    for (let i = 0; i < boxes.length; i++) {
      const bx = boxes[i];
      if (bx.indices.length < 2) continue;
      const range = Math.max(bx.rMax - bx.rMin, bx.gMax - bx.gMin, bx.bMax - bx.bMin);
      if (range > bestRange) {
        bestRange = range;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestRange === 0) break;

    const target = boxes.splice(bestIdx, 1)[0];
    const rRange = target.rMax - target.rMin;
    const gRange = target.gMax - target.gMin;
    const bRange = target.bMax - target.bMin;
    const chan = rRange >= gRange && rRange >= bRange ? samplesR : (gRange >= bRange ? samplesG : samplesB);

    target.indices.sort((a, b) => chan[a] - chan[b]);
    const mid = target.indices.length >>> 1;
    boxes.push(makeBox(target.indices.slice(0, mid)));
    boxes.push(makeBox(target.indices.slice(mid)));
  }

  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < boxes.length && i < 256; i++) {
    const ids = boxes[i].indices;
    let sr = 0, sg = 0, sb = 0;
    for (let j = 0; j < ids.length; j++) {
      const id = ids[j];
      sr += samplesR[id];
      sg += samplesG[id];
      sb += samplesB[id];
    }
    const n = Math.max(1, ids.length);
    palette[i * 3] = Math.round(sr / n);
    palette[i * 3 + 1] = Math.round(sg / n);
    palette[i * 3 + 2] = Math.round(sb / n);
  }
  return palette;
}

function quantizeFrameToIndices(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  palette: Uint8Array
): Uint8Array {
  const out = new Uint8Array(width * height);
  // 5-5-5 RGB LUT cache (32,768 entries) makes nearest-color lookup O(1)
  const lut = new Int16Array(32768);
  lut.fill(-1);

  function nearestColor(r: number, g: number, b: number): number {
    const key = ((r >>> 3) << 10) | ((g >>> 3) << 5) | (b >>> 3);
    const cached = lut[key];
    if (cached >= 0) return cached;
    let best = 0;
    let bestDist = 1e9;
    for (let i = 0; i < 256; i++) {
      const dr = r - palette[i * 3];
      const dg = g - palette[i * 3 + 1];
      const db = b - palette[i * 3 + 2];
      // Perceptual RGB weights (2*R^2 + 4*G^2 + 3*B^2)
      const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
        if (dist === 0) break;
      }
    }
    lut[key] = best;
    return best;
  }

  for (let y = 0; y < height; y++) {
    const rowOff = (y & 3) << 2;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx << 2;
      // Subtle 4x4 ordered dithering (+/- 5 levels) preserves smooth gradients cleanly
      const dither = (BAYER_4X4[rowOff | (x & 3)] - 7.5) * 0.7;
      const r = Math.max(0, Math.min(255, Math.round(rgba[p] + dither)));
      const g = Math.max(0, Math.min(255, Math.round(rgba[p + 1] + dither)));
      const b = Math.max(0, Math.min(255, Math.round(rgba[p + 2] + dither)));
      out[idx] = nearestColor(r, g, b);
    }
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  // Flat hash table for fast LZW dictionary (size 5003 prime)
  const TABLE_SIZE = 5003;
  const keys = new Int32Array(TABLE_SIZE);
  const vals = new Int16Array(TABLE_SIZE);
  keys.fill(-1);

  const bytesOut: number[] = [minCodeSize];
  const subBlock = new Uint8Array(255);
  let subLen = 0;
  let bitBuf = 0;
  let bitCount = 0;

  function flushSubBlock() {
    if (subLen > 0) {
      bytesOut.push(subLen);
      for (let i = 0; i < subLen; i++) bytesOut.push(subBlock[i]);
      subLen = 0;
    }
  }

  function emitCode(code: number) {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      subBlock[subLen++] = bitBuf & 0xff;
      if (subLen === 255) flushSubBlock();
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  }

  emitCode(clearCode);
  let prefix = indices.length > 0 ? indices[0] : 0;

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const combined = (prefix << 8) | k;
    let slot = ((combined * 2654435761) >>> 0) % TABLE_SIZE;
    let found = -1;
    while (keys[slot] !== -1) {
      if (keys[slot] === combined) {
        found = vals[slot];
        break;
      }
      slot = (slot + 1) % TABLE_SIZE;
    }

    if (found >= 0) {
      prefix = found;
    } else {
      emitCode(prefix);
      if (nextCode < 4096) {
        keys[slot] = combined;
        vals[slot] = nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emitCode(clearCode);
        keys.fill(-1);
        codeSize = minCodeSize + 1;
        nextCode = eoiCode + 1;
      }
      prefix = k;
    }
  }

  if (indices.length > 0) emitCode(prefix);
  emitCode(eoiCode);

  if (bitCount > 0) {
    subBlock[subLen++] = bitBuf & 0xff;
  }
  flushSubBlock();
  bytesOut.push(0x00); // Block terminator
  return new Uint8Array(bytesOut);
}

export class Gif89aEncoder {
  private readonly width: number;
  private readonly height: number;
  private readonly chunks: Uint8Array[] = [];
  private headerWritten = false;
  private globalPalette: Uint8Array | null = null;

  constructor(width: number, height: number) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
  }

  addFrame(rgba: Uint8ClampedArray, delayMs: number): void {
    const palette = buildMedianCutPalette(rgba, 256);
    if (!this.headerWritten) {
      this.globalPalette = palette;
      this.writeHeader(palette);
      this.headerWritten = true;
    }

    const useLocalPalette = this.chunks.length > 3; // Refresh local palette per frame for razor-sharp UI colors
    const activePalette = useLocalPalette ? palette : this.globalPalette!;
    const indices = quantizeFrameToIndices(rgba, this.width, this.height, activePalette);
    const lzw = lzwEncode(indices, 8);

    // Graphic Control Extension (8 bytes)
    const delayCs = Math.max(2, Math.round(delayMs / 10));
    const gce = new Uint8Array([
      0x21, 0xf9, 0x04,
      0x04, // disposal = none
      delayCs & 0xff, (delayCs >>> 8) & 0xff,
      0x00, 0x00
    ]);
    this.chunks.push(gce);

    // Image Descriptor (10 bytes)
    const desc = new Uint8Array(10);
    desc[0] = 0x2c;
    desc[5] = this.width & 0xff;
    desc[6] = (this.width >>> 8) & 0xff;
    desc[7] = this.height & 0xff;
    desc[8] = (this.height >>> 8) & 0xff;
    desc[9] = useLocalPalette ? 0x87 : 0x00; // Local Color Table Flag (256 colors)
    this.chunks.push(desc);

    if (useLocalPalette) {
      this.chunks.push(activePalette);
    }
    this.chunks.push(lzw);
  }

  private writeHeader(palette: Uint8Array): void {
    const header = new Uint8Array(13);
    // "GIF89a"
    header[0] = 0x47; header[1] = 0x49; header[2] = 0x46;
    header[3] = 0x38; header[4] = 0x39; header[5] = 0x61;
    header[6] = this.width & 0xff; header[7] = (this.width >>> 8) & 0xff;
    header[8] = this.height & 0xff; header[9] = (this.height >>> 8) & 0xff;
    header[10] = 0xf7; // Global color table flag, 8-bit color resolution, 256 colors
    header[11] = 0x00;
    header[12] = 0x00;
    this.chunks.push(header, palette);

    // NETSCAPE2.0 Infinite Loop Application Extension
    this.chunks.push(new Uint8Array([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, 0x00, 0x00, 0x00
    ]));
  }

  finish(): Uint8Array {
    if (!this.headerWritten) {
      this.writeHeader(new Uint8Array(256 * 3));
      this.headerWritten = true;
    }
    this.chunks.push(new Uint8Array([0x3b])); // GIF Trailer
    let total = 0;
    for (let i = 0; i < this.chunks.length; i++) total += this.chunks[i].length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      out.set(this.chunks[i], offset);
      offset += this.chunks[i].length;
    }
    return out;
  }
}
