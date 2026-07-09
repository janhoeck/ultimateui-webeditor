# Hotbar reference overlay — design

**Date:** 2026-07-09
**Status:** Approved (interactive brainstorming), ready to implement

## Goal

Show a faint Minecraft HUD image on the editor canvas so the user can position
their custom UI relative to the real **hotbar** (and hearts / hunger / XP bar /
crosshair). It is an editor aid, not page content.

## Decisions (all user-approved)

- **Depicts:** full HUD screenshot filling the virtual screen.
- **Image source:** the user's own Minecraft screenshot (no third-party
  licensing), resized to **1920×1080** to match the default virtual screen and
  re-encoded as JPEG (q82, ~238 KB) since it is a faint backdrop.
  - Bundled at `web-editor/public/hud-reference/minecraft-hud.jpg`
    (`hud-reference/`, deliberately not `reference/`, which the root
    `.gitignore` excludes).
  - (The wiki's `HUD_example.png` was the fallback if no screenshot was
    provided; the wiki CDN 403s scripted downloads, so the user's screenshot is
    both cleaner and license-free.)
- **Layering:** behind the user's blocks — a true background. Rendered inside
  `PageCanvas` (the virtual screen) over its gradient, under the blocks.
- **Controls:** toolbar toggle button (hotkey `H`) + an opacity slider in a
  popover. Mirrors the existing grid toggle + size-select pattern.
- **Persistence:** own `localStorage` key `uui-web-editor-reference-v1`
  (`{ enabled, opacity }`), restored post-mount. Kept out of the page YAML —
  it is an editor preference, exactly like the grid prefs.
- **Defaults:** `enabled = true`, `opacity = 0.30` (visible immediately; the
  user's toggle choice then persists).

## Known limitation (surfaced in the toggle tooltip)

The hotbar's on-screen size depends on the player's **GUI Scale**, so a single
screenshot is a guide, not pixel-perfect for every setup. The bundled file is
trivially swappable for the user's own screenshot.

## Implementation outline

- `store/editor.ts`
  - State: `referenceEnabled: boolean` (default `true`),
    `referenceOpacity: number` 0–1 (default `0.30`).
  - Actions: `toggleReference()`, `setReferenceOpacity(o)`,
    `restoreReferencePrefs()`.
  - Prefs load/save helpers + storage key, mirroring the grid prefs. Validate
    on load (boolean enabled, opacity clamped to [0,1]).
- `PageCanvas.tsx`
  - Optional prop `reference?: { url: string; opacity: number }`.
  - When present, render a `pointer-events:none`,
    `data-testid="hud-reference"` div as the FIRST child: `absolute inset-0`,
    `background-image: url(...)`, `size: cover`, `position: center bottom`,
    `no-repeat`, at the given opacity. Clipped by the existing
    `overflow-hidden`.
- `EditorCanvas.tsx`
  - Pass `reference={referenceEnabled ? { url: REFERENCE_URL, opacity } : undefined}`.
- `Toolbar.tsx`
  - New section under the grid controls: toggle button
    (`data-testid="reference-toggle"`, `aria-pressed`, `Image` icon) + a
    popover trigger (`data-testid="reference-opacity"`) showing the current %,
    containing a `Slider` (0–100). Add hotkey `H` (guarded like `G`:
    ignored with modifiers and in editable targets). Call
    `restoreReferencePrefs()` in the mount effect alongside grid restore.

## Testing

- `test/ui/reference-toolbar.test.tsx` — mirrors `grid-toolbar.test.tsx`:
  toggle flips state + `aria-pressed`; hotkey `H` toggles; `H` ignored with
  modifiers / in editable targets; prefs restored on mount.
- `test/ui/reference-canvas.test.tsx` — mirrors `page-canvas.test.tsx`: the
  `hud-reference` layer appears with the right opacity when a `reference` prop
  is passed, and is absent otherwise.
- Store-level test for `setReferenceOpacity` clamping + persistence.

## Out of scope (possible later)

- In-app custom screenshot upload for the reference (the file is swappable on
  disk for now).
- Auto-fitting the image to non-default screen sizes beyond `cover`/bottom.
