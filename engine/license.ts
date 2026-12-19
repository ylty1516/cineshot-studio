/**
 * CineShot Studio — Offline Ed25519 License Engine Adapter (SKU: CINE & ALL)
 *
 * - Compatible 100% with QingZhou Studio's Ed25519 key system (#78):
 *   Public Key Hex: 7b146193768cb52fc54336fdd2398f703710e4d1e87b7a1e2f2bf6344cfad5d9
 *   Payload: QINGZHOU:LICENSE:V1:<SKU>:<8-char-ID>
 * - Priority 1: Delegates to externally injected `window.QZ_VERIFY_KEY(rawKey, 'CINE')` when present.
 * - Priority 2: Built-in pure-TS RFC 8032 Ed25519 public-key-only verifier (ZERO private keys,
 *   works 100% offline in file://, http://, https://, and Node.js).
 * - Clears BOTH `qz_license_v1_CINE` and `qz_license_v1_ALL` cleanly on `clearLicense()`.
 */
import type { EditionMode, LicenseStatus, LicenseVerifyResult, ResolutionPreset } from './types.ts';

export const PRODUCT_SKU = 'CINE';
export const STUDIO_PUBLIC_KEY_HEX = '7b146193768cb52fc54336fdd2398f703710e4d1e87b7a1e2f2bf6344cfad5d9';
export const STORE_URL_PLACEHOLDER = 'https://jungal.live/buy?sku=CINE';

const STORAGE_KEY_CINE = 'qz_license_v1_CINE';
const STORAGE_KEY_ALL = 'qz_license_v1_ALL';

const VALID_SKUS: Record<string, string> = {
  CINE: 'CineShot Studio Pro (Lifetime)',
  ALL: 'QingZhou Studio All-Access Pro',
  LOT: 'StarAura 3D Raffle Pro',
  INV: 'PiaoHuiTong Invoice Pro',
  OFF: 'LocalBox Studio Pro'
};

const B32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const B32_MAP: Record<string, number> = Object.create(null);
for (let i = 0; i < B32_ALPHABET.length; i++) B32_MAP[B32_ALPHABET[i]] = i;

// ---- Pure-TS SHA-512 (FIPS 180-4) ----
const MASK64 = 0xffffffffffffffffn;
const SHA512_K = [
  0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
  0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
  0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
  0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
  0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
  0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
  0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
  0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
  0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
  0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
  0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
  0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
  0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
  0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
  0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
  0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
  0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
  0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
  0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
  0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n
];
const SHA512_IV = [
  0x6a09e667f3bcc908n, 0xbb67ae8584caa73bn, 0x3c6ef372fe94f82bn, 0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n, 0x9b05688c2b3e6c1fn, 0x1f83d9abfb41bd6bn, 0x5be0cd19137e2179n
];

function rotr64(x: bigint, n: number): bigint {
  return ((x >> BigInt(n)) | (x << BigInt(64 - n))) & MASK64;
}

function sha512(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const bitLen = BigInt(len) * 8n;
  const paddedLen = ((len + 17 + 127) >> 7) << 7;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg);
  padded[len] = 0x80;
  for (let i = 0; i < 8; i++) {
    padded[paddedLen - 1 - i] = Number((bitLen >> BigInt(i * 8)) & 0xffn);
  }
  const H = SHA512_IV.slice();
  const W = new Array<bigint>(80);
  for (let off = 0; off < paddedLen; off += 128) {
    for (let t = 0; t < 16; t++) {
      const j = off + t * 8;
      W[t] =
        (BigInt(padded[j]) << 56n) | (BigInt(padded[j + 1]) << 48n) |
        (BigInt(padded[j + 2]) << 40n) | (BigInt(padded[j + 3]) << 32n) |
        (BigInt(padded[j + 4]) << 24n) | (BigInt(padded[j + 5]) << 16n) |
        (BigInt(padded[j + 6]) << 8n) | BigInt(padded[j + 7]);
    }
    for (let t = 16; t < 80; t++) {
      const s0 = rotr64(W[t - 15], 1) ^ rotr64(W[t - 15], 8) ^ (W[t - 15] >> 7n);
      const s1 = rotr64(W[t - 2], 19) ^ rotr64(W[t - 2], 61) ^ (W[t - 2] >> 6n);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) & MASK64;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let r = 0; r < 80; r++) {
      const S1 = rotr64(e, 14) ^ rotr64(e, 18) ^ rotr64(e, 41);
      const ch = (e & f) ^ ((~e & MASK64) & g);
      const temp1 = (h + S1 + ch + SHA512_K[r] + W[r]) & MASK64;
      const S0 = rotr64(a, 28) ^ rotr64(a, 34) ^ rotr64(a, 39);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) & MASK64;
      h = g; g = f; f = e; e = (d + temp1) & MASK64;
      d = c; c = b; b = a; a = (temp1 + temp2) & MASK64;
    }
    H[0] = (H[0] + a) & MASK64; H[1] = (H[1] + b) & MASK64;
    H[2] = (H[2] + c) & MASK64; H[3] = (H[3] + d) & MASK64;
    H[4] = (H[4] + e) & MASK64; H[5] = (H[5] + f) & MASK64;
    H[6] = (H[6] + g) & MASK64; H[7] = (H[7] + h) & MASK64;
  }
  const out = new Uint8Array(64);
  for (let k = 0; k < 8; k++) {
    for (let bIdx = 0; bIdx < 8; bIdx++) {
      out[k * 8 + bIdx] = Number((H[k] >> BigInt((7 - bIdx) * 8)) & 0xffn);
    }
  }
  return out;
}

