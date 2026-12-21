# CineShot Studio — Open-Source Screen Studio Alternative for Windows & Browser

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![100% Local Offline](https://img.shields.io/badge/Privacy-100%25%20Local%20WebCodecs-38bdf8.svg)](#privacy--architecture)
[![Live Free Studio](https://img.shields.io/badge/Try%20Live%20Free-jungal.live%2Fstudio-10b981.svg)](https://jungal.live/studio/?utm_source=github&utm_medium=readme_cineshot)
[![Get Pro $19 Once](https://img.shields.io/badge/Pro%20Lifetime-%2419%20Once%20%7C%20Visa%20%26%20Alipay-3b82f6.svg)](https://jungal.live/buy?sku=CINE&utm_source=github&utm_medium=readme_cineshot)

> **Turn raw Windows, OBS & browser screen recordings into silky 60fps spring-zoomed product demos in 1 click — 100% locally in your browser with hardware WebCodecs H.264 + 48kHz AAC MP4 export. Zero signup, zero cloud upload.**

<p align="center">
  <a href="https://jungal.live/studio/?utm_source=github&utm_medium=readme_cineshot">
    <img src="https://jungal.live/assets/cineshot-hero-preview.gif" alt="CineShot Studio — 60fps Damped-Spring Auto-Zoom Before & After Preview" width="820" />
  </a>
</p>

<p align="center">
  <strong>
    <a href="https://jungal.live/studio/?utm_source=github&utm_medium=readme_cineshot">🚀 Launch Free Browser Studio (EN)</a>
    &nbsp;·&nbsp;
    <a href="https://jungal.live/studio/?lang=zh&utm_source=github&utm_medium=readme_cineshot">🇨🇳 免费中文体验版</a>
    &nbsp;·&nbsp;
    <a href="https://jungal.live/buy?sku=CINE&utm_source=github&utm_medium=readme_cineshot">👑 Get Pro Lifetime — $19 Once (≈¥138 · Visa / Apple Pay / Alipay)</a>
  </strong>
</p>

---

## Why CineShot Studio?

Screen Studio is famous for turning boring screen captures into viral X / Product Hunt product demos — but it is **macOS-only and costs $229 (or $29/month)**. Windows developers, SaaS founders, and indie makers deserve the exact same damped spring-physics zoom, OBS auto-zoom, synced 48kHz voiceover audio, studio backdrops, motion blur, and crisp H.264 MP4 export without monthly fees or cloud uploads.

### Core Highlights (`v1.2.2`)
- **Instant 60fps Spring-Zoom Auto-Play & Before/After Preview**: Open the browser studio and immediately watch damped-spring zooms, click ripples, and webcam PiP in motion — or drag the live Before/After split curtain.
- **1-Click Motion Auto-Zoom for ANY Imported OBS / Windows MP4 (`v1.2`)**: Drop any raw OBS Studio or Windows Snipping Tool `.mp4`/`.webm` — local offscreen pixel-diff analysis detects real UI activity hotspots in `<1s` and places non-overlapping damped-spring zoom keyframes automatically (zero click telemetry or cloud AI needed!).
- **320-Bin Audio Waveforms + 48kHz Stereo AAC Sync (`v1.1`)**: Trim, split (`S`), cut dead pauses, speed up typing (`0.5×–4×`), inspect sliced audio waveforms on every clip, toggle mute/volume (`0–150%`), and export frame-accurate synced H.264 + 48kHz AAC MP4 (`0.002s` verified drift!).
- **1-Click `EN / 中文` Bilingual Studio UI (`v1.2.1`)**: Instant topbar switch between English and Simplified Chinese (`?lang=zh` / `?lang=en` + browser auto-detect).
- **14 Curated Studio Wallpapers & Window Chrome**: Realistic macOS Dark/Light & Windows 11 bezels, multi-layer ambient + contact shadows, subtle 3D perspective tilt, smoothed vector cursor, click ripple rings, keyboard shortcut HUD, and Auto-Shrinking Webcam PiP on zoom.
- **1-Click Social Reframing**: Switch seamlessly between `16:9` (YouTube / X), `1:1` (X / LinkedIn), `4:3` (Docs), and `9:16` (Reels / Shorts / TikTok).
- **100% Local Hardware WebCodecs H.264 MP4 & GIF89a Export**: Native browser `VideoEncoder` + `AudioEncoder` + `mp4-muxer` with inline playback preview — zero server cost, zero video upload.

---

## Quick Start

### Option 1: Try Instantly in Your Browser (Zero Signup)
- English: **[https://jungal.live/studio/](https://jungal.live/studio/?utm_source=github&utm_medium=readme_cineshot)**
- 简体中文: **[https://jungal.live/studio/?lang=zh](https://jungal.live/studio/?lang=zh&utm_source=github&utm_medium=readme_cineshot)**

### Option 2: Run the Open-Source MIT Build Locally
```bash
git clone https://github.com/ylty1516/cineshot-studio.git
cd cineshot-studio
python -m http.server 8080 --directory web
# Open http://127.0.0.1:8080 in Chrome or Edge
```

---

## Comparison: Free Web / MIT Core vs. Pro Lifetime ($19 One-Time)

| Feature | Free Web & MIT Core | **CineShot Studio Pro ($19 One-Time)** | Screen Studio ($229) |
| --- | :---: | :---: | :---: |
| Works on Windows, Linux & Browser | ✅ | ✅ | ❌ macOS only |
| 100% Local Offline (Zero Cloud Upload) | ✅ | ✅ | ✅ |
| 1-Click Motion Auto-Zoom on Raw OBS / Windows MP4 | ✅ | ✅ | ❌ |
| 320-Bin Audio Waveforms + 48kHz Stereo AAC Sync | ✅ | ✅ | ✅ |
| Live Screen + Webcam + Multi-Track Timeline + `EN/中文` | ✅ | ✅ | EN only |
| Export Resolution & Watermark | 720p w/ subtle pill badge | **1080p & 4K 60fps · Zero Watermark** | 4K · No watermark |
| 3D Perspective Tilt + Motion Blur + Auto-Shrink PiP + 14 Wallpapers | Pro Only | **Full Export Unlocked** | ✅ |
| Standalone Zero-Install Windows `.exe` | ❌ | **✅ Instant 542KB `.exe` + Offline Pro HTML** | macOS `.dmg` |
| Checkout Payment Methods | Free (MIT) | **Visa · Mastercard · Apple Pay · Alipay (支付宝)** | Card only |
| Pricing | **Free (MIT)** | **$19 One-Time Lifetime (≈¥138)** | **$229** / $29 mo |

> 🚀 **Want zero-watermark 1080p/4K 60fps H.264+AAC export + the instant 542KB zero-install Windows `.exe` attached right in your Creem receipt?**
> 👉 **[Get CineShot Studio Pro — $19 Lifetime (Visa / Apple Pay / Alipay)](https://jungal.live/buy?sku=CINE&utm_source=github&utm_medium=readme_cineshot)** · **[Compare vs Screen Studio](https://jungal.live/en/vs/screen-studio?utm_source=github&utm_medium=readme_cineshot)** · **[Launch Free Studio](https://jungal.live/studio/?utm_source=github&utm_medium=readme_cineshot)**

---

## Privacy & Architecture

- **Zero Server Upload**: Screen recordings, imported `.mp4`/`.webm` files, voiceover audio, webcam feeds, and rendered exports never leave your browser memory or local machine.
- **Zero External CDNs**: Every script, icon, and muxer is bundled 100% locally.
- **Offline Ed25519 License Activation**: Pro keys (`QZ-CINE-...` or `QZ-ALL-...`) verify cryptographically offline with zero phone-home DRM.

---

### 中文简介
**CineShot Studio** 是面向 Windows 与浏览器的开源 Screen Studio 平替（**v1.2.2 支持开屏 60fps 自动预览、EN / 中文 一键双语切换**）：100% 本地离线零上传，支持任意 OBS / Windows 原始 MP4 一键智能变焦、阻尼弹簧平滑缩放、定向动态模糊、3D 透视倾斜、多轨道剪辑/变速、320-bin 音频波形与 48kHz AAC 音画同步导出、人像画中画自动缩小及高清 GIF 导出。

- 🎬 免费中文在线体验：[https://jungal.live/studio/?lang=zh](https://jungal.live/studio/?lang=zh&utm_source=github&utm_medium=readme_cineshot)
- 📖 详细对比与教程：[Windows 版 Screen Studio 平替对比](https://jungal.live/screen-studio-windows?utm_source=github&utm_medium=readme_cineshot) · [OBS 原始录屏一键自动变焦保姆教程](https://jungal.live/guides/windows-obs-zidong-bianjiao?utm_source=github&utm_medium=readme_cineshot)
- 👑 专业版永久买断 **$19（约 ¥138 · Creem 官方支持国内支付宝直接扫码 / 银行卡 · 付款后邮件收据 1 秒直下 542KB 免安装 Windows `.exe`）**：[立即获取专业版](https://jungal.live/buy?sku=CINE&lang=zh&utm_source=github&utm_medium=readme_cineshot)

## License

MIT License © 2026 QingZhou Studio (`https://jungal.live`). MIT permits commercial use of the open-source core; the standalone 542KB Windows Pro `.exe` build and lifetime commercial package are available separately at [jungal.live](https://jungal.live/buy?sku=CINE&utm_source=github&utm_medium=readme_cineshot).
