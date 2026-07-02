# Ultimate UI — Web Editor · Handoff & Specification

> **Read this first.** This document is the research/handoff artifact produced by a prior
> session. It captures a *complete, primary-source-verified* picture of the **Ultimate UI**
> Minecraft plugin, its file format, and its in-game editor, so that the next session can
> start building a **web-based editor** for it.
>
> The plugin ships with an advanced *in-game* editor. Our goal is a **web version** of that
> editor that reads and writes the exact same `.yml` files, so files round-trip losslessly
> between the web editor and the plugin.

- **Product page:** https://xqedii.dev/resources/105345/ultimate-ui (BuiltByBit, $24.99)
- **Docs:** https://xqedii.dev/docs/plugins/ultimate-ui
- **Test server:** https://xqedii.dev/testserver/ultimateui · **Discord:** https://xqedii.dev/discord
- **Platform:** Java Minecraft server plugin (Paper/Spigot). Renders UIs client-side via a
  generated **resource pack** (custom fonts / unicode glyphs / textures). PlaceholderAPI (PAPI)
  supported. Optional integrations: ItemsAdder, Oraxen, Nexo, CraftEngine, Skript.

### How this handoff was produced (provenance)
The docs site is a client-rendered Nuxt SPA, so plain HTML fetches only return a loading
placeholder. The full documentation **content database** was recovered from the site's Nuxt
payload and decoded; every one of the 55 Ultimate-UI doc pages was extracted to
`reference/docs/ultimate-ui-docs-full.md`. In addition, **all downloadable example UIs were
fetched** and are included under `reference/examples/`. The file-format section below is
therefore backed by *real, authoritative config files*, not just prose docs.

### Update — jar-verified semantics now available (`reference/decompiled-semantics.md`)
A later research pass **decompiled the plugin jar** and read the source directly, producing
`reference/decompiled-semantics.md` (with `file:line` citations, plugin `1.2.1`). That companion
document **resolves most of the "unknowns" in §9** and **corrects the `image` opacity/tint
hypothesis in §4.8** (see the correction table at the end of that file). Where this handoff and the
decompiled doc disagree, **the decompiled doc wins** — it is primary source. The most load-bearing
confirmations are inlined below with an `[Verified → decompiled-semantics.md]` marker.

---

## 0. Reference material bundled with this handoff

Everything the next session needs is committed alongside this file:

```
reference/
  docs/
    ultimate-ui-docs-full.md         # ALL 55 doc pages, rendered to markdown (read this)
  examples/
    stats_scoreboard.yml             # standalone HUD page (rounded blocks + text + PAPI)
    stats_display.yml                # standalone HUD page (top-screen stats, glyph icons)
    stats_player.yml                 # standalone HUD page (player head item + stats)
    stats_level.yml                  # standalone HUD page (progress bar via expression width)
    transition.yml                   # standalone page: nested children + editor_animation keyframes
    Profile/                         # a COMPLETE multi-file UI package (unzipped)
      pages/profile.yml              # cursor GUI: images, hover-swaps, actions, item head
      pages/profile_rtp.yml          # second page + redirect actions between pages
      effects/*.yml                  # 3 hover/open effects (move + scale)
      images/*.png                   # icon textures (normal + *_active hover variants)
    icons/                           # resource-pack fragment: font/default.json + icon PNGs
                                     # (shows how text "glyph" icons are custom font chars)
```

**Treat `reference/examples/*.yml` as the golden fixtures** for the parser/serializer: the
web editor must load every one of them and re-save byte-for-byte-equivalent YAML.

---

## 1. What Ultimate UI is

UltimateUI lets server owners build custom player interfaces **without** the old chest/inventory
GUIs. Every UI can include custom textures, images, text, Minecraft item renders, interactions
(actions), and animations. There are **two display modes**:

| Mode | In files/API | Behaviour |
|------|--------------|-----------|
| **GUI / Cursor** | `gui` | Full-screen menu **with a cursor**; player clicks elements; player movement is locked. |
| **HUD** | `hud` | Overlay drawn on screen; **no cursor**, player can still move freely. Used for scoreboards, stat bars, level bars, top-screen info. |
| **Autoclose** (modifier) | `autoclose` | Menu that closes itself once its open animation finishes (e.g. teleport transitions). |

