# CineShot Studio — Open-Source Screen Studio Alternative for Windows & Browser

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![100% Local Offline](https://img.shields.io/badge/Privacy-100%25%20Local%20WebCodecs-38bdf8.svg)](#privacy--architecture)
[![Live Free Studio](https://img.shields.io/badge/Live%20Demo-jungal.live%2Fstudio-10b981.svg)](https://jungal.live/studio/)

> **Turn raw Windows & browser screen recordings into silky, spring-zoomed studio product demos in 1 click — 100% locally in your browser with hardware WebCodecs H.264 MP4 export. Zero signup, zero cloud upload.**

![CineShot Studio Preview](assets/cineshot-hero-preview.gif)

---

## Why CineShot Studio?

Screen Studio is famous for turning boring screen recordings into viral X / Product Hunt demos — but it is **macOS-only and costs $229 (or $29/month)**. Windows developers, SaaS founders, and indie makers deserve the exact same damped spring-physics zoom, studio backdrops, motion blur, and crisp H.264 MP4 export without monthly fees or cloud uploads.

### Core Highlights
- **1-Click EN / 中文 Bilingual Studio UI (v1.2.1)**: Seamless instant switch between English and Simplified Chinese (`?lang=zh` / `?lang=en` + browser auto-detect).
- **1-Click Motion Auto-Zoom for ANY Imported MP4/WebM (v1.2)**: Drop any raw OBS or Windows Snipping Tool recording — local offscreen pixel-diff motion analysis detects real UI activity centroids in <2s and places non-overlapping damped-spring zoom keyframes automatically (zero click telemetry or cloud AI needed!).
- **Real Damped Harmonic Spring Camera**: Silky `1.0x–3.5x` smooth pan & zoom (`Snappy`, `Silky`, `Cinematic` presets) with velocity-based directional motion blur.
- **1-Click Before / After Split-Screen**: Compare your raw recording against the CineShot studio output live on the stage.
- **Multi-Track Non-Linear Timeline + Audio Waveforms (v1.1)**: Trim, split (`S`), cut dead pauses, speed up typing (`0.5×–4×`), view sliced audio waveform bars on every clip, adjust mute/volume (`0–150%`), drag & resize zoom keyframes (`Z`), and add floating Apple-style captions.
- **12+ Curated Studio Wallpapers & Window Chrome**: Realistic macOS Dark/Light & Windows 11 frames, ambient + contact drop shadows, subtle 3D perspective tilt, smoothed vector cursor, click ripple rings, and Auto-Shrinking Webcam PiP on zoom.
- **1-Click Social Reframing**: Switch seamlessly between `16:9` (YouTube / X), `1:1` (X / LinkedIn), `4:3` (Docs), and `9:16` (Reels / Shorts / TikTok).
- **100% Local Hardware H.264 + Synced AAC MP4 & GIF Export**: Powered by native browser **WebCodecs (`VideoEncoder` + `AudioEncoder` 48kHz AAC)** + `mp4-muxer` with inline export preview — zero server cost, zero video upload.

---

## Quick Start

### Option 1: Try Instantly in Your Browser (No Signup)
Open **[https://jungal.live/studio/](https://jungal.live/studio/)** and click **Demo Clip** to experience live spring-physics zoom on a 1080p SaaS dashboard in 1 click.

### Option 2: Run the Open-Source Web Build Locally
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
| Live Screen + Webcam + Click-Track Recording | ✅ | ✅ | ✅ |
| Damped Spring-Physics Zoom + Multi-Track Timeline | ✅ | ✅ | ✅ |
| 16:9 / 1:1 / 4:3 / 9:16 Social Reframing | ✅ | ✅ | ✅ |
| Export Resolution & Watermark | 720p w/ subtle pill badge | **1080p & 4K 60fps · Zero Watermark** | 4K · No watermark |
| Hardware WebCodecs H.264 MP4 + Crisp GIF | 720p | **Full 1080p/4K MP4 + GIF** | MP4 + GIF |
| 3D Perspective Tilt + Motion Blur + Auto-Shrink PiP | Pro Only | **Full Export Unlocked** | ✅ |
| Standalone Zero-Install Windows `.exe` | ❌ | **✅ Included (<1 MB native launcher)** | macOS `.dmg` |
| Pricing | Free (MIT) | **$19 One-Time Lifetime** | **$229** / $29 mo |

> 🚀 **Want zero-watermark 1080p/4K 60fps export + standalone offline Windows `.exe` for a single $19 one-time payment?**
> 👉 **[Get CineShot Studio Pro — $19 Lifetime License](https://jungal.live/buy?sku=CINE)** · **[Launch Free Studio](https://jungal.live/studio/)**

---

## Privacy & Architecture

- **Zero Server Upload**: Screen recordings, imported `.mp4`/`.webm` files, webcam feeds, and rendered exports never leave your browser memory or local machine.
- **Zero External CDNs**: All scripts and muxers are bundled locally.
- **Offline Ed25519 License Activation**: Pro keys (`QZ-CINE-...`) verify cryptographically offline with zero phone-home DRM.

---

### 中文简介
**CineShot Studio** 是面向 Windows 与浏览器的开源 Screen Studio 替代方案（**v1.2.1 原生支持 EN / 中文 一键双语切换**）：100% 本地离线运行，支持 OBS/Windows 原始 MP4 一键自动变焦、阻尼弹簧平滑缩放、动态模糊、3D 透视倾斜、多轨道剪辑/变速、320-bin 音频波形与 48kHz AAC 音画同步导出、摄像头画中画自动缩小及高清 GIF 导出。免费中文体验：[https://jungal.live/studio/?lang=zh](https://jungal.live/studio/?lang=zh) · 一次性买断 $19（支持支付宝 / 银行卡）：[立即获取](https://jungal.live/buy?sku=CINE)。

## License

MIT License © 2026 QingZhou Studio (`https://jungal.live`). MIT permits commercial use of the open-source core; the standalone Windows Pro `.exe` build and lifetime commercial package are available separately at [jungal.live](https://jungal.live/buy?sku=CINE).
