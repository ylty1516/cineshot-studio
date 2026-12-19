/**
 * CineShot Studio — Built-In 14-Second 1920x1080 Realistic SaaS Dashboard Demo Source
 *
 * Delivers an instant 10-second AHA moment with ZERO permissions or file upload:
 * - Renders an ultra-crisp Linear/Stripe-caliber SaaS Revenue Analytics app ("PulseMetrics")
 *   at full 1920x1080 resolution with 3 synchronized interactive beats:
 *     Beat 1 (t=2.0s): Cursor clicks "90 Days" KPI timeframe -> live revenue animates $148,920 -> $412,680 (+34.8%)
 *     Beat 2 (t=5.8s): Cursor glides & clicks revenue chart peak -> glowing data popover ("Dec 18 · $19,480 MRR")
 *     Beat 3 (t=9.6s): Cursor clicks "Export Report" (⌘E) -> frosted export modal opens & shows crisp checkmark!
 * - Includes exact cursor track, 3 click events, 2 keycap HUD events, 3 pre-baked Silky spring zoom keyframes,
 *   3 clean captions, AND an optional procedural studio presenter webcam avatar so Auto-Shrink PiP works out of the box!
 */
import type { CaptionItem, CursorPoint, KeyBadgeEvent, ZoomKeyframe } from './types.ts';

export const DEMO_DURATION = 14.0;
export const DEMO_WIDTH = 1920;
export const DEMO_HEIGHT = 1080;

const FONT_UI = '"Inter", "Segoe UI", -apple-system, BlinkMacSystemFont, "Microsoft YaHei", sans-serif';
const FONT_MONO = '"JetBrains Mono", "Cascadia Code", Consolas, monospace';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

// Synchronized cursor choreography across the 14s demo
export function createDemoCursorTrack(): CursorPoint[] {
  return [
    { time: 0.0, x: 0.48, y: 0.46 },
    { time: 0.8, x: 0.56, y: 0.34 },
    { time: 1.5, x: 0.72, y: 0.145 },
    { time: 1.95, x: 0.752, y: 0.122 },
    { time: 2.05, x: 0.752, y: 0.122, pressed: true, clickId: 'demo_click_1' }, // Click "90D" toggle
    { time: 2.22, x: 0.752, y: 0.122, pressed: false },
    { time: 3.1, x: 0.38, y: 0.28 },
    { time: 4.1, x: 0.44, y: 0.48 },
    { time: 5.2, x: 0.585, y: 0.455 },
    { time: 5.75, x: 0.606, y: 0.435 },
    { time: 5.85, x: 0.606, y: 0.435, pressed: true, clickId: 'demo_click_2' }, // Click exact chart peak node
    { time: 6.02, x: 0.606, y: 0.435, pressed: false },
    { time: 7.4, x: 0.612, y: 0.44 },
    { time: 8.5, x: 0.82, y: 0.24 },
    { time: 9.45, x: 0.885, y: 0.122 },
    { time: 9.60, x: 0.885, y: 0.122, pressed: true, clickId: 'demo_click_3' }, // Click "Export Report"
    { time: 9.76, x: 0.885, y: 0.122, pressed: false },
    { time: 10.6, x: 0.56, y: 0.58 },
    { time: 11.4, x: 0.565, y: 0.615 },
    { time: 11.55, x: 0.565, y: 0.615, pressed: true, clickId: 'demo_click_4' }, // Click "Download PDF"
    { time: 11.72, x: 0.565, y: 0.615, pressed: false },
    { time: 13.0, x: 0.52, y: 0.52 },
    { time: 14.0, x: 0.50, y: 0.50 }
  ];
}

export function createDemoKeyEvents(): KeyBadgeEvent[] {
  return [
    { time: 1.9, duration: 1.3, keys: ['⌘', 'K'] },
    { time: 9.45, duration: 1.5, keys: ['Ctrl', 'E'] }
  ];
}

export function createDemoZoomKeyframes(): ZoomKeyframe[] {
  return [
    {
      id: 'zoom_demo_1',
      time: 1.65,
      duration: 2.35,
      scale: 2.05,
      targetX: 0.66,
      targetY: 0.19,
      preset: 'silky'
    },
    {
      id: 'zoom_demo_2',
      time: 5.35,
      duration: 2.65,
      scale: 2.15,
      targetX: 0.56,
      targetY: 0.47,
      preset: 'silky'
    },
    {
      id: 'zoom_demo_3',
      time: 9.35,
      duration: 3.35,
      scale: 1.92,
      targetX: 0.56,
      targetY: 0.50,
      preset: 'cinematic'
    }
  ];
}

