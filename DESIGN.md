# Design System — Anodized Optical Monolith

## Visual Thesis

An edge-to-edge calibrated dark studio workbench engineered for live simultaneous speech translation demos. Neutral carbon-obsidian surfaces eliminate chromatic cast around the video frame while crisp hairline dividers, machined optical controls, and live acoustic signal feedback direct attention strictly to video, HUD subtitles, and the bilingual transcript stream.

## Color Tokens

### Surface Ladder
- `--bg-void: #040507` — Optical video chamber and oscilloscope ground
- `--bg-base: #090a0d` — Primary chassis and inset control wells
- `--bg-panel: #0e1015` — Command bar, transport bar, and right workbench rail
- `--bg-elevated: #151820` — Active rail cards, live turn card, and machined controls
- `--bg-hover: #1d212c` — Interactive hover elevation

### Hairline Borders & Optical Highlight
- `--border-subtle: rgba(255, 255, 255, 0.08)` — Primary structural dividers
- `--border-default: rgba(255, 255, 255, 0.14)` — Control edges and elevated containers
- `--border-strong: rgba(255, 255, 255, 0.24)` — Floating tooltips and active rims

### Ink Hierarchy
- `--ink-1: #f5f7fa` — Primary headings, translated subtitles/segments, active values
- `--ink-2: #b4bcc8` — Source transcript text, secondary control labels
- `--ink-3: #838e9e` — Timestamps, dB readouts, inactive labels

### Semantic Signals
- `--signal-azure: #4da6ff` — Active selection, focus outlines, source audio track, played waveform
- `--signal-live: #2be3a0` — Live translated voice output, active broadcast tally LED, speaking turn & oscilloscope trace
- `--signal-vermilion: #ff5a36` — YouTube source emblem
- `--signal-amber: #f5b041` — Connecting/paused status, active auto-ducking indicator
- `--signal-danger: #f25c69` — Connection error and destructive actions

## Typography

- **UI & Transcripts (`--font-sans`)**: `'Barlow'`, system sans fallback (`PingFang SC`, `Hiragino Sans GB`).
- **Timecodes, Metrics & Shortcuts (`--font-mono`)**: `'JetBrains Mono'`, monospace fallback with `font-variant-numeric: tabular-nums`.
- Self-hosted `.woff2` subsets under `public/fonts/`.

## Spatial Architecture

- **Top Command Bar (`46px`)**: Brand mark + `LIVE TRANSLATE` badge | YouTube URL/ID omni-input with `/` hint + Recent History popover trigger | Theater toggle (`T`), Shortcuts trigger (`?`), and live Tally LED.
- **Split Monolith Workspace**: Full-height (`100dvh`) edge-to-edge split grid (`minmax(0, 1fr)` stage + `clamp(400px, 31vw, 468px)` right workbench) with zero outer padding. Collapses smoothly to full-width theater mode when `.studio.theater-mode` is active.
- **Stage Column**:
  - `video-viewport`: True-color poster overlay with optical aperture play button (`[data-action="hero-play"]`) + frosted glass dual-line HUD subtitles (`[data-video-hud]`).
  - `transport` (`50px`): Play/pause, `±10s` step controls, high-DPI mirrored waveform scrubber (`<canvas data-wave>`) with drag-seek tooltip, playback rate selector, and source channel link.
  - `preset-section`: Compact horizontal `74x42px` thumbnail filmstrip (`5` columns on desktop) with tab switching between `精选录像` and `最近播放`.
- **Interpreter Workbench Column**:
  - `console-card`: High-contrast primary transport toggle, restart, target language & model routing selectors, segmented mix mode bar (`同传闪避` / `仅听译音` / `双轨原声`), and dual fill-tracked precision faders with real-time dB meters.
  - `stream-card`: Live bilingual timeline (`segments` + `live-turn`), standby signal-pipeline plate, expandable `telemetry-drawer` (`<canvas data-scope-canvas>` dual-track real-time oscilloscope), and `stream-footer` metrics bar.
  - Signal-reactive hairline seam (`--voice-energy`) along the workbench divider subtly illuminates in emerald proportional to live translated voice dB.

## Responsive Breakpoints

- `<= 1120px`: Switches `.studio` to vertical scrolling stack, stacks `.console-col` below the media rail, sets `.video-viewport` to `16:9`, shows `2` preset cards per row, and hides desktop-only theater/step/rate shortcuts.
- `<= 640px`: Single-column preset cards, stacked routing/fader controls, and tighter poster/HUD padding for 390px mobile viewports.
