/**
 * CineShot Studio — 14 Curated Apple / macOS / Linear Studio Wallpapers
 * 100% Procedural High-DPI Canvas Renderer (zero external image CDNs, instant 4K caching, optional film grain)
 */
import type { WallpaperDefinition } from './types.ts';

export const WALLPAPERS: readonly WallpaperDefinition[] = [
  {
    id: 'obsidian-silk',
    name: 'Obsidian Silk',
    category: 'studio',
    proOnly: false,
    previewCss: 'radial-gradient(circle at 20% 20%, #2a2f42 0%, #11131a 55%, #07080c 100%)',
    baseColors: ['#090b10', '#131622', '#06070a'],
    blobs: [
      { x: 0.18, y: 0.20, r: 0.65, color: '#3b4a7a', alpha: 0.34 },
      { x: 0.84, y: 0.78, r: 0.58, color: '#8f6b47', alpha: 0.20 },
      { x: 0.52, y: 0.48, r: 0.72, color: '#1e2438', alpha: 0.26 }
    ],
    vignetteStrength: 0.42
  },
  {
    id: 'sonoma-horizon',
    name: 'Sonoma Horizon',
    category: 'apple',
    proOnly: false,
    previewCss: 'linear-gradient(135deg, #1b2845 0%, #5b4069 44%, #c96b59 78%, #f1b679 100%)',
    baseColors: ['#18233d', '#4e395f', '#d98a64'],
    blobs: [
      { x: 0.15, y: 0.15, r: 0.70, color: '#27406b', alpha: 0.62 },
      { x: 0.82, y: 0.25, r: 0.62, color: '#c45b52', alpha: 0.54 },
      { x: 0.68, y: 0.86, r: 0.68, color: '#f3bd78', alpha: 0.65 },
      { x: 0.22, y: 0.84, r: 0.55, color: '#3a2d54', alpha: 0.48 }
    ],
    vignetteStrength: 0.24
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    category: 'apple',
    proOnly: false,
    previewCss: 'linear-gradient(135deg, #0d1b2a 0%, #1e3a5f 48%, #487eb0 82%, #9dc4e0 100%)',
    baseColors: ['#0b1624', '#1b3556', '#5685b0'],
    blobs: [
      { x: 0.20, y: 0.22, r: 0.68, color: '#1d4b7a', alpha: 0.56 },
      { x: 0.84, y: 0.18, r: 0.60, color: '#78b0d8', alpha: 0.48 },
      { x: 0.74, y: 0.84, r: 0.64, color: '#2c5d87', alpha: 0.44 },
      { x: 0.14, y: 0.82, r: 0.50, color: '#0d2138', alpha: 0.52 }
    ],
    vignetteStrength: 0.28
  },
  {
    id: 'clean-alabaster',
    name: 'Keynote Ceramic',
    category: 'minimal',
    proOnly: false,
    previewCss: 'linear-gradient(145deg, #f7f8fa 0%, #e7ebf2 54%, #d6dde8 100%)',
    baseColors: ['#f8f9fb', '#ebeef4', '#dae0ea'],
    blobs: [
      { x: 0.18, y: 0.18, r: 0.65, color: '#ffffff', alpha: 0.75 },
      { x: 0.85, y: 0.22, r: 0.55, color: '#cfe0f5', alpha: 0.36 },
      { x: 0.76, y: 0.85, r: 0.62, color: '#e6d8cc', alpha: 0.30 }
    ],
    vignetteStrength: 0.08
  },
  {
    id: 'cobalt-aura',
    name: 'Cobalt Studio',
    category: 'mesh',
    proOnly: true,
    previewCss: 'linear-gradient(135deg, #081226 0%, #143269 48%, #1e62a8 82%, #47a9d6 100%)',
    baseColors: ['#060d1c', '#102854', '#1d538f'],
    blobs: [
      { x: 0.24, y: 0.24, r: 0.66, color: '#2463c4', alpha: 0.52 },
      { x: 0.82, y: 0.74, r: 0.64, color: '#2ca9d4', alpha: 0.44 },
      { x: 0.78, y: 0.16, r: 0.48, color: '#1b3d82', alpha: 0.45 }
    ],
    vignetteStrength: 0.32
  },
  {
    id: 'emerald-dusk',
    name: 'Emerald Dusk',
    category: 'mesh',
    proOnly: true,
    previewCss: 'linear-gradient(135deg, #071916 0%, #0f3b34 52%, #1d6b5b 82%, #7bb59d 100%)',
    baseColors: ['#061513', '#0e362f', '#1c5c50'],
    blobs: [
      { x: 0.22, y: 0.26, r: 0.68, color: '#1d6f5d', alpha: 0.50 },
      { x: 0.82, y: 0.22, r: 0.54, color: '#d4a36a', alpha: 0.24 },
      { x: 0.72, y: 0.82, r: 0.62, color: '#399e85', alpha: 0.38 }
    ],
    vignetteStrength: 0.34
  },
  {
    id: 'midnight-copper',
    name: 'Midnight Copper',
    category: 'studio',
    proOnly: true,
    previewCss: 'linear-gradient(135deg, #100c0a 0%, #2b1a13 52%, #6e3d28 84%, #c27d52 100%)',
    baseColors: ['#0d0a09', '#241610', '#4f2c1c'],
    blobs: [
      { x: 0.22, y: 0.18, r: 0.65, color: '#9c5633', alpha: 0.42 },
      { x: 0.82, y: 0.78, r: 0.60, color: '#d48c57', alpha: 0.34 },
      { x: 0.50, y: 0.55, r: 0.58, color: '#1c120d', alpha: 0.45 }
    ],
    vignetteStrength: 0.40
  },
  {
    id: 'rose-quartz',
    name: 'Editorial Rose',
    category: 'apple',
    proOnly: true,
    previewCss: 'linear-gradient(135deg, #2b1a22 0%, #6e4555 46%, #c48b8d 80%, #f0d5c8 100%)',
    baseColors: ['#26171e', '#613c4b', '#c7938f'],
    blobs: [
      { x: 0.20, y: 0.24, r: 0.65, color: '#8c5367', alpha: 0.52 },
      { x: 0.84, y: 0.22, r: 0.60, color: '#ebcab9', alpha: 0.54 },
      { x: 0.70, y: 0.86, r: 0.64, color: '#b56e72', alpha: 0.44 }
    ],
    vignetteStrength: 0.22
  },
  {
    id: 'slate-blueprint',
    name: 'Architectural Slate',
    category: 'minimal',
    proOnly: true,
    previewCss: 'linear-gradient(145deg, #0d1016 0%, #171c26 55%, #0a0d12 100%)',
    baseColors: ['#0c0f15', '#161b25', '#090c11'],
    blobs: [
      { x: 0.50, y: 0.35, r: 0.72, color: '#33425c', alpha: 0.30 },
      { x: 0.82, y: 0.82, r: 0.50, color: '#4c5f82', alpha: 0.18 }
    ],
    gridOverlay: true,
    vignetteStrength: 0.44
  },
  {
    id: 'aurora-borealis',
    name: 'Aurora Borealis',
    category: 'mesh',
    proOnly: true,
    previewCss: 'linear-gradient(135deg, #07131e 0%, #10324a 45%, #1d6b7a 75%, #65c9b0 100%)',
    baseColors: ['#06111c', '#103047', '#1a5a68'],
    blobs: [
      { x: 0.18, y: 0.72, r: 0.66, color: '#2b6cb0', alpha: 0.42 },
      { x: 0.54, y: 0.24, r: 0.62, color: '#38b2ac', alpha: 0.44 },
      { x: 0.84, y: 0.68, r: 0.58, color: '#68d391', alpha: 0.32 }
    ],
    vignetteStrength: 0.30
  },
  {
    id: 'sunset-terracotta',
    name: 'Desert Terracotta',
    category: 'apple',
    proOnly: true,
    previewCss: 'linear-gradient(135deg, #261217 0%, #73302c 48%, #c76240 80%, #f2b47e 100%)',
    baseColors: ['#241116', '#692d29', '#c46341'],
    blobs: [
      { x: 0.18, y: 0.20, r: 0.64, color: '#9c3c32', alpha: 0.52 },
      { x: 0.84, y: 0.74, r: 0.66, color: '#f2ba82', alpha: 0.54 },
      { x: 0.76, y: 0.18, r: 0.52, color: '#4d2335', alpha: 0.42 }
    ],
    vignetteStrength: 0.25
  },
  {
    id: 'monochrome-studio',
    name: 'Graphite Pro',
    category: 'minimal',
    proOnly: true,
    previewCss: 'radial-gradient(circle at 50% 30%, #2d3038 0%, #15171c 62%, #090a0d 100%)',
    baseColors: ['#101217', '#1d2027', '#090a0d'],
    blobs: [
      { x: 0.50, y: 0.24, r: 0.72, color: '#454a57', alpha: 0.36 },
      { x: 0.20, y: 0.85, r: 0.55, color: '#272a33', alpha: 0.32 }
    ],
    vignetteStrength: 0.48
  },
  {
    id: 'ocean-velvet',
    name: 'Pacific Velvet',
    category: 'mesh',
    proOnly: true,
    previewCss: 'linear-gradient(140deg, #06101f 0%, #0d2b4e 48%, #155c78 82%, #48a7b8 100%)',
    baseColors: ['#050e1c', '#0d294a', '#16526b'],
    blobs: [
      { x: 0.25, y: 0.75, r: 0.68, color: '#1b4f80', alpha: 0.50 },
      { x: 0.80, y: 0.25, r: 0.62, color: '#3da3b5', alpha: 0.46 }
    ],
    vignetteStrength: 0.34
  },
  {
    id: 'amber-glass',
    name: 'Amber Glass',
    category: 'studio',
    proOnly: true,
    previewCss: 'linear-gradient(135deg, #17120c 0%, #3d2a15 48%, #8c5c26 82%, #e0ae5c 100%)',
    baseColors: ['#14100b', '#362513', '#7d5222'],
    blobs: [
      { x: 0.24, y: 0.22, r: 0.64, color: '#b57b33', alpha: 0.44 },
      { x: 0.78, y: 0.80, r: 0.64, color: '#ebbd6e', alpha: 0.42 }
    ],
    vignetteStrength: 0.36
  }
];

