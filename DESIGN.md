# Design System — Broadsheet Delegate Desk

## Visual Thesis

A live simultaneous-interpretation workbench set like a broadsheet front page. Newsprint paper, ink-black rules and one press-red spot colour frame a black photo plate that carries the video without colour cast. The target language is a numbered channel on a delegate desk (00 floor, 01–08 languages), and the interpretation record reads as a bilingual newspaper column: italic serif original above Songti / serif translation.

## Color Tokens

### Paper & Plate
- `--paper: #f3efe6` — Page ground, masthead, stage column, record column
- `--paper-2: #ebe6da` — Sunk desk and telemetry drawer, hover fill
- `--paper-3: #e2dccd` — Thumbnail placeholder
- `--sheet: #faf8f3` — Raised inputs, keys, popovers, HUD translation band
- `--plate: #0f0e0c` — Video plate (neutral black, no tint)

### Ink & Rules
- `--ink: #17150f` — Text, heavy rules, active controls (inverted keys, segmented, rates)
- `--ink-2: #48443a` — Secondary text, source meter
- `--ink-3: #6b6556` — Meta, timecodes, inactive labels (≥4.5:1 on paper)
- `--rule: rgba(23,21,15,.13)` / `--rule-2: rgba(23,21,15,.26)` — Hairlines and control edges

### Spot & State
- `--red: #c8321f` — The only spot colour: live translated voice (ON AIR badge, active channel energy bar & LED, live turn, translated fader/meter, playhead while voicing), HUD channel tag, focus ring
- `--ochre: #93600f` — Auto-ducking badge
- Tally dot kinds: idle `#a9a291`, busy `#e0a33a`, ok `#6fcf8f`, live `#ff5a42` (pulse), error `#ff6b55`

## Typography

- **Display — Bodoni Moda** (self-hosted variable): masthead wordmark (`Gemini 4 Live`, italic red numeral) and channel numerals (`00–08`, italic when on air).
- **Text serif — Source Serif 4** (variable, roman + italic) with Songti SC / Noto Serif SC fallback: agenda headline, transcript, program titles, dateline, italic group notes, source-language lines (italic).
- **CJK display — Songti SC** (`--f-cjk`): section heads (同传记录, 会话, 频道, 混音), poster title, HUD translation band.
- **UI sans — Libre Franklin** with PingFang SC fallback: buttons, tabs, badges, labels.
- **Data — JetBrains Mono**: timecodes, dB, percentages, rates, counters, URL input only.

## Layout (Delegate Desk)

- `.studio`: `100dvh` grid, areas `mast mast / stage column / desk desk`, columns `minmax(0,1fr) clamp(380px, 28vw, 480px)`.
- **Masthead (62px)**: wordmark + 实时语音同传 | YouTube omni-input | 最近播放 | dateline (≥1500px) | 剧场, shortcuts, tally pill. Closed by a 2px + 1px double rule.
- **Stage column**: agenda line (正在播放 + serif headline `data-video-title` + channel link) → black plate (poster with Bodoni-ringed play disc, HUD with red `CH nn` tag, italic source line, paper translation band) → transport (ink play disc, ±10s, ink waveform scrubber, rate segmented).
- **Right column**: 同传记录 (route chip, ON AIR badge; segments as time | italic source / serif translation; live turn with red caret; telemetry drawer with scope + 7 stats; foot with 首音 / 译音 / 段) over 精选录像 / 最近播放 list (grayscale thumbnails that colour on hover/active).
- **Desk** (sunk paper-2, double rule on top, hairline column rules): 会话 (session key, restart, model) | 频道 (dashed 00 floor key + 01–08 radio keys) | 混音 (strategy segmented, 原声 / 译音 strips with segmented meters).
- Signature: the on-air channel key grows a red bar along its base scaled by `--voice-energy`, and its LED halo breathes with the same value.

## Components

- Radii 2–4px; elevation only on popovers (ink 1px border + soft offset shadow).
- Inverted ink fill marks selection everywhere (channel key, segmented, rates, tabs underline).
- Meters are masked into 3px segments; fills transition at 80ms linear.

## Responsive

- `≤1500px`: dateline hidden, narrower desk sides, restart becomes icon-only.
- `≤1280px`: channel keys in 2×4 compact rows, brand subtitle hidden.
- `≤1120px`: page scrolls; stack mast → stage (16:9 plate) → desk (channel full row, session | mix) → record → programs.
- `≤760px` / `≤640px`: desk single column, channel keys show code, theater/shortcut buttons and steps/rates hidden.
