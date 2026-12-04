# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Live product demonstrators, engineering presenters, and multilingual viewers showcasing or watching long-form foreign-language YouTube videos (hearings, interviews, technical talks) with real-time voice-cloned simultaneous speech translation.

## Product Purpose

Stream any YouTube video directly in the browser while delivering low-latency simultaneous voice translation and synchronized bilingual transcript archiving via Gemini 4 Live models (`gemini-4-live-translate` with voice-preserving or prebuilt native voice, and `gemini-4-live`). Every session asks for the target language's standard native accent (e.g. 普通话 for zh-CN). Success means immediate first-glance visual authority during live demos, effortless one-click preset switching, unmistakable live voice activity feedback, and high-density single-screen control without scrolling away from the video stage.

## Positioning

A browser-native dual-track acoustic workbench: captures pre-fader 16 kHz mono PCM16 frames from a live `<video>` stream via `AudioWorklet`, relays bidirectional WebSocket audio to Gemini 4 Live, filters idle padding frames, and auto-ducks the original soundtrack only when translated speech is actively voicing.

## Operating Context

- Full-viewport desktop workbench (`1920x1080` and `1440x900` showcase/demo viewports) with responsive mobile stack (`<= 1120px` and `<= 640px`).
- Runs on Vite dev server (`http://localhost:5200`) with local YouTube progressive MP4 proxy (`/api/youtube/*`) and `/gemini/live` WebSocket relay.
- Frequent switching between curated presets, pasted YouTube URLs/IDs, recent local playback history (up to 50 items), target languages, models, and audio mixing strategies.

## Capabilities and Constraints

- Maintain lightweight Vite 7 + vanilla ES modules + native CSS architecture (no React/Vue frameworks).
- Preserve all core audio/network/viewmodel modules (`src/models/*`, `src/server/*`, `src/viewmodel/translator-vm.js`, `vite.config.js`).
- Preserve 100% compatibility with automated E2E verification (`scripts/browser-check.mjs`), including all `data-*` selectors and exact Chinese status/action labels (`就绪`, `开始同传播放`, `暂停同传`, `继续同传`, `重新播放`, `连接同传中…`).
- Support interactive enhancements: Theater/Focus layout toggle (`T`), numbered target-language channel keys (arrow-key navigable), live dual-track oscilloscope & expandable telemetry drawer, precision waveform scrubber with drag-seek tooltip, and keyboard shortcuts reference (`?`).

## Brand Commitments

- Brand name: **Gemini 4 Live** (`实时语音同传`).
- Light broadsheet tone (user decision 2026-12-04): newsprint paper, ink rules, one press-red spot colour, rich editorial type mix; video sits on a neutral black plate so frames carry no colour cast.

## Evidence on Hand

- Live YouTube presets (`oFK5wiVn1oI`, `-gD7V4V5M4c`, `8DWVJOgK5G0`, `KRk_QW2vnlo`, `Ea6ajW5hcCY`) served through `/api/youtube/presets` and `/api/youtube/info`.
- Automated Chrome CDP E2E test suite in `scripts/browser-check.mjs` verifying real playback, live Gemini translation, play/pause sync, waveform drag-scrubbing, preset switching, and 50-item history persistence.

## Product Principles

- Stage and bilingual stream command the primary viewport; secondary rails stay ultra-compact and always reachable.
- Acoustic state (original track, translated speech, auto-ducking, latency) is communicated visually with zero ambiguity.
- Controls behave like precision studio hardware: predictable, keyboard-accessible, and responsive within 150ms.