A single page can be opened in either mode (e.g. `/uui open profile` vs `/uui open stats_level hud`).

### Rendering model (important — informs the web renderer)
The plugin does **not** draw real pixels; it composes the UI out of **resource-pack font glyphs
and negative-space** rendered on the Minecraft HUD. A "block" is a textured quad drawn via a
unicode character in a custom font; text uses MiniMessage-style tags and custom fonts; images are
custom font glyphs; items are real MC item renders; the cursor is itself a custom texture.

The UI lives on a **virtual screen** (default **1920×1080**) with its own coordinate space,
independent of the player's real resolution. Elements are positioned/scaled in these virtual units.

> **Consequence for us:** the web editor is a **WYSIWYG approximation**. It should render the
> virtual 1920×1080 canvas with rectangles, images, text and item placeholders, honoring layers,
> opacity, rotation, rounding, alignment and the cursor — but it does **not** need to reproduce
> Minecraft's exact glyph rasterization. Pixel-perfect parity with in-game is a non-goal; faithful
> layout + lossless file round-trip is the goal.

---

## 2. Plugin file & folder structure

Installed at `plugins/UltimateUI/`:

```
plugins/UltimateUI/
  config.yml            # license key, editor limits, resource-pack hosting & messages (real schema in §2.1)
  lang.yml              # message strings (resource-pack prompts, gui.no-perm / cant-do-this / limit-reached)
  LICENSE.txt           # license (paste into config.yml `license.license-key` on first run)
  contents/             # ← ALL user-authored assets live here (this is what the editor edits)
    pages/              #   *.yml — the UIs (one file per page)
    components/         #   *.yml — reusable parameterized fragments (see §4.7)
    images/             #   *.png — images usable on pages (referenced by filename w/o extension)
    effects/            #   *.yml — hover/click/open animations (see §4.6)
  resourcepack/         # AUTO-GENERATED — do not edit (regenerated on update; `resourcepack/generated`)
  autosave/             # automatic page backups (interval from config.yml `auto-save`)
  userdata/             # per-player editor prefs (last color, hotbar/hand preview, editor sounds)
```

- A **page** = one `.yml` in `contents/pages/`.
- **Distribution format**: a UI can be shipped as a `.zip` whose internal layout mirrors
  `contents/` (see `reference/examples/Profile/` = `pages/ + effects/ + images/`). Installing =
  extract into `contents/`. The web editor should **import/export this exact zip layout**.
- The jar also bundles the **editor's own UI, authored in this very format** — `pages/editor.yml`
  (~57 KB), `pages/editor_menu.yml`, and ~17 `components/editor_*.yml` — plus the default effects
  `effects/scale.yml` & `effects/transform.yml` and `lang.yml`. These are the richest real examples
  of the format and are copied into `reference/jar-extract/` for the next session.

### 2.1 `config.yml` (verified from the jar — the editor does NOT read/write this, but two limits matter)
```yaml
license:
  license-key: '...'
editor:
  placeholders:
    text-refresh: 20            # ticks between placeholder / dynamic-text re-evaluation
  autosave: { enabled: true, interval-seconds: 600 }
  history:  { undo-limit: 50 }
  sounds:   { enabled: true, volume: 1.0 }
  max-page-elements: 500        # hard cap on blocks per page — the editor enforces this
  show-editor-files: false      # whether the editor's own internal pages show up in file lists
resource-pack:
  apply-on-join: true
  kick-on-decline: false
  kick-on-fail: false
  compress-images: true
  remove-default-hotbar: false
  hosting:
    default-pack:  { enabled: true }
    self-host:     { enabled: false, server-ip: '127.0.0.1', pack-port: 8123 }
    external-host: { enabled: false, url: "link" }
    external-pack: { enabled: false }   # host via ItemsAdder/Oraxen/Nexo/CraftEngine instead
    xqedii-setups: { enabled: false }
  messages:
    chat:  { enabled: false }
    title: { enabled: true }
    sound: { enabled: true, volume: 1.0 }
```
For editor parity: **`max-page-elements` (default 500)** caps blocks per page, and
**`placeholders.text-refresh` (default 20 ticks = 1 s)** is the refresh cadence for placeholder-driven
text/values. Human-facing wording lives in `lang.yml`.

