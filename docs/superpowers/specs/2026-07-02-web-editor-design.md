# UltimateUI Web Editor — Design

**Date:** 2026-07-02 · **Status:** Approved-by-handoff (autonomous session; user pre-specified stack & process)

## Goal

A browser-based WYSIWYG editor for UltimateUI page/component/effect `.yml` files that
round-trips losslessly with the plugin (see `HANDOFF.md` + `reference/decompiled-semantics.md`,
which is primary source where they disagree). Faithful layout + lossless files is the goal;
pixel-perfect Minecraft rasterization is a non-goal.

## Locked decisions (from user + handoff)

- **Stack:** Next.js (App Router, TypeScript), Tailwind CSS, shadcn/ui. Pure client-side app —
  no server persistence; files come in/out via open/save, drag-drop, and zip import/export
  matching the `contents/` layout (`pages/ components/ effects/ images/`).
- **Process:** strict TDD — write failing test, implement, loop until green. Work in milestones.
- **Round-trip:** target byte-equivalent output for untouched files (fixtures were emitted by
  SnakeYAML; we match its style), semantic-equivalent + minimal diff for edited files. Preserve:
  unknown keys verbatim, key order, int-vs-float scalar style (`94.0`), quoting style
  (`'000000'`, `'Block #1'`), private-use glyph chars (e.g. `unicode: `,
  corner `<#000000>`), expressions as raw strings (`548.0-65`, `(660/100)*36`),
  per-file newline convention (plugin files CRLF, jar files LF) and trailing-newline presence.

## Architecture

```
web-editor/                    Next.js app
  src/lib/uiyaml/              parse/serialize (yaml Document-backed), golden round-trip
  src/lib/model/               typed alias-tolerant views over raw block maps (page, block,
                               effect, component), edit operations
  src/lib/expr/                numeric expression parser/eval (+ - * / parens, unary),
                               %placeholder% + MIN/MAX/DEFAULT clamps, sample-value substitution
  src/lib/text/                MiniMessage-ish text parser (<#hex>, gradients, &codes,
                               <font:>, tooltip/link) -> styled spans
  src/lib/render/              layout math: top-left coords, layer sort, pivot rotation,
                               opacity rules (0=hidden, text floor 5, items binary),
                               image expand semantics, HUD anchor lanes
  src/store/                   Zustand workspace store + zundo undo/redo; selection, tool state
  src/components/editor/       CanvasStage (zoom/pan), BlockView, selection handles, toolbar,
                               panels (Properties, Design, Actions, Layers, Timeline), file tree
  test/fixtures -> ../reference  golden files used directly by vitest
```

**Data flow:** file text → `yaml.parseDocument` → raw JS tree kept per-file (all keys preserved;
scalars wrapped where style matters) → typed model views read/write raw tree → React renders
from model → edits dispatch store ops (undoable) → serializer emits SnakeYAML-style text.

**Rendering:** DOM/CSS absolute positioning inside a scaled 1920×1080 stage. Blocks flattened
(children composed into world transforms) then painted in `layer` sort order so z-order stays
independent of nesting, matching the plugin (each element is an independent HUD entity).
Rounded = CSS border-radius 26px clamped to min(w,h)/2. Rotation about pivot
(default 0.5075/0.469 ratio) via CSS transform. Items render as placeholder tiles v1
(player heads via crafatar-style URL if online, else placeholder).

**Key semantics honored (from decompiled-semantics.md):** position = top-left; +y down;
`depth` alias of `layer`; opacity 0-255 (0 = not drawn; UI shows 0-100); rotation negated
internally (we mirror visually); `type: image` stays compact on disk (we render it directly
from the PNG rather than expanding to glyph tiles — same visual result); actions list schema
with 9 types; editor_animation 4 tracks, tick keys 0-400, `interpolation: linear` never
emitted, scalar-vs-map form preserved; HUD `aligned` collapses to left/center/right.

## Testing

Vitest (+ jsdom + @testing-library/react). Layers:
1. **Golden round-trip:** every fixture in `reference/examples/` and `reference/jar-extract/`
   parses and re-serializes byte-identically.
2. **Unit:** expression grammar, text parser, alias-tolerant getters, opacity/color/rounding
   utils, layout math, keyframe serialization rules.
3. **Component/interaction:** render fixtures, select/move/scale via testing-library events,
   panel edits reflected in model + serialized output, undo/redo.

## Milestones

M0 scaffold+infra · M1 YAML core · M2 read-only renderer · M3 editing tools/panels/undo/save ·
M4 workspace/images/actions/zip · M5 animation timeline+effects · M6 components/expressions/polish.
Each milestone lands with green tests before the next starts.
