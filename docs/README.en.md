<p align="center"><img src="../logo.png" width="128" alt="Myna logo" /></p>
<h1 align="center">Myna</h1>
<p align="center">Real-time simultaneous speech translation workbench for YouTube videos, powered by Gemini 4 Live.</p>
<p align="center"><a href="../README.md">简体中文</a></p>

## What it does

Myna streams any YouTube video directly in the browser while delivering low-latency simultaneous voice translation and a synchronized bilingual transcript via Google's `gemini-4-live-translate` and `gemini-4-live` models. Built with lightweight Vite 7 and vanilla ES modules, it relays audio frames through a local proxy so your API key never reaches the browser.

## Features

- **Delegate Desk Interface** — Broadsheet-inspired light workspace with an edge-to-edge video stage, waveform scrubber, bilingual transcript column, and a bottom delegate desk for session, channel, and mix controls.
- **Numbered Language Channels** — Switch between 8 target languages (`en`, `zh-CN`, `ja`, `ko`, `es`, `fr`, `de`, `ru`) with hot-swapped live sessions and arrow-key navigation.
- **Voice Profiles & Native Accent** — Supports both voice-preserving translation (`Live Translate · 保音色`) and prebuilt native-accent voice (`Live Translate · 标准音`), plus general `Gemini 4 Live`.
- **Adaptive Dual-Track Audio Engine** — Pre-fader `AudioWorklet` capture (16 kHz mono PCM16), adaptive jitter buffer with Catmull-Rom resampling and silence compression to eliminate playback stutter, and automatic original-track ducking.
- **Built-in Telemetry & History** — Expandable dual-track oscilloscope with jitter buffer metrics, curated presets, theater mode (`T`), keyboard shortcuts (`?`), and 50-item local playback history.

## Usage

1. Install dependencies and configure your Gemini API key:

   ```bash
   bun install
   export GEMINI_API_KEY="your-api-key"
   ```

2. Start the local workbench and open `http://localhost:5200` in your browser:

   ```bash
   bun run dev
   ```

3. Pick a curated preset or paste any YouTube URL / 11-character video ID, then click Play to start live simultaneous translation.

## Development

- **Requirements**: Bun 1.5+ (package management and static checks), Node.js 20+ (Vite / `ws` runtime and live check scripts), [`uv`](https://docs.astral.sh/uv/) (used to invoke `yt-dlp` on demand via `uvx` for YouTube progressive stream proxying), and `ffmpeg`.
- **API Key Resolution**: The local proxy reads `GEMINI_API_KEY` or `GOOGLE_API_KEY`, falling back to `google.key` in `~/.config/magpie/providers.json`.
- **Commands**:

  ```bash
  bun run dev      # Start Vite dev server and local proxy (http://localhost:5200)
  bun run build    # Build production bundle into dist/
  bun run preview  # Preview production build
  bun run check    # Run bun fmt, bun lint, and bun check static checks
  ```

## Tests

Both verification scripts require an active `bun run dev` server on `http://localhost:5200` and a valid Gemini API key:

```bash
bun run check:proxy    # Verify /api/youtube/* proxy, ffmpeg decode, and /gemini/live translation
bun run check:browser  # Run Chrome CDP (9344) E2E checks for playback, translation, scrubbing, and 50-item history
```

## Stack

- **Frontend & Build**: Vite 7, vanilla ES modules (MVVM layout: `src/models/`, `src/viewmodel/`, `src/view/`), and native CSS.
- **Audio Pipeline**: Web Audio API `AudioWorklet` (16 kHz PCM16 capture, adaptive jitter-buffer playback, and dual-track auto-ducking).
- **Local Proxy**: Vite middleware, `ws` (`/gemini/live` bidirectional WebSocket relay), and `uvx yt-dlp` (with `/tmp` disk cache and HTTP `206` Range support).
- **AI Models**: Google Gemini 4 Live API (`gemini-4-live-translate`, `gemini-4-live`).

## Documentation

- [Product Spec (PRODUCT.md)](../PRODUCT.md)
- [Design Spec (DESIGN.md)](../DESIGN.md)
- [Agent Handbook (AGENTS.md)](../AGENTS.md)
- [Retrospective (Retrospective.md)](../Retrospective.md)

## License

[MIT](../LICENSE) © 2026 nocoo
