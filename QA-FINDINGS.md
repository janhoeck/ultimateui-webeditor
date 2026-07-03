# QA Findings — UltimateUI Web Editor

**Date:** 2026-07-02 · **QA method:** hands-on browser testing (Chrome, 1600×900 and 1024×640) + six parallel deep code reviews (YAML core, model layer, expr/text, render/store, canvas/tools, panels/dialogs).
**Baseline:** 200/200 unit tests passing, 33/33 Playwright e2e passing — everything below is *beyond* current test coverage.

> **FIX PASS 2026-07-02:** statuses below are the ledger. After fixes: **302/302 unit tests** (102 new regression tests) and **37/37 Playwright e2e** (4 new) pass; golden byte-identical round-trip fixtures untouched and green. All three S4s and every CONFIRMED S3 are fixed; skips are annotated inline with reasons.

## Severity scale

| Sev | Meaning |
|-----|---------|
| S4 | Data corruption / app crash / task-blocking |
| S3 | Major functional bug or spec deviation |
| S2 | Minor bug, silent data mutation, or significant UX friction |
| S1 | Cosmetic / polish |

**CONFIRMED** = reproduced live in the browser or via a throwaway vitest run. **PLAUSIBLE** = traced in code but not executed.

**UX heuristic score (Nielsen/Krug): 6.5/10.** Core interactions are solid (commit-on-Enter/blur with Escape-revert, undo for property edits, good empty state, labeled form fields, self-explaining dialogs), but the app loses points for: pervasive silent failures (invalid input, failed imports, missing images), unlabeled primary tools, destructive actions without confirmation or undo (effects), and validation gaps that let garbage reach the saved file.

---

## A. Crashes & data loss (fix first)

- ✅ FIXED **QA-A1 [S4] CONFIRMED** — `src/store/editor.ts:432-455` + `src/components/editor/EditorShell.tsx:59`
  *Fix: restoreWorkspace guards null/non-object payloads and wraps every entry restore (YAML parse, atob) in a per-entry try/catch, so corrupt entries are skipped instead of crashing/aborting. Tests: test/store/persistence.test.ts.*
  `restoreWorkspace()` only guards `localStorage.getItem`/`JSON.parse`; a null payload (`data.pages` TypeError), corrupt YAML (`parseUiDocument` throw), or invalid base64 (`atob` throw) escapes and crashes React **on every reload** — the editor is permanently bricked until the user manually clears localStorage. All 3 crash paths reproduced.

- ✅ FIXED **QA-A2 [S4] CONFIRMED** — `src/components/editor/PropertiesPanel.tsx:118-153` + `src/lib/model/block.ts:332-348`
  *Fix: new isValidNumericInput (src/lib/expr) — plain numbers, plugin-grammar expressions, and %placeholder% forms stay enterable; anything else (`abc`, `-`, `1.2.3`, `5/0`) is flagged aria-invalid with a visible message and never committed. Wired into X/Y/W/H/Layer/Rotation; Opacity labeled 0-100 with strict validation (`50abc` rejected); Text wrap validates empty-or-integer. Tests: test/expr/expr.test.ts, test/ui/panels.test.tsx.*
  Numeric property fields (X/Y/W/H/Layer/Rotation) accept any garbage with no validation and no feedback. Typing `abc` in X + Enter commits `x: abc` into the document (verified in persisted YAML), the canvas silently renders the block at 0, and an export ships a file the plugin cannot evaluate. Same for `-`, `1.`, `''` (become quoted strings `x: '-'`). Expressions must stay allowed — but unparseable non-expressions need rejection or at least a visible invalid state.

- ✅ FIXED **QA-A3 [S3] CONFIRMED** — `src/components/editor/EditorCanvas.tsx:279` (+ same pattern trace in store review)
  *Fix: new PageModel.removeBlocksByKeys orders removals numerically (children before parents, high indices first); the canvas Delete handler uses it. Tests: test/model/multi-delete.test.ts.*
  Multi-select Delete removes blocks in **lexicographic** key order (`[...removable].sort().reverse()`), not numeric: with ≥10 top-level blocks, deleting blocks 9 and 10 actually deletes 9 and **11** — a never-selected element is silently destroyed (recorded as one undo transaction). Reproduced in vitest.

- ✅ FIXED **QA-A4 [S3] CONFIRMED** — `src/components/editor/EditorShell.tsx:63-80` + `src/lib/workspace/index.ts:28-50`
  *Fix: openFiles wraps each file in try/catch and shows a dismissible error banner (no more silent aborts — remaining files still load); importWorkspaceZip filters __MACOSX/dot-file junk and isolates per-entry failures; store.importZip returns per-file errors. Tests: test/workspace/zip.test.ts, test/store/persistence.test.ts.*
  Dropping/opening a corrupt `.yml` (or `.zip`) throws an unhandled promise rejection with **zero user feedback**, and aborts the loop so all remaining valid files in the same drop are silently discarded. Reproduced live: dropped `broken.yml` + `good_page.yml` → rejection logged, good page never loaded. Zip import additionally lacks `__MACOSX`/dot-file filtering (junk pages imported) and per-entry error isolation (partial import on failure).

- ✅ FIXED **QA-A5 [S3] CONFIRMED** — persistence layer (`src/store/editor.ts:400-455`, `persistWorkspace`/`restoreWorkspace`)
  *Fix: openImageFile now background-fetches bytes for URL-only images (bundled samples) so imageData is populated and images survive persist/restore and zip export. Quota-exceeded autosave failures now log a console warning instead of being fully silent. Test: test/store/persistence.test.ts.*
  **Images are not persisted**: after loading the sample UI (or importing a zip with images) and reloading the page, `images: {}` is restored and every image block renders as a dashed placeholder — the workspace silently loses all images with no warning banner. Reproduced live. Related: on localStorage quota exceeded, `persistWorkspace` (`editor.ts:425-429`) silently skips saving and the next launch restores a stale session with no warning.

- ✅ FIXED **QA-A6 [S3] CONFIRMED** — `src/components/editor/EditorCanvas.tsx:576-585`
  *Fix: context-menu Delete is disabled (labeled "Delete (locked)") for locked elements and the handler double-checks locked(); Duplicate/Delete are also disabled for component-expanded keys that resolve to no block. E2E regression in e2e/tools.spec.ts.*
  Context-menu Delete bypasses the lock protection added in commit `0acd728`: it calls `page.removeBlockByKey` with no `locked()` check, so a locked element can be deleted via right-click. The recent lock fix is incomplete.