---

## 3. Commands & permissions

**Commands** — exact usage from `plugin.yml`:
`/uui [open <name> [hud] [autoclose] [player] | create <name> | edit <name> | delete <name> | close [name] | menu | reload]`
- `open <name> [hud] [autoclose] [player]` — open a UI. `hud` = HUD mode (no cursor); omit for
  cursor/GUI mode. `autoclose` = close after the open animation finishes. Optional `player` opens it
  **for another player**.
- `menu` — the plugin's built-in management menu (itself a UI, `pages/editor_menu.yml`).
- `create` / `edit` / `delete <name>`, `close [name]`, `reload`.

Opening can also be bound to a custom `command:` set per page (see §4.1). Plugin metadata:
`main: dev.xqedii.ultimateUI.UltimateUI`, `api-version: 1.20`, **Folia-supported**; softdepends:
PlaceholderAPI, ItemsAdder, Oraxen, Nexo, CraftEngine, Skript. (Decompiled jar declares `version: 1.2.1`.)

**Permissions:**

| Node | Grants |
|------|--------|
| `ultimateui.admin` | Full access to all commands |
| `ultimateui.command.use` | Base `/uui` command + help |
| `ultimateui.command.open` | `/uui open` |
| `ultimateui.command.close` | `/uui close` |
| `ultimateui.command.create` | `/uui create` |
| `ultimateui.command.edit` | `/uui edit` |
| `ultimateui.command.delete` | `/uui delete` |
| `ultimateui.command.reload` | `/uui reload` |

Pages may also declare their own `permission:` node (see §4.1) to gate who can open them.

---

## 4. THE FILE FORMAT (authoritative)

All page/component/effect files are **YAML**. This section is derived from the real files in
`reference/examples/`. **The #1 requirement of the web editor is a faithful parser + serializer
for this schema** — load any example and re-emit equivalent YAML.

### 4.1 Page top-level keys

```yaml
name: profile                 # (string) page id / name. Required.
command: profile              # (string, optional) command that opens this UI
permission: server.vip.shop   # (string, optional) permission required to open the page
screen: { ... }               # (optional) virtual-screen + cursor settings — see §4.2
behavior: { ... }             # (optional) open/close behaviour flags — see §4.3
animation:                    # (optional) UI open/close animations — see §4.4
  open:  { effect: <effectId> }
  close: { usehud: true, effect: <effectId> }
animation-loop: true          # (optional) loop element animations continuously
open-on-join:                 # (optional) auto-open on join — see §4.5
  enabled: true
  type: hud                   # hud | gui
  delay: 0                    # ticks
blocks:                       # (list) the elements — see §4.8. Required.
  - ...
editor_meta:                  # (optional) editor-only metadata; preserve verbatim, ignore semantics
  image_layout_offset_v1: true
```

Not every page has every key (e.g. HUD stat pages often have only `name` + `blocks`). Unknown
top-level keys should be **preserved** on round-trip.

### 4.2 `screen` section
```yaml
screen:
  width: 1920            # virtual screen width
  height: 1080           # virtual screen height
  offsetX: 0             # max edge the cursor can reach (X)
  offsetY: 14            # max edge the cursor can reach (Y)
  hitboxOffsetX: -2      # offset applied to element hitboxes (X)
  hitboxOffsetY: -17     # offset applied to element hitboxes (Y)
  cursorLayer: 9900      # render layer of the cursor (elements can be placed above it)
  cursorSize: 10         # cursor size (recommended default 10)
  cursorSpeed: 1.0       # cursor movement speed
  cursorUnicode:         # glyph/texture used for the cursor (may be empty)
```

### 4.3 `behavior` section
```yaml
behavior:
  keep-open: false       # don't close when another UI opens
  reopen: true           # reopen the previous UI after this one closes
  close-on-death: false  # close when player dies
  close-on-damage: false # close when player takes damage
```

### 4.4 `animation` (UI open/close)
`open.effect` / `close.effect` reference an effect id from `contents/effects/`. `close.usehud: true`
lets the player move while the close animation plays. See §4.6 for the effect file schema.

### 4.5 `open-on-join`
`type: hud|gui`, `delay:` in ticks. Must appear above `blocks:`.

