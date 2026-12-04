# Gemini 4 Live YouTube Real-Time Speech Translation

Watch and play any YouTube video directly in the browser while hearing real-time simultaneous voice translation in your chosen target language via Google's `gemini-4-live-translate` and `gemini-4-live` models.

## How It Works

- **YouTube Stream Proxy (`src/server/youtube-stream.js` & `vite.config.js`)**:
  - Resolves video metadata via YouTube oEmbed and streams progressive MP4 video+audio via `uvx --with yt-dlp-ejs yt-dlp --js-runtimes node` with disk caching and HTTP `206` Range support.
  - Relays `/gemini/live` WebSocket frames to `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent` without exposing the API key to the browser. Reads `GEMINI_API_KEY` / `GOOGLE_API_KEY` or falls back to `~/.config/magpie/providers.json`.
- **Live Video Capture & Dual-Track Audio (`src/models/audio-engine.js`)**:
  - Uses `MediaElementAudioSourceNode` + an inline `AudioWorklet` to downsample the playing YouTube `<video>` audio pre-fader into 16 kHz mono PCM16 frames (100 ms each) even when original speaker output is muted or ducked.
  - Filters out filler silent chunks returned while the model buffers context so playback latency never drifts, and smoothly auto-ducks the original video audio only while active translated speech (`peak > 0.008`) is speaking.

## Run

```bash
npm install
npm run dev   # http://localhost:5200
```

## Verification

```bash
npm run build
npm run check:proxy
npm run check:browser
```
