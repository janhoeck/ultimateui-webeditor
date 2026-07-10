/**
 * editor_animation keyframe model (decompiled-semantics.md A.6).
 *
 * Serialization rules (lossless):
 * - container key "keyframes", exactly 4 tracks: position/scale/rotation/opacity
 * - time keys are integer-tick STRINGS (quoted on emit), clamped 0..400
 * - `interpolation: linear` is never emitted (absence == linear)
 * - rotation/opacity keep their bare-scalar form for linear keyframes and
 *   upgrade to {value, interpolation} only when non-linear
 * - scale keeps the redundant offsetX/offsetY (== x/y) pairs
 * - opacity values clamp 5..255; delay is integer ticks (sibling of keyframes)
 */

import {
  UMap,
  UMapEntry,
  UNode,
  findEntry,
  getChild,
  isMap,
  isScalar,
  uscalar,
} from "../uiyaml";
import { BlockModel } from "./block";

export const INTERPOLATIONS = [
  "linear",
  "smooth",
  "ease-in",
  "ease-out",
  "bezier",
  "bounce",
  "bounce-in",
  "bounce-out",
  "back",
  "back-in",
  "back-out",
] as const;

export type Interpolation = (typeof INTERPOLATIONS)[number];

/** Alias table from AnimationTimelineOperationsManager:1804-1820. */
export function normalizeInterpolation(raw: string): Interpolation {
  const t = raw.trim().toLowerCase();
  if (["ease-in-out", "easeinout", "ease-out-in", "easeoutin"].includes(t)) return "smooth";
  if (["easein", "smooth-in", "smoothin"].includes(t)) return "ease-in";
  if (["easeout", "smooth-out", "smoothout"].includes(t)) return "ease-out";
  if (t === "bouncein") return "bounce-in";
  if (t === "bounceout") return "bounce-out";
  if (t === "backin") return "back-in";
  if (t === "backout") return "back-out";
  return (INTERPOLATIONS as readonly string[]).includes(t) ? (t as Interpolation) : "linear";
}

export const ANIMATION_TRACKS = ["position", "scale", "rotation", "opacity"] as const;

export type TrackName = (typeof ANIMATION_TRACKS)[number];

export interface PositionKeyValue {
  x: number;
  y: number;
  /** Plugin's additive offsets — preserved on read/rewrite (QA-B10). */
  addx?: number;
  addy?: number;
}