### 4.6 Effect files (`contents/effects/*.yml`)
Effects are reusable animations used for UI open/close **and** element hover/click.

```yaml
id: profile_transform     # effect id (referenced by pages/blocks)
name: Profile Transform   # display name
type: scale               # move | scale (others may exist)
close-reversed: true      # (open/close effects) play in reverse on close
amount-percent: 5
scale-x: 2%               # scale effects
scale-y: 2%
move-x: 1                 # move effects (units or %)
move-y: 0
start-x: -600             # starting offset (move)
start-y: 200
opacity-delta: 0
rotation-deg: 0
duration-ms: 250
interpolation: ease-out   # ease-in | ease-out | ease-in-out | linear | smooth | ...
```

### 4.7 Component files (`contents/components/*.yml`)
Components are parameterized, reusable block fragments — insert many identical elements from one
definition. **Not present in the example bundle**; schema below is from the docs.

```yaml
params:
  example: "Default text"      # declare params + defaults
blocks:
  - type: text
    layer: 100
    opacity: 100
    color: ffffff
    align: center
    text: ${example}           # param substitution: ${name}
    position: { x: 0, y: 0 }
    size: { width: 125, height: 125 }
```

Use on a page (one line):
```yaml
blocks:
  - { component: example_component, params: { example: "Your text" } }
```

Advanced control flow inside components:
- **Conditional** — `case: "{param}"` with `true:` / `false:` branches, each a list of blocks.
- **Loop** — `loop: "{count}"` with a `block:` template; the loop index is available as `{val}`
  and can be used in expressions, e.g. `x: 50 + (100 * {val})`.

> Note the two substitution syntaxes seen in docs: `${param}` (in text/values) and `{param}` /
> `{val}` (inside `case:` / `loop:` / numeric expressions). Preserve both; see §4.11.

### 4.8 Block (element) object — full schema

