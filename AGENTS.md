# Myna

Real-time simultaneous speech translation workbench for YouTube videos on Vite 7, vanilla ES modules, and a local Gemini 4 Live WebSocket relay.
Docs: [README](README.md) · [Product](PRODUCT.md) · [Design](DESIGN.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- Toolchain: Bun `1.5.0` (`bunfig.toml`, `bun.lock`); install via `bun install --frozen-lockfile --ignore-scripts`. Do not inject `Bun.*` globals into Node/Vite relay or browser modules.
- Dev server: `bun run dev` binds `http://localhost:5200` (`strictPort: true`); requires `uv` (`uvx yt-dlp`) and `ffmpeg` in `PATH` for YouTube streams.
- API key: `vite.config.js` reads `GEMINI_API_KEY` or `GOOGLE_API_KEY`, falling back to `~/.config/magpie/providers.json` (`google.key`).
- Static checks & build: `bun run check` (`bun fmt --check --no-script && bun lint --no-script --max-warnings=0 && bun check --no-script`) and `bun run build`.
- Live checks: `bun run check:proxy` and `bun run check:browser` run on Node and require an active `:5200` server, valid Gemini API key, and local Chrome CDP (`9344`).
- `bun.lock` invariant: keep zero registry mirror URLs (`rg -c '", "https://' bun.lock` must be `0`).

## Invariants

- Keep Vite 7 + vanilla ES modules + native CSS (no React/Vue) and preserve `src/models/*`, `src/server/*`, and `src/viewmodel/translator-vm.js` boundaries.
- Preserve all `data-*` selectors and exact Chinese labels (`就绪`, `开始同传播放`, `暂停同传`, `继续同传`, `重新播放`) used by `scripts/browser-check.mjs`.
- Never expose Gemini API keys to the browser; `/gemini/live` WebSocket relay in `vite.config.js` owns upstream authentication.
- `check:browser` clears and overwrites `localStorage` key `gemini-live-yt-history-v1` (50-item cap) inside `/tmp/chrome-gemini-live-translate`.

## Quality & CI

Follows `nocoo/base-ci v2026.29` ([quality-slots.yml](.github/workflows/quality-slots.yml)) with `S1: Types` (`bun-check`), `S2: Lint` (`bun-lint-fmt`), `S3: Workflow`, `G1: Secrets`, `G2: Dependencies`, `B1: Build`, and `Z1: Gate`. Local `.githooks/pre-commit` (`core.hooksPath=.githooks`) mirrors `fmt`, `lint`, `check`, and `gitleaks`. No `L1` unit suite exists yet; `L2/L3/L4/P1` are omitted because `check:proxy` and `check:browser` require live Gemini API credentials, `uvx yt-dlp`, `ffmpeg`, and Chrome CDP.