export interface ScaleKeyValue {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export type KeyframeValue = PositionKeyValue | ScaleKeyValue | number;

export interface Keyframe {
  tick: number;
  value: KeyframeValue;
  /** Omitted == linear. */
  interpolation?: Exclude<Interpolation, "linear">;
}

export interface BlockAnimation {
  delay: number;
  tracks: Record<TrackName, Keyframe[]>;
}

const MAX_TICK = 400;

function clampTick(tick: number): number {
  return Math.max(0, Math.min(MAX_TICK, Math.round(tick)));
}

function clampOpacityValue(v: number): number {
  return Math.max(5, Math.min(255, Math.round(v)));
}

function scalarNumber(node: UNode | undefined, fallback = 0): number {
  if (node && isScalar(node) && typeof node.value === "number") return node.value;
  if (node && isScalar(node) && typeof node.value === "string") {
    const n = parseFloat(node.value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

/** delay accepts "10t"/"500ms"/"2s" strings on read (EA:3426-3466). */
function parseDelay(node: UNode | undefined): number {
  if (!node || !isScalar(node) || node.value == null) return 0;
  if (typeof node.value === "number") return Math.max(0, Math.round(node.value));
  const text = String(node.value).trim().toLowerCase();
  const m = /^([0-9.]+)\s*(t|ticks?|ms|s)?$/.exec(text);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return 0;
  const unit = m[2] ?? "t";
  if (unit === "ms") return Math.max(0, Math.round(n / 50));
  if (unit === "s") return Math.max(0, Math.round(n * 20));
  return Math.max(0, Math.round(n));
}

function readKeyframe(track: TrackName, tick: number, node: UNode): Keyframe | undefined {
  let interpolation: Interpolation = "linear";
  let value: KeyframeValue;
  if (isMap(node)) {
    const interpNode = getChild(node, "interpolation");
    if (interpNode && isScalar(interpNode) && interpNode.value != null) {
      interpolation = normalizeInterpolation(String(interpNode.value));
    }
    if (track === "position") {
      const pos: PositionKeyValue = {
        x: scalarNumber(getChild(node, "x")),
        y: scalarNumber(getChild(node, "y")),
      };
      if (getChild(node, "addx") !== undefined) pos.addx = scalarNumber(getChild(node, "addx"));
      if (getChild(node, "addy") !== undefined) pos.addy = scalarNumber(getChild(node, "addy"));
      value = pos;
    } else if (track === "scale") {
      value = {
        offsetX: scalarNumber(getChild(node, "offsetX") ?? getChild(node, "x")),
        offsetY: scalarNumber(getChild(node, "offsetY") ?? getChild(node, "y")),
        width: scalarNumber(getChild(node, "width")),
        height: scalarNumber(getChild(node, "height")),
      };
    } else {
      // A missing opacity value means the plugin default 255 — not 0, which
      // would clamp to the invisible floor 5 (QA-C7).
      value = scalarNumber(getChild(node, "value"), track === "opacity" ? 255 : 0);
      if (track === "opacity") value = clampOpacityValue(value);
    }
  } else if (isScalar(node)) {
    if (track === "position" || track === "scale") return undefined;
    value = scalarNumber(node);
    if (track === "opacity") value = clampOpacityValue(value);
  } else {
    return undefined;
  }
  const kf: Keyframe = { tick, value };
  if (interpolation !== "linear") kf.interpolation = interpolation;
  return kf;
}

export function readAnimation(block: BlockModel): BlockAnimation | undefined {
  const anim = getChild(block.node, "editor_animation");
  if (!isMap(anim)) return undefined;
  const tracks: Record<TrackName, Keyframe[]> = {
    position: [],
    scale: [],
    rotation: [],
    opacity: [],
  };
  const keyframes = getChild(anim, "keyframes");
  let any = false;
  if (isMap(keyframes)) {
    for (const track of ANIMATION_TRACKS) {
      const trackNode = getChild(keyframes, track);
      if (!isMap(trackNode)) continue;
      for (const entry of trackNode.entries) {
        const tickText = String(entry.key.value ?? "");
        const tickNum = parseFloat(tickText);
        if (!Number.isFinite(tickNum)) continue;
        const kf = readKeyframe(track, clampTick(tickNum), entry.value);
        if (kf) {
          tracks[track].push(kf);
          any = true;
        }
      }
      tracks[track].sort((a, b) => a.tick - b.tick);
    }
  }
  if (!any) return undefined;
  return { delay: parseDelay(getChild(anim, "delay")), tracks };
}

// ---------------------------------------------------------------------------
// Writing

function ensureMapChild(map: UMap, key: string, atStart = false): UMap {
  const existing = findEntry(map, key);
  if (existing && isMap(existing.value)) return existing.value;
  const created: UMap = { t: "map", entries: [] };
  if (existing) {
    existing.value = created;
  } else {
    const entry: UMapEntry = { key: uscalar(key, "str"), value: created };
    if (atStart) map.entries.unshift(entry);
    else map.entries.push(entry);
  }
  return created;
}

function keyframeNode(
  track: TrackName,
  value: KeyframeValue,
  interpolation: Interpolation,
): UNode {
  const linear = interpolation === "linear";
  if (track === "position") {
    const v = value as PositionKeyValue;
    const map: UMap = {
      t: "map",
      entries: [
        { key: uscalar("x", "str"), value: uscalar(v.x, "float") },
        { key: uscalar("y", "str"), value: uscalar(v.y, "float") },
      ],
    };
    if (v.addx !== undefined)
      map.entries.push({ key: uscalar("addx", "str"), value: uscalar(v.addx, "float") });
    if (v.addy !== undefined)
      map.entries.push({ key: uscalar("addy", "str"), value: uscalar(v.addy, "float") });
    if (!linear)
      map.entries.push({
        key: uscalar("interpolation", "str"),
        value: uscalar(interpolation, "str"),
      });
    return map;
  }
  if (track === "scale") {
    const v = value as ScaleKeyValue;
    const map: UMap = {
      t: "map",
      entries: [
        { key: uscalar("offsetX", "str"), value: uscalar(v.offsetX, "float") },
        { key: uscalar("offsetY", "str"), value: uscalar(v.offsetY, "float") },
        { key: uscalar("x", "str"), value: uscalar(v.offsetX, "float") },
        { key: uscalar("y", "str"), value: uscalar(v.offsetY, "float") },
        { key: uscalar("width", "str"), value: uscalar(v.width, "float") },
        { key: uscalar("height", "str"), value: uscalar(v.height, "float") },
      ],
    };
    if (!linear)
      map.entries.push({
        key: uscalar("interpolation", "str"),
        value: uscalar(interpolation, "str"),
      });
    return map;
  }
  if (track === "opacity") {
    const v = clampOpacityValue(value as number);
    if (linear) return uscalar(v, "int");
    return {
      t: "map",
      entries: [
        { key: uscalar("value", "str"), value: uscalar(v, "int") },
        { key: uscalar("interpolation", "str"), value: uscalar(interpolation, "str") },
      ],
    };
  }
  // rotation
  const v = value as number;
  if (linear) return uscalar(v, "float");
  return {
    t: "map",
    entries: [
      { key: uscalar("value", "str"), value: uscalar(v, "float") },
      { key: uscalar("interpolation", "str"), value: uscalar(interpolation, "str") },
    ],
  };
}

export function setAnimationKeyframe(
  block: BlockModel,
  track: TrackName,
  tick: number,
  value: KeyframeValue,
  interpolation: Interpolation = "linear",
): void {
  const clamped = clampTick(tick);
  const anim = ensureMapChild(block.node, "editor_animation");
  const keyframes = ensureMapChild(anim, "keyframes");
  const trackMap = ensureMapChild(keyframes, track);
  const node = keyframeNode(track, value, normalizeInterpolation(interpolation));
  const key = String(clamped);
  // Match ticks numerically ('7.0' == 7, '450' == 400) and keep the original
  // key node — string matching would insert a duplicate entry (QA-B3).
  const existing = trackMap.entries.find(
    (e) => clampTick(parseFloat(String(e.key.value))) === clamped,
  );
  if (existing) {
    existing.value = node;
    return;
  }
  // insert keeping ticks sorted
  const index = trackMap.entries.findIndex(
    (e) => parseFloat(String(e.key.value)) > clamped,
  );
  const entry: UMapEntry = { key: uscalar(key, "str"), value: node };
  if (index < 0) trackMap.entries.push(entry);
  else trackMap.entries.splice(index, 0, entry);
}

export function removeAnimationKeyframe(
  block: BlockModel,
  track: TrackName,
  tick: number,
): void {
  const anim = getChild(block.node, "editor_animation");
  if (!isMap(anim)) return;
  const keyframes = getChild(anim, "keyframes");
  if (!isMap(keyframes)) return;
  const trackNode = getChild(keyframes, track);
  if (!isMap(trackNode)) return;
  // Numeric matching (QA-B3): the UI addresses keyframes by their CLAMPED
  // tick, so a hand-authored '450' key (read as tick 400) is deletable; all
  // entries clamping to the same tick are duplicates of one keyframe.
  const target = clampTick(tick);
  let removed = false;
  for (let i = trackNode.entries.length - 1; i >= 0; i--) {
    if (clampTick(parseFloat(String(trackNode.entries[i].key.value))) === target) {
      trackNode.entries.splice(i, 1);
      removed = true;
    }
  }
  if (!removed) return;
  // Prune conservatively (QA-B3): drop the emptied track map, then the
  // keyframes container once it is empty — but keep `delay` and unknown
  // sibling keys; only an entirely empty editor_animation goes away.
  if (trackNode.entries.length === 0) {
    const tIdx = keyframes.entries.findIndex((e) => String(e.key.value) === track);
    if (tIdx >= 0) keyframes.entries.splice(tIdx, 1);
  }
  if (keyframes.entries.length === 0) {
    const kIdx = anim.entries.findIndex((e) => String(e.key.value) === "keyframes");
    if (kIdx >= 0) anim.entries.splice(kIdx, 1);
  }
  if (anim.entries.length === 0) {
    const animIdx = block.node.entries.findIndex(
      (e) => String(e.key.value) === "editor_animation",
    );
    if (animIdx >= 0) block.node.entries.splice(animIdx, 1);
  }
}

export function setAnimationDelay(block: BlockModel, delayTicks: number): void {
  const anim = getChild(block.node, "editor_animation");
  if (!isMap(anim)) return;
  const clamped = Math.max(0, Math.round(delayTicks));
  const existing = findEntry(anim, "delay");
  if (clamped === 0) {
    if (existing) {
      const idx = anim.entries.indexOf(existing);
      anim.entries.splice(idx, 1);
    }
    return;
  }
  if (existing) {
    existing.value = uscalar(clamped, "int");
  } else {
    anim.entries.unshift({ key: uscalar("delay", "str"), value: uscalar(clamped, "int") });
  }
}

// ---------------------------------------------------------------------------
// Sampling (preview playback)

import { applyEasing } from "../render/easing";

export interface AnimationSample {
  x?: number;
  y?: number;
  offsetX?: number;
  offsetY?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
}

function segment(keyframes: Keyframe[], t: number): { from: Keyframe; to: Keyframe; u: number } {
  const first = keyframes[0];
  const last = keyframes[keyframes.length - 1];
  if (t <= first.tick) return { from: first, to: first, u: 0 };
  if (t >= last.tick) return { from: last, to: last, u: 1 };
  for (let i = 1; i < keyframes.length; i++) {
    if (t <= keyframes[i].tick) {
      const from = keyframes[i - 1];
      const to = keyframes[i];
      const span = to.tick - from.tick;
      const u = span === 0 ? 1 : (t - from.tick) / span;
      return { from, to, u: applyEasing(to.interpolation ?? "linear", u) };
    }
  }
  return { from: last, to: last, u: 1 };
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

/** Sample all tracks at an absolute timeline tick (delay-aware). */
export function sampleAnimation(anim: BlockAnimation, tick: number): AnimationSample {
  const t = Math.max(0, tick - anim.delay);
  const out: AnimationSample = {};
  const pos = anim.tracks.position;
  if (pos.length > 0) {
    const { from, to, u } = segment(pos, t);
    const a = from.value as PositionKeyValue;
    const b = to.value as PositionKeyValue;
    out.x = lerp(a.x, b.x, u);
    out.y = lerp(a.y, b.y, u);
  }
  const scale = anim.tracks.scale;
  if (scale.length > 0) {
    const { from, to, u } = segment(scale, t);
    const a = from.value as ScaleKeyValue;
    const b = to.value as ScaleKeyValue;
    out.offsetX = lerp(a.offsetX, b.offsetX, u);
    out.offsetY = lerp(a.offsetY, b.offsetY, u);
    out.width = lerp(a.width, b.width, u);
    out.height = lerp(a.height, b.height, u);
  }
  const rot = anim.tracks.rotation;
  if (rot.length > 0) {
    const { from, to, u } = segment(rot, t);
    out.rotation = lerp(from.value as number, to.value as number, u);
  }
  const opacity = anim.tracks.opacity;
  if (opacity.length > 0) {
    const { from, to, u } = segment(opacity, t);
    out.opacity = Math.round(lerp(from.value as number, to.value as number, u));
  }
  return out;
}

/** The last keyframe tick across all tracks (for timeline length / loop). */
export function animationEndTick(anim: BlockAnimation): number {
  let end = 0;
  for (const track of ANIMATION_TRACKS) {
    for (const kf of anim.tracks[track]) end = Math.max(end, kf.tick + anim.delay);
  }
  return end;
}

// ---------------------------------------------------------------------------
// Authoring (record mode)

/**
 * The effective value of a track for `block` at an absolute playhead tick: the
 * sampled animation value when the track has keyframes, otherwise the element's
 * live base value. This is what "Add keyframe" and record-mode edits read as
 * their starting point (a partial edit — e.g. X only — keeps the other axis).
 */
export function sampleTrackValue(
  track: TrackName,
  block: BlockModel,
  tick: number,
): KeyframeValue {
  const anim = readAnimation(block);
  const sample = anim ? sampleAnimation(anim, tick) : undefined;
  switch (track) {
    case "position":
      return { x: sample?.x ?? block.x(), y: sample?.y ?? block.y() };
    case "scale":
      return {
        offsetX: sample?.offsetX ?? 0,
        offsetY: sample?.offsetY ?? 0,
        width: sample?.width ?? Math.abs(block.width()),
        height: sample?.height ?? Math.abs(block.height()),
      };
    case "rotation":
      return sample?.rotation ?? block.rotation();
    case "opacity":
      return sample?.opacity ?? Math.max(5, block.opacity());
  }
}

/** The element's base (rest-pose) value for a track, ignoring any animation. */
function baseTrackValue(track: TrackName, block: BlockModel): KeyframeValue {
  switch (track) {
    case "position":
      return { x: block.x(), y: block.y() };
    case "scale":
      return {
        offsetX: 0,
        offsetY: 0,
        width: Math.abs(block.width()),
        height: Math.abs(block.height()),
      };
    case "rotation":
      return block.rotation();
    case "opacity":
      return Math.max(5, block.opacity());
  }
}

/** Write a track value onto the element's base transform (rest pose). */
export function setBaseTrackValue(track: TrackName, block: BlockModel, value: KeyframeValue): void {
  switch (track) {
    case "position": {
      const v = value as PositionKeyValue;
      block.setX(v.x);
      block.setY(v.y);
      break;
    }
    case "scale": {
      const v = value as ScaleKeyValue;
      block.setWidth(v.width);
      block.setHeight(v.height);
      break;
    }
    case "rotation":
      block.setRotation(value as number);
      break;
    case "opacity":
      block.setOpacity(value as number);
      break;
  }
}

/**
 * Record an element edit as a keyframe at the current playhead (record mode).
 *
 * `absTick` is the absolute timeline tick (playhead); the keyframe key is
 * delay-relative. Two conveniences make a freshly-authored animation actually
 * move when played:
 *   - recording the FIRST keyframe of a track at a tick > 0 also seeds a start
 *     keyframe at tick 0 from the current rest pose, so there is a from → to;
 *   - recording at tick 0 also syncs the element base, so the resting pose
 *     equals the animation start (no jump on Stop), matching the plugin where
 *     `position` mirrors `keyframes.position['0']`.
 * An existing keyframe's interpolation is preserved when it is overwritten.
 */
export function recordKeyframeEdit(
  block: BlockModel,
  track: TrackName,
  absTick: number,
  value: KeyframeValue,
): void {
  const anim = readAnimation(block);
  const delay = anim?.delay ?? 0;
  const kfTick = clampTick(Math.round(absTick) - delay);
  const trackKfs = anim?.tracks[track] ?? [];
  if (trackKfs.length === 0 && kfTick !== 0) {
    setAnimationKeyframe(block, track, 0, baseTrackValue(track, block), "linear");
  }
  const existing = trackKfs.find((k) => k.tick === kfTick);
  setAnimationKeyframe(block, track, kfTick, value, existing?.interpolation ?? "linear");
  if (kfTick === 0) setBaseTrackValue(track, block, value);
}
