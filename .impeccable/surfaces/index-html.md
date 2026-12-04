---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["src/style.css","src/view/ui.js"]
---

# Surface brief · Workbench (index.html)

Scope: the single-screen live interpretation workbench. Mode: Operate.
Audience: live demonstrators and multilingual viewers. Task: load a YouTube video, pick a target language channel, start simultaneous interpretation, monitor voice activity, mix the two tracks, read the bilingual record.
Constraints: vanilla Vite + ES modules; preserve all `data-*` hooks and Chinese state labels consumed by `scripts/browser-check.mjs`; models/viewmodel untouched.

## Direction contract

THESIS: The workbench is a delegate unit at an interpretation-equipped assembly: the target language is a numbered channel you tune (00 floor, 01–08 languages), not a dropdown. Refuses the category default of a player plus a settings sidebar.

OWN-WORLD: Broadsheet (user re-direction 2026-12-04: light newspaper palette, rich type mix). Newsprint paper #f3efe6, sheet #faf8f3, ink #17150f with double masthead/desk rules and hairline column rules; press red #c8321f is the single spot colour, lit only for live translated voice and the CH tag; ochre for ducking. Video on a neutral black plate. Bodoni Moda wordmark and channel numerals, Source Serif 4 text, Songti SC CJK heads, Libre Franklin UI, JetBrains Mono for measurements. Components: numbered channel keys inverted to ink when on air, paired channel strips with segmented meters, ink segmented controls.

STORY: The visitor sees what is playing, which channel is on air, and what was said in both languages; one key starts interpretation; they retune channel, mix and speed without leaving the screen.

FIRST VIEWPORT: Top bar (brand, YouTube omni-input, recent, theater, shortcuts, tally). Left: agenda line, edge-to-edge stage with HUD caption tagged CH nn, waveform transport. Right 440px: interpretation record (ON AIR lamp, metrics) above the program list (presets/recent tabs). Bottom full-width delegate desk: SESSION (primary 开始同传播放 key, restart, model) | CHANNEL (00 FLOOR + 01–08 keys) | MIX (strategy segmented, floor/interp strips). Primary action: desk SESSION key and stage play aperture.

FORM: B · Delegate Desk, chosen by the user from three layout sketches within the user-picked Delegate Channel world (position 1 of my grounded list, taken as the user's choice after a re-roll). seed:cdf0d11a294d67cc

Signature interaction: the active channel key's LED and lower edge glow with live translated voice energy (`--voice-energy`); the HUD caption and record header carry the same CH number.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