export function createDemoCaptions(): CaptionItem[] {
  return [
    {
      id: 'cap_demo_1',
      startTime: 1.4,
      endTime: 4.3,
      text: 'Automatic damped-spring zoom follows every click',
      position: 'bottom',
      style: 'apple-glass'
    },
    {
      id: 'cap_demo_2',
      startTime: 5.2,
      endTime: 8.3,
      text: 'Silky camera motion blur + crisp 60fps UI clarity',
      position: 'bottom',
      style: 'apple-glass'
    },
    {
      id: 'cap_demo_3',
      startTime: 9.3,
      endTime: 12.9,
      text: 'Export 4K H.264 MP4 & GIF 100% locally in your browser',
      position: 'bottom',
      style: 'apple-glass'
    }
  ];
}

/**
 * Draws the 1920x1080 realistic SaaS Dashboard screen at exact sourceTime (0..14s).
 */
export function drawDemoSaaSFrame(
  ctx: CanvasRenderingContext2D,
  sourceTime: number,
  width: number,
  height: number
): void {
  ctx.save();
  const sx = width / DEMO_WIDTH;
  const sy = height / DEMO_HEIGHT;
  ctx.scale(sx, sy);

  const is90d = sourceTime >= 2.05;
  const morph90 = easeOutCubic((sourceTime - 2.05) / 0.55);
  const peakSelected = sourceTime >= 5.85 && sourceTime < 9.6;
  const peakAnim = easeOutCubic((sourceTime - 5.85) / 0.35);
  const modalOpen = sourceTime >= 9.6;
  const modalAnim = easeOutCubic((sourceTime - 9.6) / 0.32);
  const exportDone = sourceTime >= 11.55;
  const exportAnim = easeOutCubic((sourceTime - 11.55) / 0.35);

  // 1. Obsidian App Background (#0C0E14)
  ctx.fillStyle = '#0c0e14';
  ctx.fillRect(0, 0, DEMO_WIDTH, DEMO_HEIGHT);

  // 2. Left Sidebar (260px)
  ctx.fillStyle = '#0f121a';
  ctx.fillRect(0, 0, 260, DEMO_HEIGHT);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(260, 0, 1, DEMO_HEIGHT);

  // Brand mark
  const logoGrad = ctx.createLinearGradient(28, 28, 60, 60);
  logoGrad.addColorStop(0, '#38bdf8');
  logoGrad.addColorStop(1, '#6366f1');
  rrect(ctx, 28, 28, 34, 34, 9);
  ctx.fillStyle = logoGrad;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 18px ' + FONT_UI;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('P', 45, 46);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 18px ' + FONT_UI;
  ctx.fillText('PulseMetrics', 74, 41);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 12px ' + FONT_UI;
  ctx.fillText('Enterprise Workspace', 74, 58);

  // Sidebar navigation items
  const navItems = [
    { label: 'Overview', active: true },
    { label: 'Revenue Analytics', active: false },
    { label: 'Subscriptions', active: false },
    { label: 'Customer Cohorts', active: false },
    { label: 'Conversion Funnels', active: false },
    { label: 'Billing & Payouts', active: false },
    { label: 'API & Webhooks', active: false }
  ];
  navItems.forEach((item, idx) => {
    const ny = 112 + idx * 46;
    if (item.active) {
      rrect(ctx, 18, ny, 224, 38, 10);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.13)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = item.active ? '#38bdf8' : '#64748b';
    ctx.beginPath();
    ctx.arc(38, ny + 19, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = item.active ? '#f8fafc' : '#94a3b8';
    ctx.font = (item.active ? '600' : '500') + ' 14.5px ' + FONT_UI;
    ctx.fillText(item.label, 54, ny + 19);
  });

  // Sidebar bottom live sync card
  rrect(ctx, 20, 966, 220, 82, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(38, 992, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 13px ' + FONT_UI;
  ctx.fillText('Live Stream Connected', 52, 992);
  ctx.fillStyle = '#64748b';
  ctx.font = '400 12px ' + FONT_MONO;
  ctx.fillText('latency 14ms · us-east-1', 38, 1022);

  // 3. Top Main Header Bar
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px ' + FONT_UI;
  ctx.fillText('Revenue Command Center', 306, 58);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 14px ' + FONT_UI;
  ctx.fillText('Real-time MRR, churn velocity, and global checkout conversion', 306, 86);

  // Timeframe pill selector (30D / 90D / 12M) around x=1360..1535, y=112..152
  rrect(ctx, 1340, 110, 214, 42, 11);
  ctx.fillStyle = '#141925';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Active sliding pill
  const pillX = 1345 + morph90 * 69;
  rrect(ctx, pillX, 115, 66, 32, 8);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();

  const ranges = ['30D', '90D', '12M'];
  ctx.textAlign = 'center';
  ranges.forEach((lbl, idx) => {
    const active = (idx === 0 && !is90d) || (idx === 1 && is90d);
    ctx.fillStyle = active ? '#041222' : '#94a3b8';
    ctx.font = '700 13.5px ' + FONT_UI;
    ctx.fillText(lbl, 1378 + idx * 69, 131);
  });

  // "Export Report" CTA button at x=1574..1846, y=110..152 (center norm x≈0.89, y≈0.122)
  const expGrad = ctx.createLinearGradient(1576, 110, 1846, 152);
  expGrad.addColorStop(0, '#f8fafc');
  expGrad.addColorStop(1, '#dbeafe');
  rrect(ctx, 1576, 110, 270, 42, 11);
  ctx.fillStyle = expGrad;
  ctx.fill();
  ctx.fillStyle = '#090d16';
  ctx.font = '700 14.5px ' + FONT_UI;
  ctx.fillText('Export Board Report   ⌘E', 1711, 131);
  ctx.textAlign = 'left';

  // 4. Four Executive KPI Cards (y=182..318)
  const mrrVal = Math.round(148920 + morph90 * 263760);
  const custVal = Math.round(1284 + morph90 * 2148);
  const convVal = (4.82 + morph90 * 1.46).toFixed(2);
  const nrrVal = (118.4 + morph90 * 9.2).toFixed(1);

  const kpis = [
    { label: is90d ? '90-Day Net Revenue' : 'Monthly Recurring Rev', val: '$' + mrrVal.toLocaleString('en-US'), delta: is90d ? '+34.8%' : '+28.4%', color: '#38bdf8' },
    { label: 'Active Paid Teams', val: custVal.toLocaleString('en-US'), delta: is90d ? '+41.2%' : '+19.1%', color: '#34d399' },
    { label: 'Checkout Conversion', val: convVal + '%', delta: '+1.4%', color: '#f59e0b' },
    { label: 'Net Dollar Retention', val: nrrVal + '%', delta: '+4.6%', color: '#a78bfa' }
  ];

  kpis.forEach((k, idx) => {
    const kx = 306 + idx * 390;
    const ky = 180;
    rrect(ctx, kx, ky, 370, 136, 16);
    ctx.fillStyle = '#121622';
    ctx.fill();
    ctx.strokeStyle = idx === 0 && is90d ? 'rgba(56, 189, 248, 0.45)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = idx === 0 && is90d ? 1.5 : 1;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 14px ' + FONT_UI;
    ctx.fillText(k.label, kx + 24, ky + 34);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 36px ' + FONT_UI;
    ctx.fillText(k.val, kx + 24, ky + 82);

    rrect(ctx, kx + 24, ky + 104, 76, 22, 999);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
    ctx.fill();
    ctx.fillStyle = '#34d399';
    ctx.font = '700 12px ' + FONT_MONO;
    ctx.fillText(k.delta, kx + 36, ky + 115);

    // Subtle mini sparkline right side
    ctx.strokeStyle = k.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let s = 0; s < 7; s++) {
      const sxp = kx + 244 + s * 17;
      const syp = ky + 108 - (s * 6 + Math.sin(s * 1.4 + idx) * 8 + morph90 * 10);
      if (s === 0) ctx.moveTo(sxp, syp);
      else ctx.lineTo(sxp, syp);
    }
    ctx.stroke();
  });

  // 5. Main Interactive Revenue Trajectory Chart (x=306..1400, y=346..752)
  rrect(ctx, 306, 346, 1080, 404, 18);
  ctx.fillStyle = '#121622';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 19px ' + FONT_UI;
  ctx.fillText('Daily Revenue Velocity (USD)', 334, 384);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 13px ' + FONT_UI;
  ctx.fillText(is90d ? 'Oct 1 – Dec 19 · 90-day expanded cohort' : 'Nov 19 – Dec 19 · 30-day rolling window', 334, 408);

  // Chart horizontal gridlines
  const chartL = 356, chartR = 1344, chartT = 446, chartB = 702;
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let g = 0; g < 5; g++) {
    const gy = chartT + (g * (chartB - chartT)) / 4;
    ctx.beginPath();
    ctx.moveTo(chartL, gy);
    ctx.lineTo(chartR, gy);
    ctx.stroke();
  }

  const baseCurve = [0.22, 0.28, 0.25, 0.34, 0.41, 0.38, 0.52, 0.57, 0.64, 0.78, 0.72, 0.89];
  const expandedCurve = [0.18, 0.26, 0.33, 0.42, 0.49, 0.55, 0.63, 0.68, 0.77, 0.92, 0.86, 0.96];
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < baseCurve.length; i++) {
    const v = baseCurve[i] + (expandedCurve[i] - baseCurve[i]) * morph90;
    const px = chartL + (i / (baseCurve.length - 1)) * (chartR - chartL);
    const py = chartB - v * (chartB - chartT - 12);
    pts.push({ x: px, y: py });
  }

  // Area fill under spline
  const areaGrad = ctx.createLinearGradient(0, chartT, 0, chartB);
  areaGrad.addColorStop(0, 'rgba(56, 189, 248, 0.30)');
  areaGrad.addColorStop(1, 'rgba(56, 189, 248, 0.00)');
  ctx.beginPath();
  ctx.moveTo(pts[0].x, chartB);
  pts.forEach((pt, idx) => {
    if (idx === 0) ctx.lineTo(pt.x, pt.y);
    else {
      const prev = pts[idx - 1];
      const midX = (prev.x + pt.x) * 0.5;
      ctx.bezierCurveTo(midX, prev.y, midX, pt.y, pt.x, pt.y);
    }
  });
  ctx.lineTo(pts[pts.length - 1].x, chartB);
  ctx.closePath();
  ctx.fillStyle = areaGrad;
  ctx.fill();

  // Crisp glowing spline stroke
  ctx.beginPath();
  pts.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else {
      const prev = pts[idx - 1];
      const midX = (prev.x + pt.x) * 0.5;
      ctx.bezierCurveTo(midX, prev.y, midX, pt.y, pt.x, pt.y);
    }
  });
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Highlighted Peak Node (index 9, around x=1164, y=470 -> norm x=0.61..0.66, y=0.435)
  const peak = pts[9];
  if (peakSelected || sourceTime >= 5.1) {
    const showAmt = peakSelected ? 1 : clamp((sourceTime - 5.1) / 0.6, 0, 0.5);
    ctx.save();
    ctx.globalAlpha = showAmt;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(peak.x, chartT);
    ctx.lineTo(peak.x, chartB);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(peak.x, peak.y, 12, 0, Math.PI * 2);
    ctx.globalAlpha = showAmt * 0.25;
    ctx.fill();
    ctx.globalAlpha = showAmt;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(peak.x, peak.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Floating Tooltip Card
    const tx = peak.x - 196;
    const ty = peak.y - 14 - peakAnim * 12;
    rrect(ctx, tx, ty, 180, 74, 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px ' + FONT_UI;
    ctx.fillText('Dec 18 · Peak Day', tx + 14, ty + 23);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 22px ' + FONT_MONO;
    ctx.fillText('$19,480', tx + 14, ty + 50);
    ctx.fillStyle = '#34d399';
    ctx.font = '700 12px ' + FONT_MONO;
    ctx.fillText('+42%', tx + 126, ty + 50);
    ctx.restore();
  }

  // 6. Right Panel — Channel Breakdown (x=1412..1846, y=346..752)
  rrect(ctx, 1412, 346, 434, 404, 18);
  ctx.fillStyle = '#121622';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 18px ' + FONT_UI;
  ctx.fillText('Acquisition Channels', 1438, 384);
  const channels = [
    { name: 'X (Twitter) Launch Videos', pct: 0.42, amt: '$173.2k', color: '#38bdf8' },
    { name: 'Reddit Organic Threads', pct: 0.29, amt: '$119.6k', color: '#34d399' },
    { name: 'GitHub Open-Source Stars', pct: 0.19, amt: '$78.4k', color: '#a78bfa' },
    { name: 'Direct & Search SEO', pct: 0.10, amt: '$41.4k', color: '#f59e0b' }
  ];
  channels.forEach((ch, idx) => {
    const cy = 432 + idx * 74;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 14px ' + FONT_UI;
    ctx.fillText(ch.name, 1438, cy);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 14px ' + FONT_MONO;
    ctx.fillText(ch.amt, 1818, cy);
    ctx.textAlign = 'left';

    rrect(ctx, 1438, cy + 16, 380, 10, 999);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    rrect(ctx, 1438, cy + 16, Math.round(380 * ch.pct * (0.86 + morph90 * 0.14)), 10, 999);
    ctx.fillStyle = ch.color;
    ctx.fill();
  });

  // 7. Bottom Recent Transactions Table (x=306..1846, y=776..1048)
  rrect(ctx, 306, 776, 1540, 272, 18);
  ctx.fillStyle = '#121622';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 17px ' + FONT_UI;
  ctx.fillText('Recent Enterprise Licenses', 334, 814);

  const txRows = [
    { org: 'Linear Labs Inc.', plan: 'Pro Lifetime (10 Seats)', region: 'San Francisco, US', amount: '$190.00', status: 'Paid' },
    { org: 'Nordic Cloud AB', plan: 'Pro Lifetime', region: 'Stockholm, SE', amount: '$19.00', status: 'Paid' },
    { org: 'KiteWorks Studio', plan: 'Pro Lifetime', region: 'London, UK', amount: '$19.00', status: 'Paid' },
    { org: 'Veridian AI GmbH', plan: 'Team Bundle', region: 'Berlin, DE', amount: '$69.00', status: 'Paid' }
  ];
  txRows.forEach((r, idx) => {
    const ry = 858 + idx * 46;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(334, ry - 20, 1484, 1);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 14px ' + FONT_UI;
    ctx.fillText(r.org, 334, ry + 4);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(r.plan, 660, ry + 4);
    ctx.fillText(r.region, 1020, ry + 4);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 14px ' + FONT_MONO;
    ctx.fillText(r.amount, 1440, ry + 4);
    rrect(ctx, 1720, ry - 9, 72, 24, 999);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.15)';
    ctx.fill();
    ctx.fillStyle = '#34d399';
    ctx.font = '700 12px ' + FONT_UI;
    ctx.textAlign = 'center';
    ctx.fillText(r.status, 1756, ry + 3);
    ctx.textAlign = 'left';
  });

  // 8. Export Report Frosted Modal (Beat 3: t >= 9.6s)
  if (modalOpen) {
    ctx.save();
    ctx.fillStyle = `rgba(4, 6, 12, ${(0.62 * modalAnim).toFixed(3)})`;
    ctx.fillRect(0, 0, DEMO_WIDTH, DEMO_HEIGHT);

    const mw = 540, mh = 320;
    const mx = (DEMO_WIDTH - mw) * 0.5 + 80;
    const my = (DEMO_HEIGHT - mh) * 0.5 - 20 + (1 - modalAnim) * 26;
    ctx.globalAlpha = modalAnim;

    rrect(ctx, mx, my, mw, mh, 22);
    ctx.fillStyle = '#141926';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 23px ' + FONT_UI;
    ctx.fillText('Export Q4 Board Report', mx + 32, my + 48);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 14px ' + FONT_UI;
    ctx.fillText('90-day revenue velocity, cohort retention & verified MRR ledger', mx + 32, my + 78);

    // Format chips
    const fmts = ['PDF Deck', 'Excel (.xlsx)', 'CSV Raw'];
    fmts.forEach((f, i) => {
      const fx = mx + 32 + i * 162;
      rrect(ctx, fx, my + 112, 150, 56, 12);
      ctx.fillStyle = i === 0 ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255,255,255,0.04)';
      ctx.fill();
      ctx.strokeStyle = i === 0 ? '#38bdf8' : 'rgba(255,255,255,0.10)';
      ctx.stroke();
      ctx.fillStyle = i === 0 ? '#f8fafc' : '#94a3b8';
      ctx.font = '700 14px ' + FONT_UI;
      ctx.textAlign = 'center';
      ctx.fillText(f, fx + 75, my + 140);
    });
    ctx.textAlign = 'left';

    // Action button or Done state
    rrect(ctx, mx + 32, my + 206, mw - 64, 54, 13);
    if (exportDone) {
      ctx.fillStyle = '#10b981';
      ctx.fill();
      ctx.fillStyle = '#031c13';
      ctx.font = '800 17px ' + FONT_UI;
      ctx.textAlign = 'center';
      ctx.fillText('✓  Report Exported Locally (0.18s)', mx + mw * 0.5, my + 233);
      // subtle progress flash
      ctx.fillStyle = `rgba(255,255,255,${((1 - exportAnim) * 0.35).toFixed(2)})`;
      ctx.fill();
    } else {
      const bgBtn = ctx.createLinearGradient(mx + 32, my + 206, mx + mw - 32, my + 260);
      bgBtn.addColorStop(0, '#38bdf8');
      bgBtn.addColorStop(1, '#3b82f6');
      ctx.fillStyle = bgBtn;
      ctx.fill();
      ctx.fillStyle = '#041222';
      ctx.font = '800 17px ' + FONT_UI;
      ctx.textAlign = 'center';
      ctx.fillText('Download Verified Report Now', mx + mw * 0.5, my + 233);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 12.5px ' + FONT_UI;
    ctx.fillText('100% encrypted local export · Zero third-party analytics', mx + 32, my + 288);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws a crisp studio-lit synthetic presenter avatar for the Webcam PiP preview
 * when user hasn't turned on a real camera — demonstrates Auto-Shrink Webcam PiP instantaneously!
 */
export function drawDemoWebcamAvatar(ctx: CanvasRenderingContext2D, sourceTime: number, size: number): void {
  ctx.save();
  // Studio backdrop behind presenter
  const bg = ctx.createRadialGradient(size * 0.35, size * 0.25, size * 0.05, size * 0.5, size * 0.5, size * 0.72);
  bg.addColorStop(0, '#2a344d');
  bg.addColorStop(0.55, '#151a28');
  bg.addColorStop(1, '#0b0e17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle warm rim light accent behind shoulder
  const rim = ctx.createRadialGradient(size * 0.82, size * 0.28, 2, size * 0.82, size * 0.28, size * 0.45);
  rim.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
  rim.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);

  // Subtle animated breathing bob
  const bob = Math.sin(sourceTime * 2.2) * size * 0.012;

  // Shoulders / tailored dark sweater
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.94 + bob, size * 0.40, size * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = Math.max(1, size * 0.012);
  ctx.stroke();

  // Neck & Head
  ctx.fillStyle = '#e8c4a6';
  ctx.beginPath();
  ctx.roundRect?.(size * 0.43, size * 0.58 + bob, size * 0.14, size * 0.15, size * 0.04);
  ctx.fill();

  const skinGrad = ctx.createRadialGradient(size * 0.44, size * 0.38 + bob, size * 0.04, size * 0.5, size * 0.44 + bob, size * 0.26);
  skinGrad.addColorStop(0, '#f4d5ba');
  skinGrad.addColorStop(1, '#cfa482');
  ctx.fillStyle = skinGrad;
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.44 + bob, size * 0.19, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair cap
  ctx.fillStyle = '#18181f';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.39 + bob, size * 0.20, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(size * 0.68, size * 0.26 + bob, size * 0.5, size * 0.22 + bob);
  ctx.quadraticCurveTo(size * 0.32, size * 0.26 + bob, size * 0.30, size * 0.39 + bob);
  ctx.fill();

  // Minimal friendly eyes & glasses accent
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = Math.max(1.2, size * 0.014);
  ctx.beginPath();
  ctx.arc(size * 0.43, size * 0.44 + bob, size * 0.045, 0, Math.PI * 2);
  ctx.arc(size * 0.57, size * 0.44 + bob, size * 0.045, 0, Math.PI * 2);
  ctx.moveTo(size * 0.475, size * 0.44 + bob);
  ctx.lineTo(size * 0.525, size * 0.44 + bob);
  ctx.stroke();

  // Subtle live voice equalizer dot at bottom center
  const voiceAmp = 0.4 + 0.6 * Math.abs(Math.sin(sourceTime * 7.5));
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.88, size * (0.02 + voiceAmp * 0.014), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
