# Animation panel: record-mode authoring + segment interpolation

Date: 2026-07-09

## Problem

Two user-reported defects in the keyframe animation panel (`TimelinePanel`, shown at the
bottom when the Animation tool is active and a single element is selected):

1. **Interpolation Select "makes no sense everywhere."** The interpolation dropdown
   (`linear`, `smooth`, `bounce`, …) is shown on *every* selected keyframe, including the
   **first** keyframe of a track. Interpolation only shapes the transition *into* a
   keyframe (`sampleAnimation`'s `segment()` reads `to.interpolation`), so on a track's
   first keyframe it has no effect.

2. **Play doesn't animate a self-authored animation.** The playback engine works (verified
   in-browser on `transition.yml`: the block physically moves during Play). The real defect
   is **authoring**: `TimelinePanel.currentTrackValue` captures `sample?.x ?? block.x()` —
   the animation *sample*, not the element's live base value. Once a track has one keyframe,
   every newly-added keyframe copies that sampled value, the Move/Scale tools write only to
   the base (which add-keyframe ignores), and there is no per-keyframe value editor. So two
   keyframes can never differ → nothing moves on Play.

## Decisions (agreed with user)

- **#2 → Record mode** (Figma/After-Effects style), full scope: **canvas dragging + Properties fields**.
- **#1 → Interpolation as a segment property** (edited on the segment *between* two keyframes).

## Design

### Record mode

"Recording" is contextual, no new persistent state:

```
recording(key) = tool === "animation" && animTick != null && selection === [key]
```

`animTick` is already forced to `null` when the Animation tool unmounts, so recording can
only be active inside the Animation tool.

While recording, an edit to the selected element writes the **keyframe at the current tick**
for the matching track, instead of the base. When `animTick == null` (Stop), edits hit the
base (rest pose) as before.

Edit sources → tracks:
- **Canvas drag** (new: the Animation tool makes the selected element draggable) → `position`.
- **Properties fields** `X, Y → position`, `Width, Height → scale`, `Rotation → rotation`,
  `Opacity → opacity`.
- **"+" button** → unchanged (keys the currently-displayed pose).

Two friendliness rules so Play shows motion immediately:
- Recording into an **empty** track at tick `T > 0` also seeds a keyframe at tick 0 from the
  current base (start pose) → motion from rest.
- Recording at **tick 0** also syncs the base for that track → rest pose == animation start
  (no jump on Stop), matching the plugin fixture where `position == keyframes.position['0']`.

A red **"● REC"** indicator appears in the transport bar whenever `animTick != null`.

Core helper (in `lib/model/animation.ts`, reused by canvas + panel):

```
recordKeyframeEdit(block, track, absTick, value):
  delay = readAnimation(block)?.delay ?? 0
  kfTick = clampTick(round(absTick) - delay)
  track empty && kfTick != 0  → seed kf@0 from current base value
  keep any existing interpolation at kfTick
  setAnimationKeyframe(block, track, kfTick, value, interp)
  kfTick == 0 → also write value to the block base (position/scale/rotation/opacity)
```

`sampleTrackValue(track, block, tick)` (the current `currentTrackValue`, moved out of
`TimelinePanel` and exported) computes the effective value for partial edits (e.g. X-only).

Canvas record-drag lives in `EditorCanvas`: a new `record-move` drag kind, started in the
Animation-tool branch of `onCanvasPointerDown` when `animTick != null` (otherwise a normal
base move). Start position is the element's **effective** (sampled) local position; each move
computes `start + localDelta` and calls `recordKeyframeEdit(block, "position", animTick, …)`,
inside one `beginEdit/commitEdit`.

### Segment interpolation

Interpolation is stored (unchanged) on the segment's **end** keyframe. UI change only:

- Each track draws a clickable **segment** bar between consecutive keyframes
  (`data-testid="seg-<track>-<toTick>"`).
- Inspector selection is a union: a **keyframe** (shows tick + Delete) or a **segment**
  (shows `t0→t1` + easing Select which writes `interpolation` on the end keyframe).
- The first keyframe has no incoming segment → no easing control (fixes #1).

## Testing

- Unit (`test/model/animation.test.ts` or new): `recordKeyframeEdit` for
  position/scale/rotation/opacity — seeds kf@0, syncs base at tick 0, preserves interpolation.
- UI (`test/ui/timeline.test.tsx`): segment easing select writes to end keyframe; first
  keyframe shows no easing; keyframe delete unchanged. Update the old "select keyframe shows
  interpolation" test to the segment model.
- Browser verification: author a move (drag) + rotation/opacity (fields), Play shows motion;
  segment easing editable, first keyframe has none.

## Out of scope

- Canvas scale/rotate handles inside the Animation tool (size/rotation are authored via
  Properties fields).
- Moving keyframes along the time axis by dragging diamonds.
