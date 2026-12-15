# Myna

Real-time simultaneous speech translation workbench for YouTube videos on Vite 7, vanilla ES modules, and a local Gemini 4 Live WebSocket relay.
Docs: [README](README.md) · [Product](PRODUCT.md) · [Design](DESIGN.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- Dev server: `npm run dev` binds `http://localhost:5200` (`strictPort: true`); requires `uv` (`uvx yt-dlp`) and `ffmpeg` in `PATH` for YouTube streams.
- API key: `vite.config.js` reads `GEMINI_API_KEY` or `GOOGLE_API_KEY`, falling back to `~/.config/magpie/providers.json` (`google.key`).
- Live checks: `npm run check:proxy` and `npm run check:browser` require an active `:5200` server, valid Gemini API key, and local Chrome CDP (`9344`).

## Invariants

- Keep Vite 7 + vanilla ES modules + native CSS (no React/Vue) and preserve `src/models/*`, `src/server/*`, and `src/viewmodel/translator-vm.js` boundaries.
- Preserve all `data-*` selectors and exact Chinese labels (`就绪`, `开始同传播放`, `暂停同传`, `继续同传`, `重新播放`) used by `scripts/browser-check.mjs`.
- Never expose Gemini API keys to the browser; `/gemini/live` WebSocket relay in `vite.config.js` owns upstream authentication.
- `check:browser` clears and overwrites `localStorage` key `gemini-live-yt-history-v1` (50-item cap) inside `/tmp/chrome-gemini-live-translate`.

## Quality Exceptions

No `.github/workflows/quality-slots.yml` or local Git hooks configured (`system1-quality` migration pending); `build`, `check:proxy`, and `check:browser` run manually.