- ✅ FIXED **QA-A7 [S3] CONFIRMED (trace)** — `src/components/editor/EditorCanvas.tsx:168-169, 298-299, 486-487`
  *Fix: new offsetRawCoord (model/block.ts) — numeric raws move numerically; expression/placeholder raws get "+n"/"-n" appended instead of being flattened. Wired into drag-move, arrow-key nudge, scale drags, and duplicateBlockByKey (`x: -1920/2` duplicates to `-1920/2+10`). Drags also stop rewriting untouched axes. Tests: test/model/expression-coords.test.ts, test/ui/editor-canvas.test.tsx.*
  Move/nudge/scale destroy expression coordinates: `block.x()` falls back to 0 for non-numeric raw values, then `setX(Math.round(0 + delta))` overwrites the expression (`548.0-65`, `%papi%`-driven widths) with a literal number. The model's `setXRaw`/`xRaw` exist for this case but are unused. Same class of bug in `duplicateBlockByKey` (`src/lib/model/page.ts:232-243`), which eval-and-flattens expressions into numbers on duplicate (reproduced: `x: -1920/2` → `x: -950.0`).

- ✅ FIXED (partial) **QA-A8 [S3] CONFIRMED** — `src/components/editor/EffectsDialog.tsx:264-279` + `src/store/editor.ts:306-310`
  *Fix: effect deletion now requires an explicit confirmation that also warns about dangling references. Effect edits are still outside the undo history (larger refactor — see QA-F3).*
  Deleting an effect has **no confirmation and no undo** (effect edits bypass the history — `beginEdit` snapshots pages only): one misclick on the small trash icon permanently destroys the effect file and leaves dangling `hover.effect`/page open-close references.

- ✅ FIXED **QA-A9 [S3] CONFIRMED** — `src/store/editor.ts:336-344` + `:144-169`
  *Fix: openYamlFile records a page overwrite as a proper history entry (before = current in-memory doc, after = imported doc), so Ctrl+Z after an import restores the pre-import document instead of replaying a stale snapshot. (History remains global across pages — S2 remainder tracked under QA-F3.) Tests: test/store/editing.test.ts.*
  Undo history is not invalidated when a same-named page is re-opened/re-imported: Ctrl+Z after an import reparses the stale `before` snapshot and silently overwrites the freshly imported document. Also (S2) history is global across pages: Ctrl+Z can revert an edit on a page that isn't visible, with no feedback and no page switch (`EditorShell.tsx:168-187`).

- ✅ FIXED **QA-A10 [S3] CONFIRMED (event-order trace)** — `src/store/editor.ts:306-324` + `EditorCanvas.tsx:254-258, 352, 543-551`
  *Fix: beginEdit commits an already-open transaction instead of silently discarding it; undo()/redo() are no-ops while a transaction is open (no more inverted history entries mid-drag). Tests: test/store/editing.test.ts.*
  `beginEdit` has no nesting guard and `undo()/redo()` don't check the open `pending` transaction: inline-text blur between pointerdown/pointerup nulls the drag's transaction (move applied but never recorded), and Ctrl+Z mid-drag commits an **inverted** history entry — the next undo re-applies the edit it just undid. Reproduced in vitest.

- ✅ FIXED **QA-A11 [S3] CONFIRMED** — `src/store/editor.ts:159-167` via `EditorShell.tsx:63-80`
  *Fix: same mechanism as QA-A9 — the overwrite is a history entry, so Ctrl+Z restores the pre-overwrite document. Tests: test/store/editing.test.ts.*
  Opening a `.yml`/`.zip` whose page name matches an open page silently overwrites in-memory edits — no confirmation, no history entry, so Ctrl+Z cannot restore the pre-overwrite document.

## B. Round-trip / YAML-core integrity

