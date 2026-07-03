# Grid Snapping (Rastersystem) — Design

**Date:** 2026-07-03
**Status:** Approved by user
**Motivation:** Flush-aligning elements on the canvas is currently fiddly. The existing
Shift-drag snapping only aligns to page bounds and other elements' edges/centers; there is
no fixed grid. A toggleable grid makes flush layouts fast and deterministic.

## 1. Behavior

- **Toolbar toggle "Grid"** with hotkey **G**. Next to it, a small grid-size dropdown with
  steps **5 / 10 / 20 / 40 / 60**, default **20**. Values are virtual-screen units
  (1920×1080 coordinate space).
- **Move tool, grid on, no Shift:** the dragged element's position is **hard-quantized** —
  the top-left corner of its *visual* rect (the same WYSIWYG geometry the existing
  Shift-snapping uses: glyph block for text, item content rect for items, element box
  otherwise) always lands on the nearest grid point. Elements that start off-grid are
  pulled onto the grid on their first move.
- **Multi-selection move:** the primary element snaps; the other selected elements move by
  the same delta (same pattern as the existing Shift-snap).
- **Scale tool, grid on, no Shift:** the dragged edge(s) snap to grid lines, so widths and
  heights become multiples of the grid size. For rotated elements, grid lines are
  undefined for a tilted edge — there the width/height deltas are quantized to grid
  multiples instead. Shift keeps its existing meaning (proportional resize) and disables
  grid quantization for that drag.
- **Shift while moving** switches to the existing edge snapping against other elements /
  page bounds; the grid is inactive during a Shift-drag. The two systems never combine.
- **Arrow-key nudge is unchanged** (±1, ±10 with Shift).

## 2. Visuals

- When the grid is enabled, thin semi-transparent lines are drawn over the page: a single
  overlay div inside the page container using tiled CSS `linear-gradient` backgrounds, so
  it scales with zoom/pan automatically and costs one DOM node.
- When a grid cell would be smaller than ~4 screen pixels (zoomed far out), the overlay is
  hidden to avoid moiré. Snapping still applies; only the drawing is suppressed.

## 3. Architecture

| Unit | Responsibility |
|------|----------------|
| `src/lib/render/grid.ts` (new) | Pure math, no DOM (pattern of `snap.ts`): `snapPointToGrid(x, y, size)`, `snapMoveToGrid(rect, size)` → `{dx, dy}` for the rect's top-left, and edge quantization helpers for resize. |
| `src/store/editor.ts` | New state `gridEnabled: boolean` (default `false`), `gridSize: number` (default `20`) + setters. Persisted as an **editor preference in localStorage under its own key** — not part of the workspace autosave and never written into the page YAML, keeping round-trips clean. |
| `Toolbar.tsx` | Grid toggle button (lucide `Grid3x3`) + size dropdown below the tool buttons; hotkey `g` registered alongside the existing tool hotkeys. |
| `EditorCanvas.tsx` | Move drag: if `gridEnabled && !e.shiftKey`, apply the grid delta instead of edge snap. Resize drag: quantize the dragged edge(s) when `gridEnabled` and Shift is not held. Render the grid overlay div. |

## 4. Error handling / edge cases

- Grid size must be a positive number; the dropdown only offers valid steps, so no free
  input validation is needed.
- Negative coordinates quantize correctly (`Math.round(v / size) * size` handles them).
- Rotated elements snap via their world-space visual rect's top-left, consistent with the
  existing Shift-snap geometry.
- Locked/hidden elements are unaffected (they are already excluded from dragging).

## 5. Testing

- **Unit — `test/render/grid.test.ts`:** quantization (137→140, 152→160), exact hits stay
  put, negative coordinates, resize edge quantization, WYSIWYG offset rects (text/item
  visual rects drive the snap, not the raw YAML box).
- **UI:** toolbar toggle + hotkey G + size dropdown; canvas drag integration (element
  lands on multiples of 20); Shift-drag overrides grid with edge snapping; grid setting
  survives a reload (localStorage); overlay hidden below the zoom threshold.

## Out of scope

- Grid-stepped arrow-key nudging.
- Per-page grid settings stored in YAML / `editor_meta`.
- Magnetic (threshold-based) grid snapping — the grid is a hard quantizer by design.