// ---- Pure-TS Ed25519 Verification (RFC 8032) ----
const P = (1n << 255n) - 19n;
const L = (1n << 252n) + 27742317777372353535851937790883648493n;
const D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
const D2 = (D * 2n) % P;
const SQRT_M1 = 19681161376707505956807079304988542015446066515923890162744021073123829784752n;
const BX = 15112221349535400772501151409588531511454012693041857206046113283949847762202n;
const BY = 46316835694926478169428394003475163141307993866256225615783033603165251855960n;
type Pt = [bigint, bigint, bigint, bigint];
const BASE_POINT: Pt = [BX, BY, 1n, (BX * BY) % P];
const ZERO_POINT: Pt = [0n, 1n, 1n, 0n];

function mod(a: bigint): bigint {
  const r = a % P;
  return r >= 0n ? r : r + P;
}
function modPow(base: bigint, exp: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % P;
    b = (b * b) % P;
    e >>= 1n;
  }
  return result;
}
function pointAdd(p1: Pt, p2: Pt): Pt {
  const A = mod((p1[1] - p1[0]) * (p2[1] - p2[0]));
  const B = mod((p1[1] + p1[0]) * (p2[1] + p2[0]));
  const C = mod(p1[3] * D2 * p2[3]);
  const DD = mod(p1[2] * 2n * p2[2]);
  const E = mod(B - A);
  const F = mod(DD - C);
  const G = mod(DD + C);
  const H = mod(B + A);
  return [mod(E * F), mod(G * H), mod(F * G), mod(E * H)];
}
function pointMul(point: Pt, scalar: bigint): Pt {
  let acc: Pt = ZERO_POINT;
  let addend: Pt = point;
  let k = scalar;
  while (k > 0n) {
    if (k & 1n) acc = pointAdd(acc, addend);
    addend = pointAdd(addend, addend);
    k >>= 1n;
  }
  return acc;
}
function pointEqual(p1: Pt, p2: Pt): boolean {
  return mod(p1[0] * p2[2] - p2[0] * p1[2]) === 0n && mod(p1[1] * p2[2] - p2[1] * p1[2]) === 0n;
}
function leBytesToBigInt(bytes: Uint8Array): bigint {
  let res = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) res = (res << 8n) | BigInt(bytes[i]);
  return res;
}
function decodePoint(bytes: Uint8Array): Pt | null {
  if (!bytes || bytes.length !== 32) return null;
  const copy = new Uint8Array(bytes);
  const xSign = (copy[31] >> 7) & 1;
  copy[31] &= 0x7f;
  const y = leBytesToBigInt(copy);
  if (y >= P) return null;
  const y2 = (y * y) % P;
  const u = mod(y2 - 1n);
  const v = mod(D * y2 + 1n);
  const v3 = mod(v * v * v);
  const v7 = mod(v3 * v3 * v);
  let x = mod(u * v3 * modPow(mod(u * v7), (P - 5n) >> 3n));
  const vx2 = mod(v * x * x);
  if (vx2 !== u) {
    if (vx2 === mod(-u)) x = mod(x * SQRT_M1);
    else return null;
  }
  if (x === 0n && xSign === 1) return null;
  if ((x & 1n) !== BigInt(xSign)) x = P - x;
  return [x, y, 1n, (x * y) % P];
}
function hexToBytes(hex: string): Uint8Array | null {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
function decodeBase32(str: string): Uint8Array | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const idx = B32_MAP[str[i]];
    if (idx === undefined) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (bits > 0 && (value & ((1 << bits) - 1)) !== 0) return null;
  return new Uint8Array(out);
}

