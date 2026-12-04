# Gemini 4 Live Speech Translation Demo

Play built-in Chinese/English speech recordings or any local audio file in the browser while hearing real-time simultaneous voice translation in your chosen target language via Google's `gemini-4-live-translate` and `gemini-4-live` models.

## Protocol & Audio Pipeline

- **Server Proxy (`vite.config.js`)**: Relays `/gemini/live` WebSocket frames to `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent` without exposing the API key to the browser. Reads `GEMINI_API_KEY` / `GOOGLE_API_KEY` from environment or falls back to `~/.config/magpie/providers.json`.
- **Setup Schema (`v1beta`)**:
  - `gemini-4-live-translate`: places `translationConfig: { targetLanguageCode, echoTargetLanguage: false }` inside `setup.generationConfig`.
  - `gemini-4-live`: uses `thinkingConfig: { thinkingLevel: 'MINIMAL' }` plus an interpreter `systemInstruction`.
- **Dual-Track Audio Mixer (`src/models/audio-engine.js`)**:
  - Resamples source audio to 16 kHz mono PCM16 and streams 100 ms frames paced by the playback clock.
  - Filters out filler silent chunks returned while the model buffers context so playback latency never drifts, and triggers smooth auto-ducking on the original track only when active translated speech (`peak > 0.008`) is playing.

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
