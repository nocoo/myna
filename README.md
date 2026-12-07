<div align="center">

# 🦜 Myna

**Real-time simultaneous speech translation workbench for YouTube videos, powered by Gemini 4 Live.**

[![License: MIT](https://img.shields.io/badge/License-MIT-17150f.svg)](LICENSE)

</div>

Myna streams any YouTube video directly in the browser while delivering low-latency simultaneous voice translation and a synchronized bilingual transcript via Google's `gemini-4-live-translate` and `gemini-4-live` models.

## Features

- **Delegate Desk Interface** — Broadsheet-inspired light workspace with an edge-to-edge video stage, waveform scrubber, bilingual transcript column, and a bottom delegate desk for session, channel, and mix controls.
- **Numbered Language Channels** — Switch between 8 target languages (`en`, `zh-CN`, `ja`, `ko`, `es`, `fr`, `de`, `ru`) with hot-swapped live sessions and arrow-key navigation.
- **Voice Profiles & Native Accent** — Supports both voice-preserving translation (`Live Translate · 保音色`) and prebuilt native-accent voice (`Live Translate · 标准音`), plus general `Gemini 4 Live`.
- **Adaptive Dual-Track Audio Engine** — Pre-fader `AudioWorklet` capture (16 kHz mono PCM16), adaptive jitter buffer with Catmull-Rom resampling and silence compression to eliminate playback stutter, and automatic original-track ducking.
- **Built-in Telemetry & History** — Expandable dual-track oscilloscope with jitter buffer metrics, curated presets, theater mode (`T`), keyboard shortcuts (`?`), and 50-item local playback history.

## Requirements

- Node.js 20+
- [`uv`](https://docs.astral.sh/uv/) (used to invoke `yt-dlp` on demand via `uvx` for YouTube progressive stream proxying)
- A Google Gemini API key (`GEMINI_API_KEY` or `GOOGLE_API_KEY`)

## Quick Start

```bash
npm install
export GEMINI_API_KEY="your-api-key"
npm run dev
```

Open `http://localhost:5200` in your browser.

## Verification

```bash
npm run build
npm run check:proxy
npm run check:browser
```

## Architecture

- `vite.config.js` & `src/server/youtube-stream.js` — Local Vite middleware serving YouTube metadata/streams (with disk caching and HTTP `206` Range support) and relaying `/gemini/live` WebSocket frames to the Gemini Live API without exposing your API key to the browser.
- `src/models/audio-engine.js` — Pre-fader 16 kHz PCM16 capture worklet, adaptive jitter-buffer playback worklet, and auto-ducking dual-track mixer.
- `src/models/gemini-live-client.js` — Synchronous binary WebSocket client, engine profiles, and per-language native accent instructions.
- `src/viewmodel/translator-vm.js` — Session lifecycle, transcript segmentation, scrubbing, and history state.
- `src/view/ui.js` & `src/style.css` — Broadsheet Delegate Desk UI, waveform scrubber, oscilloscope, and keyboard shortcuts.

## License

[MIT](LICENSE) © 2026 nocoo
