# UltimateUI Web Editor

A browser-based WYSIWYG editor for [UltimateUI](https://xqedii.dev/resources/105345/ultimate-ui)
Minecraft plugin interfaces. It reads and writes the exact same `contents/` `.yml` files as the
plugin's in-game editor, with a **lossless round-trip**: files load, render, edit, and re-save
byte-for-byte compatible with what the plugin itself would produce.

![Next.js 16](https://img.shields.io/badge/Next.js-16-black) ![tests](https://img.shields.io/badge/tests-300%2B%20passing-brightgreen)

## Running

```bash
cd web-editor
npm install
npm run dev          # http://localhost:3000
npm test             # vitest suite (300+ tests)
npm run build        # static production build
```

Click **Load sample UI** to explore the bundled example package (the Profile GUI + HUD stat
pages from the plugin's official examples), or drag & drop your own `.yml` pages, `.png`
images, or a full UI package `.zip` anywhere in the window.

## Features

- **Lossless YAML round-trip** — SnakeYAML 1.1-exact parsing/emission (the plugin's own
  serializer). Unknown keys, key order, quoting style, `94.0` float style, private-use glyph
  characters, expressions (`(660/100)*36`, `548.0-65`) and `editor_meta` all survive untouched.
  Fixture-verified byte-identical output for every plugin-saved example file.
- **WYSIWYG canvas** — the 1920×1080 virtual screen with layered blocks, rounded corners
  (hardcoded 26px radius, like the plugin), MiniMessage-ish text (hex colors, gradients,
  legacy `&` codes, fonts), images, item placeholders with player-head rendering, nested
  children with matrix-correct rotation cascades, GUI cursor overlay, HUD/GUI modes.
- **Editing tools** (mirroring the in-game editor): Move (Shift = snap with guides), Scale
  (8 handles, Shift = proportional), Align, Fill, Color picker, Zoom, inline Text editing,
  Actions. Arrow-key nudging, Ctrl+Z/Y undo/redo (50 steps, like the plugin), Ctrl+D
  duplicate, right-click context menu for adding blocks.
- **Panels** — Properties (raw values incl. expressions), Design (rounding presets with the
  plugin's real corner glyphs, hover color/effect/image, item tokens, HUD anchor), Actions
  (all 9 action types with plugin-exact normalization), Layers (z-order, visibility, lock).
- **Animation timeline** — the `editor_animation` keyframe format with all 4 tracks
  (position/scale/rotation/opacity), 11 interpolation modes + aliases, tick-exact
  serialization rules, delay support, and live scrub/playback preview at 20 ticks/s.
- **Effects editor** — create/edit `contents/effects/*.yml` (move/scale, duration, easing).
- **Page settings** — command, permission, screen/cursor, behavior flags, open/close
  animations, `animation-loop`, open-on-join.
- **Components** — `component:`/`include:` references render expanded (params in all three
  brace syntaxes, `loop:` with `{val}`, `case:` branches, `enabled:` flags) while files keep
  the compact reference.
- **Placeholder preview** — sample values for `%papi%` placeholders drive expression widths
  (e.g. level progress bars) in the preview; files keep raw placeholders.
- **Workspace** — multi-page tabs, images, effects, components; zip import/export matching
  the plugin's `contents/` distribution layout; localStorage session persistence.

## Repository layout

```
HANDOFF.md                  research handoff (file format spec, provenance)
reference/                  golden fixtures: official examples + decompiled-jar semantics
web-editor/                 the Next.js app
  src/lib/uiyaml/           lossless YAML core (SnakeYAML 1.1-exact parse/emit)
  src/lib/model/            typed page/block/effect/animation/component models
  src/lib/expr/             plugin expression grammar + placeholder engine
  src/lib/text/             MiniMessage-ish text parser
  src/lib/render/           layout math (transforms, layers, opacity), easing, snapping
  src/store/                zustand store, undo/redo, persistence
  src/components/editor/    canvas, tools, panels, dialogs
  test/                     unit tests incl. byte-identical golden round-trips
docs/superpowers/specs/     design document
```

## Fidelity notes

The preview is a faithful *approximation* (per the handoff spec, pixel-perfect Minecraft glyph
rasterization is a non-goal): text uses a pixel webfont rather than Minecraft's bitmap font,
items render as placeholders/heads, and resource-pack glyph icons show as raw characters.
Layout semantics (top-left coordinates, absolute layers, pivot rotation, opacity rules,
compact-image handling, HUD anchoring) follow the decompiled plugin behavior documented in
`reference/decompiled-semantics.md`.