*(The editor's core promise is byte-identical round-trips; these break it.)*

- ✅ FIXED **QA-B1 [S3] CONFIRMED** — `src/components/editor/EffectsDialog.tsx:185,197` + `src/lib/model/effect.ts:118-125`
  *Fix: scale inputs commit only on change; EffectModel.setScaleX/Y keep numeric text as number scalars (never `'2'`), keep percent strings verbatim, and remove the key when emptied. Tests: test/model/effect.test.ts (existing) + changed-check in dialog.*
  Scale X/Y inputs commit on every blur with no changed-check and always as a string: merely tabbing through the field rewrites `scale-x: 2` as `scale-x: '2'`. Not undoable (effects bypass history).

- ✅ FIXED **QA-B2 [S3] CONFIRMED** — `src/components/editor/ActionsPanel.tsx:85-89` + `src/lib/model/actions.ts:29-87`
  *Fix: new in-place APIs (updateActionValue/updateActionType/addAction/removeAction/moveAction) mutate only the touched action — unknown keys (`data:`, custom fields) and alias type spellings on untouched actions round-trip byte-identically; value edits write to the key the file actually uses (value→name→data), keeping name synced only when it was a duplicate. ActionsPanel rewired. Tests: test/model/actions-rounding.test.ts.*
  Any single action edit rewrites the **entire** actions list to `{type,value,name}` triples: unknown per-action keys (`data:`, custom fields) are dropped, alias types on untouched actions are normalized (`playsound`→`sound`, unknown→`command`), and `data` values get re-homed. Destroys round-trip data the user never touched, silently.

- ✅ FIXED **QA-B3 [S3] CONFIRMED** — `src/lib/model/animation.ts:281-320`
  *Fix: keyframe set/remove match tick keys numerically with clamping ('7.0' edits in place keeping the original key; hand-authored '450' is deletable at its clamped tick 400); removing the last keyframe prunes only the emptied track/keyframes container — delay and unknown editor_animation siblings survive. Tests: test/model/animation.test.ts.*
  Keyframe map handling desyncs on non-canonical tick keys: editing the keyframe at tick 7 in a file with key `'7.0'` inserts a *second* `'7'` entry (duplicate keyframes, indeterminate plugin read order); a hand-authored `'450'` key can never be deleted (lookup clamps to "400"); and removing the last keyframe deletes the whole `editor_animation` map including `delay` and unknown sibling keys that must round-trip.

- ✅ FIXED **QA-B4 [S3] CONFIRMED** — `src/lib/model/page.ts:73-85` via `PageSettingsDialog.tsx:266-267`
  *Fix: close-on-death now uses the plugin's TRUE default (decompiled-semantics ED:286): absence shows "on" and switching off writes `close-on-death: false`. Audited the other flags — keep-open/reopen/close-on-damage all default false per the spec, so their rows were already correct.*
  `behavior.close-on-death` defaults to **true** in the plugin, but the dialog's bool rows assume false-default and represent "off" by *removing* the key — the off state is unrepresentable, and the dialog shows "off" for pages where the game behaves "on". (Audit the other behavior flags for the same inversion.)

- ✅ FIXED **QA-B5 [S2] CONFIRMED** — `src/lib/model/paths.ts:92-103`
  *Fix: setAliased replaces a non-map intermediate value in place instead of appending a duplicate key. Test: test/model/roundtrip-edits.test.ts.*
  `setAliased` pushes a duplicate key when an intermediate path exists as a non-map: block with `position: 5` + `setX(10)` emits both `position: 5` and a second `position:` map — YAML-spec-invalid duplicate keys.

- ✅ FIXED **QA-B6 [S2] CONFIRMED** — `src/components/editor/PageSettingsDialog.tsx:84-91, 215-241`
  *Fix: NumberRow checks validity.badInput and flags the field instead of treating browser bad input as "clear the key"; int-kind page props truncate up front so memory always matches the emitted file. Tests: test/model/roundtrip-edits.test.ts.*
  `NumberRow`: browser badInput (typing `-` or `5e` in a `type="number"` field) yields `""` which is treated as "clear" and **silently deletes the YAML key** (e.g. `screen.width`). Also Screen W/H accept decimals but serialize as int (in-memory 1920.5 vs file `1920` disagree until save).

- ✅ FIXED **QA-B7 [S2] CONFIRMED** — `src/components/editor/DesignPanel.tsx:164` + `src/lib/model/block.ts:303-305, 313-325`
  *Fix: image "None" and empty item tokens remove the key instead of writing ''; clearing hover values prunes dangling `hover`/`style.hover`/`style` empty maps. Tests: test/model/roundtrip-edits.test.ts.*
  Choosing image "None" writes `image: ''` instead of removing the key; clearing hover values prunes `hover:` but leaves a dangling `style:\n  hover: {}` when the `style.hover` alias was used; committing an empty item token writes `item: ''`.

- ✅ FIXED **QA-B8 [S2] CONFIRMED** — `src/components/editor/PropertiesPanel.tsx:64-72`
  *Fix: new BlockModel.rawDisplay shows the file's actual scalar text (int `x: 94` displays "94", float "94.0" stays); numeric writes preserve the int kind when the target scalar was int and the new value integral (explicit decimals upgrade to float). Tests: test/model/roundtrip-edits.test.ts.*
  `numText` appends `.0` to every integer regardless of the file's scalar kind: a file with `x: 94` (int) *displays* "94.0" and any commit rewrites int scalars as floats — the "raw value" display misrepresents the file.

- ✅ FIXED **QA-B9 [S2] CONFIRMED** — `src/lib/model/page.ts:168-229`
  *Fix: locate/remove/duplicate/moveBlock now address blocks by MAP-item index (matching blocks()/render keys), so stray non-map items never shift which block is edited; block path keys are validated ("" and "children.0" resolve to nothing). Tests: test/model/roundtrip-edits.test.ts.*
  `blockByKey` indexes the **filtered** block list while `locate`/`remove`/`duplicate`/`moveBlock` index the **raw** seq items: with a stray non-map item in `blocks:`, the selected block and the removed block differ. Also `blockByKey("")` resolves to block 0 and `removeBlockByKey("children.0")` deletes top-level block 0.

- ✅ FIXED **QA-B10 [S2] CONFIRMED** — `src/lib/model/animation.ts:127-131`
  *Fix: position keyframes read and rewrite the plugin's additive addx/addy keys (optional fields on PositionKeyValue). Tests: test/model/animation.test.ts.*
  Position keyframes drop the plugin's additive `addx`/`addy` keys on read *and* on re-write (data loss on edit).

*(YAML core parse/emit findings appended in section G.)*

## C. Spec fidelity (preview diverges from the game)

- ✅ FIXED (in-game-verified, 2026-07-03) **QA-C1 [S3] CONFIRMED** — `src/lib/render/layout.ts` + `src/components/editor/BlockElementView.tsx`
  *Final resolution: compact `type: image` VISUALS render at **fileX + 29 / fileY + 0** (`IMAGE_VISUAL_OFFSET_X`). Derivation (jar v1.2.3): the loader shifts the group root +29 X/+248 Y, `anchorImageGroupChildrenHorizontallyOnLoad` sets the leftmost tile to `64*image_scale_x*0.4528125 − 29` ≈ −0.02 local, so the +29 X shows through on the glyph tiles (net ≈ +28.98) while +248 Y is cancelled by the vertical anchor + glyph baseline. Ground truth: measured on the in-game profile.yml screenshot calibrated on the XP-bar block — icon centers sit +28.3..29.4 right of their file box and align with the `align: center` labels at label-box centers.*
  *Editor semantics (user decision 2026-07-03, after the selection frame sat 29px off the art in profile_rtp): the +29 lives in the element MATRIX (`layout.ts`), so art, selection frame, click target and snap rects coincide — full WYSIWYG; `AlignPanel` X ops subtract it for images. Raw x/y (properties/save) stay at the file coordinate. The in-game hover hitbox actually stays at the file box (the plugin subtracts (29, 248) for hover, GSR:1309, and its editor outline, overlay:1318) — that quirk is knowingly NOT mirrored; the editor no longer shows where the in-game hover region sits for images.*
  (History: the first fix wrongly added +29/+248 to the element matrix — the +248 Y detached icons from labels. The revert then wrongly concluded net = file box based on editor-internal consistency: it compared icons to labels **inside the web editor itself**, but the labels align at label-box centers (x+w/2) which only match icons at +29 — the misalignment the revert "confirmed" as correct was the user-reported bug. Only the in-game screenshot measurement settled it. Remaining: image_scale_x/y ≠ 1, image_offset_x/y, image_partial_last_column tile geometry are still ignored.)

- ✅ FIXED **QA-C2 [S3] CONFIRMED (fixture scan)** — `src/lib/model/components.ts:172-223`
  *Fix: flattenBlock now expands `component:`/`include:` references found inside `children:` exactly like top-level refs (render-only, locked, `:c` keys that resolve to no editable block). Test: test/render/layout.test.ts.*
  Component references are only expanded at page top level; `component:`/`include:` inside `children:` render as default 20×20 blocks. All 110 component references in the jar's own `editor.yml` are inside `children:` — that file renders wrong.

- ✅ FIXED **QA-C3 [S3] CONFIRMED** — `src/lib/expr/index.ts:121-122`
  *Fix: the HANDOFF §4.11 trailing form `%name% MIN=1,MAX=20,DEFAULT=20%` now parses and clamps; the constraint separator accepts whitespace as well as `,`/`;`; resolved values parse strictly (Java semantics — "12abc" falls back to DEFAULT instead of prefix-parsing 12). Tests: test/expr/expr.test.ts.*
  Placeholder constraint clamps after the closing `%` (`10 * %player_health% MIN=1,MAX=20,DEFAULT=20%` — the exact form HANDOFF §4.11 documents from real files) never parse: evaluation throws and the block silently falls back to default size instead of the plugin's clamped value. Also (S2): `CONSTRAINT_RE` requires a `,`/`;` separator the plugin doesn't require; `parseFloat` prefix-parses garbage Java would reject (`"12abc"` → 12 vs plugin DEFAULT).

- ✅ FIXED (main part) **QA-C4 [S3] CONFIRMED (executed)** — `src/lib/text/index.ts:70`
  *Fix: a gradient close tag with no open `<#hex>` is ignored — it can no longer retroactively repaint earlier spans. Tests: test/text/minimessage.test.ts. (The S2 sub-item — gradients restarting per span across `&l`/`&r` breaks instead of ramping continuously — is a renderer change and remains open.)*
  Gradient close-tag handler with no active opener retroactively applies `gradientTo` to ALL previously colored spans: `<#ff0000>A</#00ff00>B</#0000ff>` repaints span A red→blue instead of red→green; `&cHello</#0000ff>World` gradient-paints the unrelated legacy-red span. Also (S2): span breaks (`&l`, `&r`) restart gradients per-span instead of ramping continuously.

- ✅ FIXED **QA-C5 [S3] CONFIRMED (NaN propagation executed)** — `src/lib/expr/index.ts:190` + `src/lib/uiyaml/scalars.ts:65-66`
  *Fix: resolveNumericValue guards with Number.isFinite on both the numeric passthrough and the expression result — `.nan`/`.inf` scalars now fall back to field defaults instead of reaching CSS transforms/drag math. Tests: test/expr/expr.test.ts.*
  `resolveNumericValue` passes non-finite numbers through (no `Number.isFinite` guard); `.nan`/`.inf` scalars parse to NaN/Infinity and `?? fallback` doesn't catch NaN → invalid CSS transforms and broken drag/snap math on the canvas.

- ⏭ SKIPPED (needs jar verification of the pivot.normalized/mode variants; preview-only divergence, no repro fixture available) **QA-C6 [S2] PLAUSIBLE** — `src/lib/render/layout.ts:113-114`
  Custom rotation pivots (`pivot.x`, `rotationPivot.*`, `pivot.normalized`/`mode` — spec GSR:930-999) are ignored; everything rotates around the hardcoded 0.5075/0.469 point, so pages using explicit pivots render rotated cascades in the wrong place.

- ✅ FIXED (6 of 8 items) **QA-C7 [S2] CONFIRMED / PLAUSIBLE mix** — model defaults vs plugin defaults:
  *Fixed: opacity keyframe missing value now defaults to 255; `rounding: off/disabled/false/0/none` reads as "none"; GUI cursor overlay includes screen.offsetY; HUD anchor sentinels accepted as quoted strings; `case:` prefers the matched value's branch (original casing first) over the boolean fallback and `enabled: "{param}"` is substituted before evaluation; item tokens resolve only for `type: block`/`item`. Remaining: textWrap absent still renders unwrapped (plugin wraps at 200px); alias corner families / `block_rounded` scalar-glyph forms; runtime `visibility:` conditions not evaluated; default cursor glyph U+E67C not rendered.*
  - `textWrap()` absent → editor renders unwrapped; plugin default wraps at 200px (`block.ts:187-191`).
  - Opacity keyframe missing value → editor 5 (invisible); plugin default 255 (`animation.ts:139-146`).
  - `rounding: off/disabled/false/0` misread as "regular" preset; re-applying writes corner glyphs onto a plugin-"none" block (`rounding.ts:31-37`). Alias corner families (`rounded.unicode.*`, `rounding.corners.*`, …) ignored; `block_rounded` scalar-glyph form mishandled (`rounding.ts:28-85`).
  - GUI cursor overlay y misses `offsetY` (+20 default): `PageCanvas.tsx:94` (spec CS:273); default cursor glyph U+E67C not rendered when `cursorUnicode` absent (`page.ts:135-139`).
  - HUD anchor numeric sentinels 10000/30000 only recognized as number scalars, not quoted strings (`block.ts:172-185`).
  - Runtime `visibility:` conditions not evaluated at all — blocks hidden in-game render visible (`render/layout.ts`).
  - `case:` expansion checks `false:` branch before the matched value and lowercases branch keys (`components.ts:148-159`); `enabled: "{param}"` evaluated before substitution → always true (`components.ts:131`).
  - Item token read for every block type; plugin resolves items only for `type: block`/`item` (`layout.ts:130-132`).

- ✅ FIXED (parser part) **QA-C8 [S2] CONFIRMED (executed)** — `src/lib/text/index.ts`
  *Fixed: `</font>` close tag; case-insensitive tags (`<FONT:…>`, `<Reset>`); BungeeCord `&x&f&f…` hex chains. Remaining: parsed font/obfuscated/link spans still don't affect rendering in BlockElementView. Tests: test/text/minimessage.test.ts.*
  Text parser gaps: no `</font>` closer (renders as literal text, :55-143); tags are case-sensitive (`<FONT:…>`/`<Reset>` render literally, MiniMessage is case-insensitive); BungeeCord `&x&f&f…` hex chains unsupported (stray `&x` visible, :120); parsed `font`/`obfuscated`/`link` spans never affect rendering (`BlockElementView.tsx:48-71`).

- ⏭ SKIPPED (formula parity requires decompiling AnimationMath; cosmetic preview-only risk) **QA-C9 [S1] PLAUSIBLE** — `src/lib/render/easing.ts:35-52` + `src/lib/expr/index.ts:126-128`
  `smooth`/`bounce`/`back` formulas and CSS rotation sign are standard-formula assumptions not verified against the plugin's `AnimationMath`; `stripTrailingZeros` uses `toFixed(10)` → exponential notation ≥1e21, truncation <1e-10, and possible `"-0"`.

## D. Canvas & interaction bugs

- ✅ FIXED **QA-D1 [S3] CONFIRMED (framework behavior)** — `src/components/editor/CanvasViewport.tsx:94-98`
  *Fix: the wheel handler is now a native non-passive listener on the viewport element, so preventDefault actually suppresses browser page-zoom; Firefox line-mode deltas are normalized (~33px/line, also QA-F6 second item).*
  `e.preventDefault()` in React's `onWheel` is a no-op (React attaches root wheel listeners as passive): Ctrl+wheel/pinch fires browser page-zoom together with canvas zoom. Needs a native non-passive listener.

- ✅ FIXED **QA-D2 [S3] CONFIRMED (trace)** — `CanvasViewport.tsx:101-107` + `EditorCanvas.tsx:309-360`
  *Fix: space-held state is shared (isSpacePanning) and the canvas pointerdown returns early while it's active — no simultaneous block drag, no selection clear mid-pan; releasing a moved pan also suppresses the synthetic click.*
  Space+left-drag starts a viewport pan AND a block drag simultaneously (inner handler doesn't check space, no stopPropagation); space-clicking empty page area also clears the selection mid-pan.

- ✅ FIXED **QA-D3 [S3] PLAUSIBLE (guard gap confirmed in code)** — `EditorCanvas.tsx:241` + `Toolbar.tsx:42`
  *Reproduced in vitest (Delete on a role="switch" target deleted the selected block), then fixed: shared isEditableEventTarget guard (inputs, contentEditable, and ARIA widget roles incl. switch/slider/combobox) used by both the canvas shortcuts and the tool hotkeys. Test: test/ui/editor-canvas.test.tsx.*
  Keyboard guard only exempts `INPUT|TEXTAREA|SELECT`: focus a Radix switch/slider/select-item in the right panel and Delete deletes the selected canvas block; arrows nudge it while the slider also moves.

- ✅ FIXED (canvas part) **QA-D4 [S2] CONFIRMED** — `EditorCanvas.tsx:486-487, 206-209`
  *Fix: scale drags keep the width/height sign (mirroring survives resizing) and only write the dimensions the handle actually affects. AlignPanel's Math.abs use remains open (align to mirrored edges is ambiguous; expressions there are covered by QA-E6 note).*
  Scale drag snapshots `Math.abs(width)` and always writes positive sizes — resizing a mirrored block (negative width/height is legal mirroring per spec A.8-9) silently strips the mirror. Align panel has the same `Math.abs` issue (`AlignPanel.tsx:30-62`).

- ✅ FIXED (partial) **QA-D5 [S2] CONFIRMED** — `EditorCanvas.tsx:463-513, 77, 155, 133-135`
  *Fix: snap threshold is now zoom-compensated (8 screen px at any zoom). Remaining: selection handles/guides still scale with zoom; wheel-zoom mid-drag can still rescale the accumulated delta.*
  Zoom-space bugs: selection handles/borders/guides scale with zoom (unclickable ~0.5px at 5%, element-swallowing 60px at 600%); snap threshold is 8 *canvas* units (≈3 screen px at fit zoom — snapping nearly impossible; huge zoomed in); wheel-zoom mid-drag rescales the accumulated delta and teleports the block.

- ✅ FIXED **QA-D6 [S2] CONFIRMED** — `EditorCanvas.tsx:329-333, 262-267, 567-575`
  *Fix: shift-click now toggles selection membership (deselect works); Ctrl+D and context-menu Duplicate select the new copies so the user drags them, not the originals. Tests: test/ui/editor-canvas.test.tsx.*
  Shift-click can only add to selection, never deselect. Duplicate (Ctrl+D/context menu) leaves the originals selected under the +10/+10 copies — the user then drags the wrong block while Properties shows the original.

- ✅ FIXED (partial) **QA-D7 [S2] CONFIRMED** — `CanvasViewport.tsx:109-145` + `EditorCanvas.tsx:403-404`
  *Fix: pans use pointer capture (survive pointerLeave); releasing a moved pan suppresses the click (no selection clear / zoom step). Remaining: zoom-tool right-click still opens the context menu over content; pan/zoom remain unclamped with no fit/reset control (see QA-F7).*
  Pan has no pointer capture (aborts on pointerLeave — exactly where big pans end), no drag-distance check on click (releasing a pan clears selection / applies a zoom-tool step), and with the Zoom tool right-click zooms *and* opens the context menu over page content. Pan/zoom are unclamped with no fit/reset control — the canvas can be lost off-screen entirely (only remedy: switch pages).

- ✅ FIXED **QA-D8 [S2] CONFIRMED** — `EditorCanvas.tsx:318-321, 564-587`
  *Fix: clicks inside the inline text editor no longer clear the selection; context-menu Duplicate/Delete are disabled (instead of silently no-oping) for component-expanded elements, and Delete no longer clears the selection in that case.*
  Clicking inside the inline text editor clears the selection (textarea isn't inside a `[data-block-key]`). On component-expanded elements, context-menu Duplicate/Delete silently no-op yet Delete still clears the selection; no "component instance" affordance exists anywhere.

- ✅ FIXED **QA-D9 [S2] CONFIRMED** — tool interaction overlaps: scale handles stay live under Fill/Picker/Zoom/Align tools (`EditorCanvas.tsx:453-493`) — clicking near a selected edge with Fill resizes instead of filling.
  *Fix: scale handles render only under the Move/Scale tools.*

- ✅ FIXED **QA-D10 [S2] PLAUSIBLE** — `EditorCanvas.tsx:227-232`, `CanvasViewport.tsx:59-72`
  *Fix: pointercancel now cancels block drags (and viewport pans); window blur resets the space-pan state.*
  No `pointercancel` handling (interrupted drag glues the block to the next pointer move); `spaceDown` not reset on window blur (Alt+Tab while holding space sticks pan mode).

- ⏭ SKIPPED (needs a focus/roving-tabindex architecture for the canvas — too invasive for a surgical fix; Layers panel remains the keyboard path, its move buttons are now focus-visible) **QA-D11 [S2] CONFIRMED (a11y)** — canvas blocks are plain divs with no `tabIndex`/focus path: selection, tools, and the context menu are unreachable by keyboard; Layers panel is the only fallback.

- ✅ FIXED (user-reported 2026-07-03) **QA-D12 [S3] CONFIRMED** — `EditorCanvas.tsx` + `BlockElementView.tsx` + `render/layout.ts`
  *Text and item selection frames did not fit the visible content: a text element's YAML box is a font-size container (glyphs are 0.11667×h tall and can overflow it on every side — profile_rtp's title has a 250×250 box for one ~29px line), and an ItemDisplay's box is ~2× its rendered item (55%, bottom-anchored — profile's avatar). Fix (WYSIWYG, same decision as QA-C1's editor semantics): the selection frame/handles wrap the visible content — for text the browser-measured glyph block (`.mc-text` offset geometry, element-local so rotation/zoom keep working; state+ref map in EditorCanvas), for items the analytic `itemContentRect` (exported from layout.ts next to ITEM_CONTENT_RATIO so renderer and editor share one geometry). Snap rects use the same rects, and text/item containers pass clicks through — the glyphs / rendered item are the click target, so elements beneath the empty box area are clickable again. Ghosts, empty texts, and mirrored texts fall back to the YAML box. Raw x/y/w/h (properties/save) untouched; resize handles still write the raw box (content follows live). Tests: layout.test.ts itemContentRect, page-canvas.test.tsx pointer-routing (text + item), tools.spec.ts "text selection WYSIWYG" (glyph frame, click-through, avatar frame).*

## E. Panels, dialogs & workflow UX

- ✅ FIXED **QA-E1 [S3] CONFIRMED** — `src/components/editor/TimelinePanel.tsx`
  *Fix: double-click passes the tick explicitly (no stale playhead); add-keyframe converts the absolute playhead to a delay-relative key; re-adding at an existing tick keeps its interpolation (and addx/addy); the keyframe selection resets when the selected element changes; the Delay input commits once on blur/Enter (and can be cleared); the 400-tick view cap is gone so the scrubber reaches every keyframe. Tests: test/ui/timeline.test.tsx.*
  Multiple keyframe-workflow bugs: double-click adds the keyframe at the *stale* playhead tick (`:244-249` — `setAnimTick` then `addKeyframe` reads the previous render's tick); with `delay > 0` the "+" button lands the keyframe `delay` ticks after the playhead (`:129-140` vs `:264-267` — absolute vs delay-relative keys); adding at an existing tick silently resets its interpolation to linear; `selectedKf` isn't reset when the selected element changes, so "Delete keyframe" can delete a keyframe on a block the user never inspected (`:64, 125-155`); the Delay input commits on every keystroke, flooding undo with partial values and refusing to be cleared (`:208-221`); keyframes/playhead can render past the 400-tick view cap while the scrubber can't reach them (`:75-76, 188-197`).

- ✅ FIXED **QA-E2 [S3] CONFIRMED** — `src/components/editor/PropertiesPanel.tsx:168-174`
  *Fix: the whole native-picker drag is batched into ONE undo transaction (beginEdit on first change, commitEdit on blur). Test: test/ui/panels.test.tsx.*
  Native color picker `onChange` fires per pixel of drag and each event does `beginEdit`/`commitEdit`: one color pick can blow through the entire 50-entry undo limit, erasing all prior undo history.

- ✅ FIXED (main parts) **QA-E3 [S3] CONFIRMED** — `src/components/editor/LayersPanel.tsx:64-76, 53-60, 107-126`
  *Fix: when neighbor layers tie (default 0-0-0), moveZ repositions the block in DOCUMENT order (the renderer's tie-breaker) instead of writing a no-op midpoint; the move buttons are focus-visible for keyboard users. Remaining: the panel still lists only top-level blocks. Test: test/ui/panels.test.tsx.*
  `moveZ` midpoint math is a no-op whenever neighbors share a layer value (the default 0-0-0 case) while still pushing a junk history entry — reordering appears broken. The panel also lists only top-level blocks (children can't be selected/hidden/locked from it), and the move buttons are `opacity-0` until hover (keyboard users tab onto invisible controls).

- ✅ FIXED **QA-E4 [S2] CONFIRMED live** — dialogs (`EffectsDialog.tsx:54-64`, `PageSettingsDialog.tsx:45-92`, `PlaceholdersDialog.tsx:63-73`)
  *Fix: Enter commits (via blur) in every dialog field, and all three dialogs commit the focused field before Escape closes them (onEscapeKeyDown blurs the active element) — typed values are no longer lost.*
  All dialog fields commit on blur only; Escape closes the Radix dialog and unmounts the focused input **without committing or warning** — typed value silently lost. Reproduced live (Duration 999 → Escape → still 450). Enter doesn't commit either.

- ✅ FIXED (all but the id-vs-filename item) **QA-E5 [S2] CONFIRMED** — validation & feedback gaps across panels:
  *Fixes: Opacity validates strictly (`50abc` rejected, labeled 0-100 with a 0-255 file hint); Text wrap validates empty-or-integer with a visible flag; ColorHexInput flags invalid input, accepts `#rrggbb`, and Escape reverts; Hover color validates hex-or-'none'; effect/image Selects show a "(missing)" option for references not in the workspace instead of rendering blank. Remaining: hover effect still writes the workspace filename rather than the effect file's `id:` (needs an id-indexed effect registry).*
  - Opacity swallows invalid input silently, accepts `50abc` → 50; no hint that UI is 0-100 while file/timeline are 0-255 (`PropertiesPanel.tsx:154-162`).
  - Text wrap: garbage → NaN → key silently deleted (`PropertiesPanel.tsx:196-201` + `block.ts:283-289`).
  - ColorHexInput rejects `#rrggbb`/3-digit forms silently, Escape doesn't revert it (`PropertiesPanel.tsx:242-274`).
  - Hover color is free-text with zero validation (`banana` accepted) while Properties hex enforces strict 6-hex — inconsistent (`DesignPanel.tsx:198-204`).
  - Effect/image Selects render blank when the file references an entry not in the workspace, misrepresenting file state; interacting silently replaces the original reference (`DesignPanel.tsx:205-220`, `PageSettingsDialog.tsx:131-156`).
  - Hover effect writes the workspace *filename* while effect files carry their own `id:` — imported effects whose id ≠ filename may not resolve in-game (`DesignPanel.tsx:206-211`).

- ✅ FIXED (data-loss part) **QA-E6 [S2] CONFIRMED** — `src/components/editor/AlignPanel.tsx:30-62`
  *Fix: align skips blocks whose target axis is expression-driven instead of flattening the expression. Remaining: no visual feedback for skipped (locked/expression/child) blocks; still aligns to page edges only (no align-to-each-other).*
  Align overwrites expression coordinates with plain numbers, silently skips locked blocks/child keys with no feedback, and always aligns to page edges even with a multi-selection (no align-to-each-other).

- ⏭ SKIPPED (needs store-subscription refactor — selective selectors across all panels; no correctness impact) **QA-E7 [S2] CONFIRMED (perf)** — `TimelinePanel.tsx:86-101`
  Playback calls `setAnimTick` every animation frame and every panel subscribes to the whole store → full panel tree re-renders ~60×/s during preview.

- ✅ FIXED (all but export busy state) **QA-E8 [S2] CONFIRMED live** — silent failures in top-bar flows (`EditorShell.tsx:63-97, 154-160`)
  *Fix: sample-load and export failures surface in the error banner; unsupported drops report "unsupported file type"; the drop overlay copy includes .zip; drag-over uses an enter/leave depth counter (no flicker). Remaining: Export .zip still has no busy indicator.*
  "Load sample UI" / "Export .zip" / file-open failures reject unhandled — button just resets with no error message; Export .zip has no busy state. Unsupported drops (`.jpg`, `.txt`, folders) do nothing silently; the drop overlay omits `.zip` from its copy; naive `onDragLeave` makes the overlay flicker.

- ✅ FIXED (partial) **QA-E9 [S1] CONFIRMED** — assorted polish:
  *Fixed: "Create effect" input now shows the naming rule (title + invalid flag); the `close` action's value input is disabled. Remaining: no way to add an item token to a block without one; Layers empty state; Rotation degrees label; effect easing list vs timeline interpolation list mismatch.*
  - "Create effect" button silently disabled unless name matches `^[a-z0-9_-]+$` — rule never shown (`EffectsDialog.tsx:294`).
  - `close` action still renders a value input; typed text gets written to the file (`ActionsPanel.tsx:172-177`).
  - Item token section only appears when the block already has `item:` — no way to add one (`DesignPanel.tsx:169-179`).
  - Layers panel has no empty state; Rotation lacks a degrees label.
  - Effect easing list differs from timeline interpolation list; unknown values render a blank Select (`EffectsDialog.tsx:28-36` vs `animation.ts:26-38`).

## F. App shell, a11y & misc

- ✅ FIXED **QA-F1 [S2] CONFIRMED live** — `src/components/editor/Toolbar.tsx:59-73`
  *Fix: every tool button carries an aria-label; hover tooltips verified working via a new e2e assertion (e2e/loading.spec.ts "tool buttons expose labels and hover tooltips").*
  All nine primary tool buttons are icon-only with **no aria-label, no title, and no visible tooltip** (hover produces nothing) — mystery-meat navigation on the app's core tools; screen readers announce unnamed buttons.

- ✅ FIXED **QA-F2 [S2] CONFIRMED live** — top toolbar overflows at ≤1024px width: the GUI/HUD toggle is cut off and unreachable; no wrapping/overflow menu.
  *Fix: the header now wraps (flex-wrap + min-height) so every control stays reachable at narrow widths.*

- ⏭ SKIPPED (partial: the worst symptom — stale snapshots clobbering imports — is fixed via QA-A9/A10/A11; per-page history scoping and effect/workspace undo need a history redesign) **QA-F3 [S2] CONFIRMED** — undo/redo history is global but silently edits invisible pages (see QA-A9); undo also doesn't cover effect/workspace-level operations, inconsistently with page edits.

- ✅ FIXED **QA-F4 [S1] CONFIRMED live** — empty-state copy: ".yml pages and .pngimages" — missing space after the `.png` code element (`EditorShell.tsx` empty state).
  *Reproduced (the compiler strips the whitespace after the inline `<code>` element); fixed with explicit `{" "}` string children and the copy now also mentions .zip. Guarded by an e2e assertion.*

- ✅ FIXED (partial) **QA-F5 [S1] CONFIRMED/PLAUSIBLE** — resource handling: object URLs for images never revoked (steady leak); `URL.revokeObjectURL` called synchronously after `a.click()` on export (may abort downloads in some browsers); player-head preview depends on `mc-heads.net` with no offline fallback (broken-image icon).
  *Fixed: replaced images revoke their previous blob URL; download revocation is deferred 30s instead of synchronous. Remaining: mc-heads.net offline fallback.*

- ✅ FIXED (wheel part) **QA-F6 [S1] PLAUSIBLE** — `src/app/globals.css:10`
  `--font-sans: var(--font-sans)` is self-referential; the loaded Geist Sans font is never applied (silent fallback to browser default). Firefox wheel `deltaMode` (line-mode) not normalized → ~30× slower zoom.
  *Fix (both parts): line-mode wheel deltas are normalized (~33px/line) in the new native wheel handler; the self-referential `--font-sans: var(--font-sans)` (confirmed in globals.css) now maps to `--font-geist-sans` (same for --font-heading), so Geist Sans actually applies.*

- ✅ FIXED (docs part) **QA-F7 [S1] CONFIRMED** — docs/dep nits: README claims "195 tests" (200 pass) and undo "via zundo" — `zundo` is a declared dependency but unused (store implements its own history). Wheel-zoom steps are coarse (61%→87% in one notch) and there's no zoom-to-fit/100% control or keyboard shortcut.
  *Fixed: README test counts updated (300+). Remaining: `zundo` stays in package.json (removing it churns the lockfile without behavior change); no zoom-to-fit/100% control yet.*

## G. YAML core (lossless parse/emit)

*(Baseline: all 55 existing uiyaml tests pass; none of the fixtures contain comments, tags, anchors, long lines, or multiline scalars — which is exactly why these gaps are invisible to the suite.)*

- ✅ FIXED **QA-G1 [S4] CONFIRMED** — `src/lib/uiyaml/parse.ts:108-111` + `emit.ts:79`
  *Fix: comments after a block collection's content now go to a new `commentAfter` slot and re-emit as full-line comments at the content indent — byte-identical round trip, no embedded newlines, output always re-parses. Multi-line trailing comments on scalars also emit safely. Tests: test/uiyaml/comments.test.ts.*
  Full-line comments after the last entry of a nested block map are re-emitted as a same-line trailing comment on the parent key — multi-line comments embed a raw newline into one emitted line, producing **unparseable YAML** the plugin cannot load. Input `screen:\n  width: 1920\n  # note 1\n  # note 2\nbehavior:…` → output `screen: # note 1\n note 2\n  width: 1920` (re-parse rejects). Even a single comment silently relocates from below the block to the parent key line.

- ✅ FIXED (mostly) **QA-G2 [S3] CONFIRMED** — `parse.ts:41, 98-113, 119-126`
  *Fix: sequence items now carry spaceBefore/commentBefore/comment/commentAfter slots; UDocument carries doc-level commentBefore/comment (comments-only files, trailing doc comments); collections carry headComment. Byte-identical round trip for: comments/blank lines before seq items, trailing comments on seq items, blank lines between items, doc header/trailer comments, comments-only files, blank lines inside comment blocks. Two positions are preserved-but-relocated (stable fixed point, comment text kept): a comment on a `key:` line whose value is a block map moves below the key; a comment indented deeper than the following key re-emits as a trailing comment. Tests: test/uiyaml/comments.test.ts.*
  Comments and blank lines are silently lost in many positions: before a sequence item, trailing on a seq item, blank lines between seq items, trailing doc-level comment, comment on a `key:` line whose value is a block map, comments indented deeper than the following key, comments-only files (emit as empty string). Sequences (`USeq`) have no comment slots at all.

- ✅ FIXED **QA-G3 [S3] CONFIRMED** — `src/lib/uiyaml/scalars.ts:87-98`
  *Fix: formatFloat normalizes JS exponent forms to Java-style "1.0E21"/"1.0E-7" (dot in the mantissa → SnakeYAML 1.1 resolves float again) and emits -0 as "-0.0"; formatInt expands huge integers via BigInt instead of exponent notation. Full byte parity with Java Double.toString for |v| ≥ 1e7 (e.g. "1.0E7" vs "10000000") is not attempted — values in that range still round-trip as floats. Tests: test/uiyaml/scalars.test.ts.*
  `formatFloat`/`formatInt` use JS `String(value)`: exponent notation (`1e-7`, `1e+21`) is emitted as a token SnakeYAML 1.1 resolves as a **string** (its float regex requires a dot) — a fresh-emitted number silently becomes a string on reload. Also byte-mismatches Java `Double.toString` for |v| ≥ 1e7 and `-0`.

- ⏭ SKIPPED (implementing SnakeYAML's exact width-80 wrap without any wrapped-line golden fixture risks corrupting the byte-identical promise for every existing file; verbatim `source` preservation already keeps wrapped scalars intact unless that exact scalar is edited) **QA-G4 [S3] PLAUSIBLE (SnakeYAML behavior verified from primary sources)** — `emit.ts` (whole emitter)
  SnakeYAML via Bukkit `YamlConfiguration` wraps lines at the default width 80; this emitter never wraps. Plugin-saved files containing wrapped multi-line scalars lose their verbatim source and re-emit unwrapped (byte-identical round-trip fails), and fresh emission of any long `text:` value won't match the plugin's own save. Fixtures pass only because none has a space past column 80.

- ✅ FIXED **QA-G5 [S3] CONFIRMED** — unhandled `UiYamlError` (same class as QA-A4): `parseUiDocument` throws on malformed YAML, aliases, multi-doc, tab indentation, and stack overflow from deep nesting (~2000 levels), and no caller catches it (`EditorShell.tsx:63-80`, `editor.ts:144-169, 443-447`).
  *Fix: every parse path is now guarded — EditorShell.openFiles (error banner, QA-A4), store.importZip (per-entry isolation), restoreWorkspace (per-entry skip, QA-A1). Internal undo/redo/cancelEdit parses operate on the editor's own serializations.*

- ✅ FIXED (anchors) / ⏭ SKIPPED (tags) **QA-G6 [S2] CONFIRMED** — `parse.ts:68-86, 74-75`
  *Fixed: anchored files are now rejected loudly (like aliases) instead of being silently byte-altered — the error surfaces in the file banner. Skipped: `!!str`-style tag preservation needs schema-level rework. Test: test/uiyaml/comments.test.ts.*
  Node tags are ignored (`v: !!str 123` → int 123, re-emits `v: 123`; unknown tags silently stripped where SnakeYAML errors). Anchors are silently stripped (`a: &x hello` → `a: hello`) even though aliases are rejected as unsupported — anchored files are byte-altered without warning.

- ⏭ SKIPPED (lone-CR files now fail with a visible banner instead of silently, via QA-A4; mixed-newline preservation would need per-line tracking in the tree) **QA-G7 [S2] CONFIRMED** — `parse.ts:31`
  Newline detection is all-or-nothing: one `\r\n` anywhere makes the whole file re-emit CRLF; lone-CR (classic-Mac) files fail to parse entirely although SnakeYAML accepts `\r`.

- ⏭ SKIPPED (multi-line single-quoting needs emitter line-folding logic — same risk class as QA-G4; degenerate `0x_`-style tokens don't occur in any real file and keep their verbatim source unless edited) **QA-G8 [S2] CONFIRMED / PLAUSIBLE** — scalar-style mismatches vs SnakeYAML: strings containing `\n` are emitted double-quoted with escapes where SnakeYAML uses single-quoted multi-line (byte mismatch, data survives; same for NEL/LS/PS chars). Degenerate 1.1 int tokens (`0x_`, `0b_`, `0_`) parse to NaN and fresh-emit as literal `NaN` → re-resolves as the string `"NaN"` (`scalars.ts:46-61`).

- ✅ FIXED (comment-blank-line part) / ⏭ SKIPPED (rest — S1 polish: BigInt scalar values, BOM/doc-marker slots, key-typing in findEntry) **QA-G9 [S1] CONFIRMED** — polish: integers beyond 2^53 lose precision when read (`9223372036854775807` → rounds); BOM, `---` doc-start marker, and whitespace-only files are silently dropped on round-trip; blank line inside a comment block re-emits as bare `#`; YAML-1.1-typed plain keys (`on:`, `yes:`) break `findEntry` lookup (`tree.ts:109-111`).
  *Fixed with the QA-G1/G2 work: blank lines inside comment blocks now round-trip byte-identically (and huge ints avoid exponent form via QA-G3).*

---

## Positive observations (keep these behaviors)

- Commit-on-Enter/blur with Escape-revert in Properties raw fields is exactly right; extend it everywhere.
- Undo correctly captures property commits (including bad ones) as single steps.
- Empty state explains formats + offers sample; form labels are all programmatically associated (13/13).
- GUI/HUD toggle is preview-only (doesn't mutate the document) — correct; just label it as preview.
- Context menu block creation, inline text editing, and page tabs all work smoothly.
- Byte-identical export verified by e2e for untouched files.