function ed25519Verify(sig: Uint8Array, msg: Uint8Array, pub: Uint8Array): boolean {
  if (sig.length !== 64 || pub.length !== 32) return false;
  const A = decodePoint(pub);
  if (!A) return false;
  const Rbytes = sig.subarray(0, 32);
  const Sbytes = sig.subarray(32, 64);
  const R = decodePoint(Rbytes);
  if (!R) return false;
  const S = leBytesToBigInt(Sbytes);
  if (S >= L) return false;
  const buf = new Uint8Array(64 + msg.length);
  buf.set(Rbytes, 0);
  buf.set(pub, 32);
  buf.set(msg, 64);
  const k = leBytesToBigInt(sha512(buf)) % L;
  return pointEqual(pointMul(BASE_POINT, S), pointAdd(R, pointMul(A, k)));
}

const DEFAULT_PUB_BYTES = hexToBytes(STUDIO_PUBLIC_KEY_HEX)!;

const REASON_MSG: Record<string, string> = {
  empty: 'Please enter your license key.',
  invalid_format: 'Invalid key format. Expected QZ-CINE-XXXXXXXX-... or QZ-ALL-XXXXXXXX-...',
  invalid_sku: 'Unrecognized product SKU in license key.',
  sku_mismatch: 'This key belongs to another product. CineShot Studio accepts QZ-CINE or QZ-ALL keys.',
  invalid_signature: 'Signature verification failed. Check that the full key was copied.',
  ok: 'License verified offline! 1080p/4K MP4 export, zero watermark & all Pro effects unlocked.'
};

export function verifyCineShotKeySync(rawKey: string, overridePubKeyHex?: string): LicenseVerifyResult {
  const fail = (reason: string, sku: string | null = null, keyId: string | null = null): LicenseVerifyResult => ({
    valid: false,
    sku,
    keyId,
    isBundle: sku === 'ALL',
    productName: (sku && VALID_SKUS[sku]) || null,
    normalizedKey: null,
    reason,
    message: REASON_MSG[reason] || 'License verification failed.'
  });

  if (typeof rawKey !== 'string' || !rawKey.trim()) return fail('empty');

  // Priority 1: Use host-injected studio verifier if present and no custom test key override
  const g = globalThis as unknown as { QZ_VERIFY_KEY?: (k: string, sku: string) => Record<string, unknown> | boolean };
  if (!overridePubKeyHex && typeof g.QZ_VERIFY_KEY === 'function') {
    const ext = g.QZ_VERIFY_KEY(rawKey.trim(), PRODUCT_SKU);
    if (typeof ext === 'boolean') {
      return ext
        ? {
            valid: true,
            sku: PRODUCT_SKU,
            keyId: '',
            isBundle: false,
            productName: VALID_SKUS.CINE,
            normalizedKey: rawKey.trim().toUpperCase(),
            reason: 'ok',
            message: REASON_MSG.ok
          }
        : fail('invalid_signature');
    }
    if (ext && typeof ext === 'object') {
      const valid = !!ext.valid;
      const sku = typeof ext.sku === 'string' ? ext.sku : null;
      const keyId = typeof ext.keyId === 'string' ? ext.keyId : null;
      const reason = typeof ext.reason === 'string' ? ext.reason : (valid ? 'ok' : 'invalid_signature');
      if (valid && sku && sku !== PRODUCT_SKU && sku !== 'ALL') {
        return fail('sku_mismatch', sku, keyId);
      }
      return {
        valid,
        sku,
        keyId,
        isBundle: sku === 'ALL' || !!ext.isBundle,
        productName: (typeof ext.productName === 'string' && ext.productName) || (sku && VALID_SKUS[sku]) || null,
        normalizedKey: typeof ext.normalizedKey === 'string' ? ext.normalizedKey : null,
        reason,
        message: valid ? REASON_MSG.ok : (REASON_MSG[reason] || 'License verification failed.')
      };
    }
  }

  // Priority 2: Built-in pure-TS Ed25519 verification
  const compact = rawKey.trim().replace(/\s+/g, '').toUpperCase();
  const parts = compact.split('-');
  if (parts.length < 4 || parts[0] !== 'QZ') return fail('invalid_format');
  const sku = parts[1];
  const keyId = parts[2];
  const sigB32 = parts.slice(3).join('');
  if (!VALID_SKUS[sku]) return fail('invalid_sku', sku);
  if (!/^[A-Z0-9]{8}$/.test(keyId)) return fail('invalid_format', sku);
  if (sigB32.length !== 103 || !/^[A-Z2-7]{103}$/.test(sigB32)) return fail('invalid_format', sku, keyId);
  if (sku !== PRODUCT_SKU && sku !== 'ALL') return fail('sku_mismatch', sku, keyId);

  const sigBytes = decodeBase32(sigB32);
  if (!sigBytes || sigBytes.length !== 64) return fail('invalid_format', sku, keyId);
  const pubBytes = overridePubKeyHex ? hexToBytes(overridePubKeyHex) : DEFAULT_PUB_BYTES;
  if (!pubBytes || pubBytes.length !== 32) return fail('invalid_format', sku, keyId);

  const msg = new TextEncoder().encode(`QINGZHOU:LICENSE:V1:${sku}:${keyId}`);
  if (!ed25519Verify(sigBytes, msg, pubBytes)) return fail('invalid_signature', sku, keyId);

  return {
    valid: true,
    sku,
    keyId,
    isBundle: sku === 'ALL',
    productName: VALID_SKUS[sku],
    normalizedKey: `QZ-${sku}-${keyId}-${sigB32}`,
    reason: 'ok',
    message: REASON_MSG.ok
  };
}