export function getWallpaperById(id: string): WallpaperDefinition {
  return WALLPAPERS.find((w) => w.id === id) || WALLPAPERS[0];
}

/**
 * Renders a curated wallpaper cleanly onto any 2D canvas context.
 */
export function renderWallpaperToContext(
  ctx: CanvasRenderingContext2D,
  wallpaperId: string,
  width: number,
  height: number,
  solidColor = '#11131a'
): void {
  if (wallpaperId === 'solid') {
    ctx.fillStyle = solidColor || '#11131a';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const wp = getWallpaperById(wallpaperId);
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, wp.baseColors[0]);
  grad.addColorStop(0.52, wp.baseColors[1]);
  grad.addColorStop(1, wp.baseColors[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const diag = Math.hypot(width, height);
  for (let i = 0; i < wp.blobs.length; i++) {
    const b = wp.blobs[i];
    const cx = b.x * width;
    const cy = b.y * height;
    const radius = b.r * diag * 0.58;
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    rg.addColorStop(0, b.color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = b.alpha;
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (wp.gridOverlay) {
    const step = Math.max(24, Math.round(Math.min(width, height) * 0.042));
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= width; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = 0; y <= height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  }

  const vig = wp.vignetteStrength ?? 0.25;
  if (vig > 0.01) {
    const vg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.22,
      width * 0.5,
      height * 0.5,
      diag * 0.62
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${vig.toFixed(2)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, width, height);
  }
}

/**
 * Generates a tileable organic monochrome film grain canvas (128x128) for fast pattern overlay.
 */
export function createFilmGrainTile(size = 128): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  // Deterministic LCG PRNG for clean repeatable film texture
  let seed = 0x51a7c0de;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = (seed >>> 24) & 0xff;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 26;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