Every entry in `blocks:` (and in a block's `children:`) is a block. Observed **`type` values**:

| `type` | Meaning |
|--------|---------|
| `block` | Plain rectangle quad (also used for **items** — set `item:` and conventionally `id: item`) |
| `rounded` | Rectangle with rounded corners (adds `rounding:` — see §4.9) |
| `text` | Text element (adds `text`, `align`, `font`, `text-wrap`) |
| `image` | Image element (adds `image`, hover image-swap; see notes on opacity below) |

**Common fields (seen across the examples):**

```yaml
- type: rounded
  id: block                 # element id (NOT unique per file; used by API/actions to target)
  name: Block               # editor display name (e.g. "Enter text", "Block #1")
  layer: 1.0                # float z-order. Higher = drawn IN FRONT. May be negative.
  opacity: 106              # 0–255 in FILES (editor UI shows 0–100). 255 = opaque. See image note.
  color: '000000'           # hex WITHOUT '#'. (Quote leading-zero hex so YAML keeps it a string.)
  unicode:                  # glyph/texture for block-type quads (often empty in examples)
  position: { x: 1632.0, y: 398.0 }   # virtual-screen coords; values may be EXPRESSIONS (§4.11)
  size: { width: 264.0, height: 35.0 } # width/height; may be expressions
  rotation: -45.0           # (optional) degrees
  visible: true             # editor visibility
  locked: false             # editor lock (not draggable)
  aligned: right            # HUD anchor edge: left | right (| center | top_* per API) — see §4.10
  align: center             # (text/image) content alignment: left | center | right
  font: default             # (text) font id
  text: <font:default>...   # (text) content w/ formatting + placeholders — see §4.12
  text-wrap: 500            # (text, optional) wrap width in virtual units
  image: crafting           # (image) filename (without .png) from contents/images/
  item: PLAYER_HEAD:%player% # (item) material token — see §4.13
  disable-hitbox: true      # (optional) element ignores clicks (pass-through)
  hitbox: { x: 0, y: 30 }   # (optional) per-element hitbox offset/size override
  rounding: { ... }         # (rounded) corner config — see §4.9
  visibility: { ... }       # (optional) placeholder-driven visibility — see §4.14
  hover: { ... }            # (optional) hover color/effect/image-swap — see §4.15
  actions: [ ... ]          # (optional) click interactions — see §4.16
  editor_animation: { ... } # (optional) per-element keyframe animation — see §4.17
  children:                 # (optional) NESTED blocks (transform relative to parent)
    - type: block
      ...
```

**Notes & gotchas confirmed from the files:**
- **Nesting:** blocks can contain `children:` (a list of blocks). Child `position` is relative to
  the parent; parent `rotation`/transform cascades. `children: []` (empty) also occurs.
- **Opacity scale:** files use **0–255**; the editor UI uses 0–100. `106/255 ≈ 41%`. When
  showing/editing, convert; when saving, store 0–255.
- **`image` blocks use `opacity: 0` while clearly visible.** **[Verified → decompiled-semantics.md
  B.4/D — the earlier "tint overlay" guess was WRONG.]** An `image` is a *compact on-disk form*:
  on load it expands into an invisible `type: hitbox` container (`opacity: 0`, `color: ffffff`) plus
  a grid of **opaque** `type: text` child tiles (`opacity: 255`, `color: ffffff`) that draw the
  image via `<font:uiimages>` glyphs. The `opacity: 0` belongs to the *container* and does NOT
  cascade to children; the visible pixels are the opaque tiles' own baked PNG colors. `opacity` is
  a spawn-gate (0 = not drawn), not a tint. On save the editor re-collapses the tiles back to
  `type: image`, applying a −29 X / −248 Y offset to the image-group root.
- **`id` is not unique** (many blocks share `id: block` / `id: text`). The API targets elements by
  `id`, so authors give interactive elements distinct ids (`img_close`, `example_text`). Don't
  assume uniqueness when parsing; do help authors set unique ids for actionable elements.
- **Text `size`:** width/height for text encode a font-scale box (heights like `128.571428…` =
  `900/7`). Treat as opaque scale values; **preserve exact numbers** on round-trip rather than
  recomputing.
- Numeric fields are frequently **floats** (`layer: 1.0`, `x: 1632.0`). Preserve numeric style
  where practical; at minimum keep values equal.

### 4.9 `rounding` (for `type: rounded`)
```yaml
rounding:
  unicode:                 # per-corner glyph/color
    tl: <#000000>          # top-left
    tr: <#000000>          # top-right
    br: <#000000>          # bottom-right
    bl: <#000000>          # bottom-left
```
Editor exposes rounding presets **None / Small / Regular / Medium / Large** (API path
`rounding` = `small|regular|medium|large|…`), plus per-corner colors. The `unicode.<corner>`
values carry the corner color as a `<#hex>` tag.

### 4.10 Coordinates, layers, HUD anchoring, pivot
- **Origin:** top-left of the virtual screen; `x` right, `y` down. Values can be negative and can
  extend far outside the screen (e.g. `transition.yml` starts at `x: -3804`).
- **`position` semantics:** **[Verified → decompiled-semantics.md B.1]** `position.x/y` is the
  **TOP-LEFT corner** of the element's bounding box (origin top-left, +x right, +y down). `pivot`
  (`pivot.x/y`, `pivot.normalized`, `pivot.mode`) is the **rotation origin ONLY** (default ratio
  0.5075/0.469 ≈ element center) and does **not** move the drawn position.
- **`layer`** (float): higher = in front. **[Verified → decompiled-semantics.md B.2]** **`depth`
  (and `size.depth`) is just a fallback alias for `layer`** — the same Z axis, no independent
  behavior; it only supplies Z when `layer` is absent.
- **HUD `aligned`** anchors an element/group to a screen edge so it stays put regardless of screen
  size. Confirmed values: `left`, `right`. API references `anchor` values like `top_right` and
  `hud.aligned` (boolean) — the fuller anchor vocabulary should be confirmed in-editor.

### 4.11 Expressions (math in numeric fields)
`position.x/y` and `size.width/height` accept **arithmetic expressions**, stored verbatim as
strings/scalars. Confirmed forms:
- `x: 1920/2`, `y: 1080/2`
- `y: 548.0-65` (inline offset)
- `width: (660/100)*36`  and placeholder-driven `width: (660/100)*%player_level_percent%`
- Loop index: `x: 50 + (100 * {val})`
- With clamps/defaults: `10 * %player_health% MIN=1,MAX=20,DEFAULT=20%`

> The web editor must **not** eval-and-flatten these — keep the raw expression on save. For the
> live preview it may optionally evaluate them with sample placeholder values (see §7).

### 4.12 Text formatting
`text` uses a MiniMessage-like syntax **plus** legacy `&` codes, custom fonts, and placeholders:
- Color / gradient: `<#33ff3d>…</#5ea9ff>` (gradient), `<#ffb617>` (solid), legacy `&a`, `&l`, `&f`, `&7`.
- Font: `<font:default>`, `<font:editor>` (editor preview font).
- Interactivity in messages: `<tooltip:…>`, `<link:https://…>`, `</reset>`.
- Placeholders: `%player_name%`, `%player%`, `%server_online%`, `%localtime_time_HH:mm:ss%`, any PAPI.
- Custom glyph icons (from a custom font, see `reference/examples/icons/`): private-use unicode
  chars directly in the string, or ItemsAdder `%img_namespace:name%` / `:namespace:name:`, or
  CraftEngine `<image:namespace:id>`. Small-caps unicode (`ᴜʟᴛɪᴍᴀᴛᴇ ᴜɪ`) is common.

### 4.13 Items
An **item element** is `type: block` with `id: item` and an `item:` token:
- Vanilla material: `item: DIAMOND`
- Player head (dynamic per-viewer): `item: PLAYER_HEAD:%player%` / `PLAYER_HEAD:%player_name%`
- Player head (fixed): `item: PLAYER_HEAD:Xqedii`
- Custom items: `ia:namespace:id` (ItemsAdder), `nexo:id`, `oraxen:id`, `craftengine:id`
- API-exposed item props: `item.material`, `custom_model_data`, `enchants`, `glowing`.

### 4.14 Placeholder-driven visibility
```yaml
visibility:
  visible: true
  placeholder: "%player_health%=20"     # show only when condition holds
```
Operators: `=` (equals number/text), `>=`, `<=`. Supports clamps inside the placeholder:
`"%player_health,MIN=0,MAX=20,DEFAULT=20%=20"`.

### 4.15 Hover
```yaml
hover:
  color: none              # disable hover recolor (default is auto-recolor when actions present); or a hex
  effect: profile_transform # effect id to play on hover (from contents/effects/)
  image: crafting_active    # (image blocks) swap to this image while hovered
```

### 4.16 Actions (click interactions)
A block's `actions:` is an **ordered list**; each item = `{ type, value, name }`:
```yaml
actions:
  - type: redirect          # open another page
    value: profile_rtp
    name: profile_rtp
  - type: close             # close current UI
    value: Close
    name: Close
```
**All action types** (from the editor's Actions dropdown) and their value formats:

| `type` | `value` format / meaning |
|--------|--------------------------|
| `command` | command run **as the player** |
| `console` | command run **as console** |
| `message` | chat message to player (supports gradients/`<tooltip>`/`<link>`/`%papi%`) |
| `redirect` | target page name (opens another UI page) |
| `teleport` | `world x y z` (e.g. `world_nether 0 64 0`) or `world:example x:0 y:0 z:0` |
| `sound` | `SOUND VOLUME,PITCH` (e.g. `entity.player.level_up 1,2`) |
| `delay` | delay in **ms** between the preceding and following action |
| `close` | closes the current UI |
| `animation` | plays an effect/animation on the element when clicked |

`name` is an editor label. Actions execute top-to-bottom (a `delay` pauses the sequence). The Java
API can intercept clicks and `setCancelled(true)` to block the YAML actions.

### 4.17 Per-element keyframe animations (`editor_animation`)
Created by the **Animation tool** (timeline + keyframes). Serialized per element:
```yaml
editor_animation:
  keyframes:
    position:
      '0':   { x: -3804.0, y: -2224.0, interpolation: smooth }
      '45':  { x: 1031.0,  y: 874.0,   interpolation: smooth }
    opacity: {}            # other animatable tracks: opacity, rotation, scale, …
```
Keys are **keyframe times as string integers**; each keyframe holds the target values for that
track + an `interpolation`. Empty track = `{}`. Preserve structure exactly.

---

## 5. The in-game editor (what the web editor must replicate)

The web editor should reproduce the in-game editor's UX. Features documented:

**Tools (toolbar):**

| Tool | Purpose |
|------|---------|
| **Move** | Drag elements. Hold **Shift** = snap/grid-align to page/other-element edges. |
| **Scale** | Drag a corner to resize. **Shift** = proportional (locked X/Y). Drag center (4-square) to reposition while scaling. |
| **Align** | 6 buttons around an element: H-left/center/right, V-top/center/bottom. |
| **Fill** | Apply the currently selected color to a clicked element (changes `color`). |
| **Picker** | Eyedropper — copy an element's color into the active color. |
| **Zoom** | Zoom the canvas (LMB in / RMB out; also mouse wheel). |
| **Text** | Click a text element, type new text (editor uses chat input in-game; web uses inline editing). |
| **Action** | Selecting an element swaps the right panel to **Actions**; add/edit `actions:`. |
| **Animation** | Opens a bottom **timeline**; add keyframes per track (Position, Opacity, …); select 2 keyframes to set **Interpolation** (Keyframe panel). |

**Right-side panels (context-sensitive):**
- **Properties** — general element settings (id, layer, position, size, rotation, text, color, …).
- **Design** — visuals: opacity (0–100), rounding (None/Small/Regular/Medium/Large + corner colors),
  hover (color / effect / image-swap), item token, alignment, image selection.
- **Actions** — the action list (see §4.16).
- **Layers** — z-order list; drag to reorder (writes `layer`), or use a Layer dropdown (Move up/down).
- **Keyframe** — appears when keyframes are selected; sets interpolation.

**Adding elements:** right-click canvas → **New block** dropdown → block / text / image / item /
component. **Color selector** lives bottom-left; shows the last selected color.

**Menus:**
- **File → Save as** — name, optional description, and the `command:` to open the UI → writes the
  page `.yml`. (Also plain Save.)
- **Edit → Preferences** — toggles like **Display Hotbar** / **Display Hand** (preview MC HUD),
  editor sounds. (These are per-user editor prefs → `userdata/`, not part of the page file.)

**Other authoring features:** rounded corners, hover recolor/effects, opacity, player-head items,
placeholder-driven size & visibility, per-element animations, UI open/close animations + looping,
components (with case/loop), custom fonts/glyphs, external item/glyph integrations.

---

## 6. APIs (for parity/context — the editor itself doesn't need them)

The plugin exposes a **Java API** (`UltimateUIAPI.get()` / `isAvailable()`; `openGui`, `openGuiHud`,
`closeGui`, `isGuiOpen`, `getOpenGuiName`, `getSession`, `listGuis`, `guiExists`,
`setElementText/Color/Position/Scale/Item/Value`, `UltimateUIBlockClickEvent`) and a **Skript API**
(`open ui "x" [with hud] [with autoclose] for player`, `close ui …`, `if player has ui open`,
`on ultimateui block click:` with `ultimateui event page name/block id/block layer/cursor x/y/
interaction type`). Element property **paths** usable via `setElementValue` / Skript mirror the
YAML: `x, y, width, height, rotation, layer, depth, text, unicode, color, opacity, text-wrap,
visibility.visible, visibility.placeholder, align, anchor, hud.aligned, item.material,
custom_model_data, enchants, glowing, pivot.x/y/normalized/mode, rounding[.unicode][.corner][.x/y]`.
Full details in `reference/docs/ultimate-ui-docs-full.md` (API section). This list is the best
enumeration of animatable/editable properties and is useful for building the Properties/Design panels.

---

## 7. Recommended scope & architecture for the web editor

> The next session should confirm tech-stack preferences with the user (see §8). The following is a
> strong default recommendation, not a locked decision.

**Non-negotiable core:** a **lossless YAML round-trip**. Load any file in `reference/examples/`,
present it visually, allow edits, and export YAML that the plugin accepts and that diffs minimally
against the original. Build the parser/serializer + the golden-file round-trip test **first**.

**Suggested stack:** TypeScript + a component framework (React/Vue/Svelte). YAML via a
comment/style-preserving library (e.g. **`yaml`** / eemeli — supports round-trip with `Document`).
Rendering on **HTML Canvas** or **SVG/DOM** (SVG makes hit-testing, selection handles, rotation and
per-element layering easier; Canvas scales better with many elements — either is fine at these
element counts). State via a store with undo/redo (command pattern).

**Core modules:**
1. **Model** — typed in-memory representation of page → blocks (tree, `children`) → props, plus
   components/effects. Keep an "unknown keys" bag per node so round-trip preserves anything not
   modeled.
2. **Serializer/parser** — YAML ⇄ model; **preserve expressions verbatim**, numeric formatting,
   key order where feasible, and `editor_meta`/`editor_animation`.
3. **Renderer** — draws the 1920×1080 virtual canvas: rectangles (+rounding, opacity, rotation,
   color), images (from imported `images/`, with hover-swap preview), text (approximate: parse the
   MiniMessage-ish tags for color/gradient/font, render with a pixel/MC-style webfont; render
   unknown glyphs as placeholders), and items (placeholder box or a Minecraft item-texture atlas).
   Layer ordering by `layer`; a cursor overlay for GUI mode; HUD anchor visualization.
4. **Interaction/tools** — Move (+shift snap), Scale (+shift proportional), Align, Fill, Picker,
   Zoom/pan, Text edit, selection + multi-select, add/delete, reorder layers.
5. **Panels** — Properties, Design, Actions, Layers, Animation timeline/Keyframe (mirror §5).
6. **Assets** — import/manage `images/` and `effects/`; import/export the **zip** package layout
   (`pages/ + components/ + effects/ + images/`) matching `reference/examples/Profile/`.
7. **Expression & placeholder handling** — store raw; optional "preview values" panel to substitute
   sample values for `%papi%`/`{val}`/component params so the canvas can show a realistic result.

**Rendering fidelity notes / hard parts (call out early):**
- Exact Minecraft text metrics & custom-font glyphs — approximate only.
- Item rendering — needs an item-texture source; start with placeholders.
- `position` anchor semantics & `pivot`/`depth` — verify empirically on the test server.
- The `image` opacity/tint quirk (§4.8) — verify before implementing.

**Suggested milestones:**
1. Parser/serializer + round-trip tests over all golden fixtures.
2. Read-only renderer of the fixtures (static preview).
3. Selection + Move/Scale/Align + Properties/Design panels + save.
4. Layers, Actions, hover, rounding, items, images + zip import/export.
5. Animation timeline + `editor_animation` + effects.
6. Components (params/case/loop) + expression preview + placeholder sampling.

---

## 8. Open questions / decisions for the next session (confirm with the user)

1. **Tech stack** (framework, Canvas vs SVG, desktop/Electron vs pure web) — user preference.
2. **Scope of v1** — full parity vs a focused subset (e.g. layout + properties first, animations later).
3. **Asset & item rendering source** — ship a Minecraft item/texture atlas? Font for text preview?
4. **Where do files live / how are they exchanged** — local file open/save, zip import/export,
   drag-and-drop, or server integration?
5. **Round-trip strictness** — byte-identical vs semantically-equivalent YAML (recommend the latter,
   with a minimal-diff goal).

## 9. Unknowns to resolve from primary sources (test server / in-game editor / Discord)

- Full `config.yml` schema (license, `hosting:`, `external-pack`, `auto-save`).
- Exact `position` anchor point and `pivot`/`depth`/`anchor` semantics.
- Complete list of `type` values, `interpolation` modes, effect `type`s, and HUD `aligned`/`anchor`
  vocabulary (docs show a subset; the editor enumerates the rest).
- The `image` `opacity`/`color` tint behavior.
- Component `case`/`loop` exact YAML indentation (the docs' code blocks show tabs/quirks).

**Best ways to close these:** join the **test server** (https://xqedii.dev/testserver/ultimateui),
run the in-game editor, and inspect the resulting `contents/` files; or ask on **Discord**
(https://xqedii.dev/discord). The bundled golden fixtures already cover the common cases.

---

## 10. TL;DR for the implementer
- Build a web editor that **reads/writes UltimateUI page `.yml`** losslessly (start here; test
  against `reference/examples/`).
- Render a **1920×1080 virtual canvas** with layered rectangles/rounded/text/image/item blocks +
  cursor; approximate MC visuals.
- Reproduce the **tools & panels** in §5 and the **schema** in §4.
- Support **HUD vs GUI** modes, **actions**, **hover**, **animations/effects**, **components**,
  **expressions & placeholders**, and **zip package import/export**.
- Verify the handful of **unknowns** in §9 against the test server before locking those behaviors.