export class CineShotLicenseManager {
  private edition: EditionMode;
  private storeUrl: string;
  private storage: Storage | null;
  private overridePubKeyHex?: string;
  private activeResult: LicenseVerifyResult | null = null;

  constructor(options?: {
    edition?: EditionMode;
    storeUrl?: string;
    storage?: Storage | null;
    overridePubKeyHex?: string;
  }) {
    this.edition = options?.edition ?? 'demo';
    this.storeUrl = options?.storeUrl ?? STORE_URL_PLACEHOLDER;
    this.storage = options?.storage !== undefined
      ? options.storage
      : (typeof localStorage !== 'undefined' ? localStorage : null);
    this.overridePubKeyHex = options?.overridePubKeyHex;
    this.restoreSaved();
  }

  verify(rawKey: string): LicenseVerifyResult {
    return verifyCineShotKeySync(rawKey, this.overridePubKeyHex);
  }

  activate(rawKey: string): LicenseVerifyResult {
    const res = this.verify(rawKey);
    if (res.valid && res.normalizedKey) {
      this.activeResult = res;
      try {
        this.storage?.setItem(res.isBundle ? STORAGE_KEY_ALL : STORAGE_KEY_CINE, res.normalizedKey);
      } catch {}
    }
    return res;
  }

  restoreSaved(): LicenseStatus {
    if (this.edition === 'pro') {
      return this.getStatus();
    }
    try {
      const candidates = [
        this.storage?.getItem(STORAGE_KEY_CINE),
        this.storage?.getItem(STORAGE_KEY_ALL)
      ].filter((v): v is string => !!v);
      for (const k of candidates) {
        const res = this.verify(k);
        if (res.valid) {
          this.activeResult = res;
          return this.getStatus();
        }
      }
    } catch {}
    this.activeResult = null;
    return this.getStatus();
  }

  clearLicense(): void {
    if (this.edition === 'pro') return;
    this.activeResult = null;
    try {
      this.storage?.removeItem(STORAGE_KEY_CINE);
      this.storage?.removeItem(STORAGE_KEY_ALL);
    } catch {}
  }

  isProUnlocked(): boolean {
    return this.edition === 'pro' || !!(this.activeResult && this.activeResult.valid);
  }

  canExportResolution(res: ResolutionPreset): boolean {
    if (this.isProUnlocked()) return true;
    return res === '720p';
  }

  shouldShowWatermark(): boolean {
    return this.edition === 'demo' && !this.isProUnlocked();
  }

  getStatus(): LicenseStatus {
    const unlocked = this.isProUnlocked();
    return {
      edition: this.edition,
      unlocked,
      sku: this.edition === 'pro' ? PRODUCT_SKU : (this.activeResult?.sku || ''),
      keyId: this.activeResult?.keyId || '',
      isBundle: !!this.activeResult?.isBundle,
      productName:
        this.edition === 'pro'
          ? 'CineShot Studio Pro Offline'
          : (this.activeResult?.productName || 'CineShot Studio Free'),
      storeUrl: this.storeUrl,
      maxFreeResolution: unlocked ? '4k' : '720p',
      showWatermark: this.shouldShowWatermark()
    };
  }
}
