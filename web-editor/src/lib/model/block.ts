import {
  UMap,
  UNode,
  UScalarValue,
  formatScalarValue,
  getChild,
  isMap,
  isSeq,
  uscalar,
} from "../uiyaml";
import { PlaceholderResolver, resolveNumericValue } from "../expr";
import { getPath, readAliased, readAliasedScalar, removeAliased, setAliased } from "./paths";
import { normalizeHexColor } from "./color";
import { readOpacity } from "./opacity";

/**
 * Renderable block types (isRenderableBlockType GSR:94-96 + isRoundedType
 * GUS:1427-1430). `image` is the compact on-disk form (A.4); unknown types
 * fall back to `block`.
 */
export type BlockType =
  | "block"
  | "item"
  | "text"
  | "hitbox"
  | "rounded"
  | "block_rounded"
  | "image";

const KNOWN_TYPES = new Set<BlockType>([
  "block",
  "item",
  "text",
  "hitbox",
  "rounded",
  "block_rounded",
  "image",
]);

export type HudAlignment = "left" | "center" | "right";

// Alias fallback chains from decompiled-semantics.md A.2 (params.* variants
// are resolved during component expansion, not here).
const PATHS = {
  layer: ["layer", "size.depth", "depth"],
  opacity: ["opacity"],
  color: ["color", "style.color"],
  x: ["position.x", "x"],
  y: ["position.y", "y"],
  width: ["size.width", "width", "scale.width"],
  height: ["size.height", "height", "scale.height"],
  rotation: ["rotation", "rotate"],
  text: ["text"],
  unicode: ["unicode"],
  font: ["font", "style.font", "text.font"],
  textAlign: ["align", "textAlign", "text.align"],
  hudAligned: ["aligned", "position.align", "hudAligned", "hud.aligned", "anchor", "hud.anchor"],
  textWrap: ["text-wrap", "textWrap", "text.wrap"],
  item: ["item", "item.material", "material"],
  image: ["image"],
  id: ["id"],
  name: ["name"],
  visible: ["visible"],
  locked: ["locked"],
} as const;

export class BlockModel {
  constructor(readonly node: UMap) {}

  // -- reading ---------------------------------------------------------------

  raw(paths: readonly string[]): UScalarValue | undefined {
    return readAliased(this.node, paths);
  }

  /**
   * Display text mirroring the file's scalar form (QA-B8): an int scalar
   * `x: 94` displays "94", a float `x: 94.0` displays "94.0", expressions
   * display verbatim. Falls back to the emitter's formatting when the scalar
   * has been edited (no source).
   */
  rawDisplay(paths: readonly string[]): string | undefined {
    const scalar = readAliasedScalar(this.node, paths);
    if (!scalar) return undefined;
    const v = scalar.value;
    if (v === null || v === undefined) return undefined;
    if (typeof v === "string") return v;
    if (typeof v === "boolean") return String(v);
    return scalar.source ?? formatScalarValue(scalar.kind, v);
  }

  type(): BlockType {
    const t = String(this.raw(["type"]) ?? "block").toLowerCase();
    return (KNOWN_TYPES.has(t as BlockType) ? t : "block") as BlockType;
  }

  id(): string | undefined {
    const v = this.raw(PATHS.id);
    return v === undefined ? undefined : String(v);
  }

  name(): string | undefined {
    const v = this.raw(PATHS.name);
    return v === undefined ? undefined : String(v);
  }

  private numeric(
    paths: readonly string[],
    fallback: number,
    resolve?: PlaceholderResolver,
  ): number {
    const raw = this.raw(paths);
    if (raw === undefined || typeof raw === "boolean") return fallback;
    return resolveNumericValue(raw, resolve) ?? fallback;
  }

  xRaw(): UScalarValue | undefined {
    return this.raw(PATHS.x);
  }
  yRaw(): UScalarValue | undefined {
    return this.raw(PATHS.y);
  }
  widthRaw(): UScalarValue | undefined {
    return this.raw(PATHS.width);
  }
  heightRaw(): UScalarValue | undefined {
    return this.raw(PATHS.height);
  }

  x(resolve?: PlaceholderResolver): number {
    return this.numeric(PATHS.x, 0, resolve);
  }
  y(resolve?: PlaceholderResolver): number {
    return this.numeric(PATHS.y, 0, resolve);
  }
  /** Default 20 (GSR:1027-1028). Negative values mean mirroring (A.8-9). */
  width(resolve?: PlaceholderResolver): number {
    return this.numeric(PATHS.width, 20, resolve);
  }
  height(resolve?: PlaceholderResolver): number {
    return this.numeric(PATHS.height, 20, resolve);
  }
  layer(resolve?: PlaceholderResolver): number {
    return this.numeric(PATHS.layer, 0, resolve);
  }
  rotation(resolve?: PlaceholderResolver): number {
    return this.numeric(PATHS.rotation, 0, resolve);
  }

  opacity(): number {
    const raw = this.raw(PATHS.opacity);
    return readOpacity(typeof raw === "boolean" ? undefined : raw ?? undefined);
  }

  colorHex(): string | null {
    const raw = this.raw(PATHS.color);
    if (raw === undefined || typeof raw === "boolean") return null;
    return normalizeHexColor(raw as string | number);
  }

  text(): string | undefined {
    const v = this.raw(PATHS.text);
    return v === undefined ? undefined : String(v);
  }

  unicode(): string | undefined {
    const v = this.raw(PATHS.unicode);
    return v === undefined ? undefined : String(v);
  }

  font(): string | undefined {
    const v = this.raw(PATHS.font);
    return v === undefined ? undefined : String(v);
  }

  /** Text alignment (readTextAlignment GSR:1336-1345), default center. */
  textAlign(): "left" | "center" | "right" {
    const v = String(this.raw(PATHS.textAlign) ?? "").toLowerCase();
    if (v === "left" || v === "start") return "left";
    if (v === "right" || v === "end") return "right";
    return "center";
  }

  /**
   * HUD anchor (readHudAlignment/parseHudAlignment GSR:1348-1385): collapses
   * to horizontal left/center/right; vertical tokens ignored; numeric
   * sentinels 10000=left, 30000=right. Undefined when not set.
   */
  hudAligned(): HudAlignment | undefined {
    const raw = this.raw(PATHS.hudAligned);
    if (raw === undefined) return undefined;
    // numeric sentinels also arrive as quoted strings ('10000') — QA-C7
    const num =
      typeof raw === "number"
        ? raw
        : /^\s*[-+]?\d+\s*$/.test(String(raw))
          ? parseInt(String(raw), 10)
          : undefined;
    if (num !== undefined) {
      if (num === 10000) return "left";
      if (num === 30000) return "right";
      return "center";
    }
    const s = String(raw).toLowerCase().replace(/[-_]/g, " ");
    if (s.includes("left")) return "left";
    if (s.includes("right")) return "right";
    if (s.includes("center") || s.includes("middle")) return "center";
    return "center";
  }

  textWrap(): number | undefined {
    const raw = this.raw(PATHS.textWrap);
    const n = typeof raw === "number" ? raw : undefined;
    return n !== undefined && n > 0 ? n : undefined;
  }

  itemToken(): string | undefined {
    const v = this.raw(PATHS.item);
    return v === undefined ? undefined : String(v);
  }

  imageName(): string | undefined {
    const v = this.raw(PATHS.image);
    return v === undefined ? undefined : String(v);
  }

  visible(): boolean {
    const v = this.raw(PATHS.visible);
    return typeof v === "boolean" ? v : true;
  }

  locked(): boolean {
    const v = this.raw(PATHS.locked);
    return typeof v === "boolean" ? v : false;
  }

  children(): BlockModel[] {
    const node = getChild(this.node, "children");
    if (!isSeq(node)) return [];
    return node.items.filter(isMap).map((m) => new BlockModel(m));
  }

  /** Raw child node access (hover, actions, rounding, ... panels use this). */
  section(path: string): UNode | undefined {
    return getPath(this.node, path);
  }

  // -- writing ---------------------------------------------------------------

  setX(value: number): void {
    setAliased(this.node, PATHS.x, "position.x", value, "float");
  }
  setY(value: number): void {
    setAliased(this.node, PATHS.y, "position.y", value, "float");
  }
  setWidth(value: number): void {
    setAliased(this.node, PATHS.width, "size.width", value, "float");
  }
  setHeight(value: number): void {
    setAliased(this.node, PATHS.height, "size.height", value, "float");
  }
  setLayer(value: number): void {
    setAliased(this.node, PATHS.layer, "layer", value, "float");
  }
  setRotation(value: number): void {
    setAliased(this.node, PATHS.rotation, "rotation", value, "float");
  }
  setOpacity(value255: number): void {
    setAliased(this.node, PATHS.opacity, "opacity", readOpacity(value255), "int");
  }
  setColorHex(hex: string): void {
    const normalized = normalizeHexColor(hex);
    if (!normalized) throw new Error(`Invalid hex color: ${hex}`);
    setAliased(this.node, PATHS.color, "color", normalized, "str");
    // Rounded corner glyphs embed their own <#hex> prefix, which would
    // otherwise override the body color (B.6) — the in-game editor keeps
    // them in sync, so Fill/color edits rewrite the embedded prefixes too.
    const corners = getPath(this.node, "rounding.unicode");
    if (isMap(corners)) {
      for (const entry of corners.entries) {
        if (entry.value.t !== "scalar") continue;
        const text = String(entry.value.value ?? "");
        if (/^<#[0-9a-fA-F]{6}>/.test(text)) {
          entry.value = uscalar(text.replace(/^<#[0-9a-fA-F]{6}>/, `<#${normalized}>`), "str");
        }
      }
    }
  }
  setText(text: string): void {
    setAliased(this.node, PATHS.text, "text", text, "str");
  }
  setId(id: string): void {
    setAliased(this.node, PATHS.id, "id", id, "str");
  }
  setName(name: string): void {
    setAliased(this.node, PATHS.name, "name", name, "str");
  }
  setVisible(v: boolean): void {
    setAliased(this.node, PATHS.visible, "visible", v, "bool");
  }
  setLocked(v: boolean): void {
    setAliased(this.node, PATHS.locked, "locked", v, "bool");
  }
  setFont(font: string): void {
    setAliased(this.node, PATHS.font, "font", font, "str");
  }
  setTextWrap(width: number | undefined): void {
    if (width === undefined || !Number.isFinite(width) || width <= 0) {
      removeAliased(this.node, PATHS.textWrap);
    } else {
      setAliased(this.node, PATHS.textWrap, "text-wrap", Math.round(width), "int");
    }
  }
  setTextAlign(align: "left" | "center" | "right"): void {
    setAliased(this.node, PATHS.textAlign, "align", align, "str");
  }
  setHudAligned(aligned: HudAlignment | undefined): void {
    if (aligned === undefined) {
      removeAliased(this.node, PATHS.hudAligned);
    } else {
      setAliased(this.node, PATHS.hudAligned, "aligned", aligned, "str");
    }
  }
  setItemToken(token: string): void {
    // Empty clears the key — `item: ''` is not a valid token (QA-B7).
    if (token.trim() === "") {
      removeAliased(this.node, PATHS.item);
      return;
    }
    setAliased(this.node, PATHS.item, "item", token, "str");
  }
  setImageName(name: string): void {
    // "None" removes the key instead of writing `image: ''` (QA-B7).
    if (name.trim() === "") {
      removeAliased(this.node, PATHS.image);
      return;
    }
    setAliased(this.node, PATHS.image, "image", name, "str");
  }

  /** Remove a dotted-path entry when it is an empty map (dangling container). */
  private pruneEmptyMap(path: string): void {
    const segs = path.split(".");
    let cur: UNode | undefined = this.node;
    for (let i = 0; i < segs.length - 1; i++) {
      if (!isMap(cur)) return;
      cur = getChild(cur, segs[i]);
    }
    if (!isMap(cur)) return;
    const idx = cur.entries.findIndex((e) => String(e.key.value) === segs[segs.length - 1]);
    if (idx >= 0) {
      const v = cur.entries[idx].value;
      if (v.t === "map" && v.entries.length === 0) cur.entries.splice(idx, 1);
    }
  }

  /** hover.color / hover.effect / hover.image (PSM:2511-2530, EA:1191). */
  hoverValue(key: "color" | "effect" | "image"): string | undefined {
    const v = readAliased(this.node, [`hover.${key}`, `style.hover.${key}`]);
    return v == null ? undefined : String(v);
  }

  setHoverValue(key: "color" | "effect" | "image", value: string | undefined): void {
    if (value === undefined || value === "") {
      removeAliased(this.node, [`hover.${key}`, `style.hover.${key}`]);
      // drop emptied hover containers in both spellings (QA-B7:
      // a dangling `style:\n  hover: {}` must not survive)
      this.pruneEmptyMap("hover");
      this.pruneEmptyMap("style.hover");
      this.pruneEmptyMap("style");
      return;
    }
    setAliased(this.node, [`hover.${key}`, `style.hover.${key}`], `hover.${key}`, value, "str");
  }

  /**
   * Write a numeric field from user text: plain numbers become float/int
   * scalars, anything else (expressions, placeholders) is stored verbatim
   * as a string — exactly what the plugin tolerates. When the file's scalar
   * is an int and the new value is integral, the int kind is preserved so
   * edits don't rewrite `x: 94` as `x: 95.0` (QA-B8).
   */
  private setRaw(
    paths: readonly string[],
    canonical: string,
    raw: string | number,
    numberKind: "float" | "int",
  ): void {
    const existing = readAliasedScalar(this.node, paths);
    const kindFor = (n: number): "float" | "int" =>
      existing?.kind === "int" && Number.isInteger(n) ? "int" : numberKind;
    if (typeof raw === "number") {
      setAliased(this.node, paths, canonical, raw, kindFor(raw));
      return;
    }
    const text = raw.trim();
    if (/^[-+]?[0-9]+(?:\.[0-9]+)?$/.test(text)) {
      const n = parseFloat(text);
      // an explicit decimal point in the input requests float styling
      setAliased(this.node, paths, canonical, n, text.includes(".") ? numberKind : kindFor(n));
    } else {
      setAliased(this.node, paths, canonical, text, "str");
    }
  }

  setXRaw(raw: string | number): void {
    this.setRaw(PATHS.x, "position.x", raw, "float");
  }
  setYRaw(raw: string | number): void {
    this.setRaw(PATHS.y, "position.y", raw, "float");
  }
  setWidthRaw(raw: string | number): void {
    this.setRaw(PATHS.width, "size.width", raw, "float");
  }
  setHeightRaw(raw: string | number): void {
    this.setRaw(PATHS.height, "size.height", raw, "float");
  }
  setLayerRaw(raw: string | number): void {
    this.setRaw(PATHS.layer, "layer", raw, "float");
  }
  setRotationRaw(raw: string | number): void {
    this.setRaw(PATHS.rotation, "rotation", raw, "float");
  }
}

/**
 * Compute a moved/resized coordinate without destroying raw expressions
 * (QA-A7): numeric raws move numerically (`base + delta`, rounded); strings
 * that are not plain numbers (expressions like `548.0-65`, `%papi%` forms)
 * get `+n`/`-n` appended so the plugin's runtime math is preserved instead
 * of being flattened to a literal.
 */
export function offsetRawCoord(
  raw: UScalarValue | undefined,
  base: number,
  delta: number,
): string | number {
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!/^[-+]?[0-9]+(?:\.[0-9]+)?$/.test(text)) {
      const d = Math.round(delta);
      if (d === 0) return text;
      return d > 0 ? `${text}+${d}` : `${text}${d}`;
    }
  }
  return Math.round(base + delta);
}

/** Build a new block map with the plugin's canonical field order. */
export function createBlockNode(type: BlockType, layer: number): UMap {
  const entries = (pairs: [string, UScalarValue, "str" | "int" | "float" | "bool"][]) =>
    pairs.map(([k, v, kind]) => ({
      key: uscalar(k, "str"),
      value: uscalar(v, kind),
    }));
  const base: UMap = { t: "map", entries: [] };
  const defaultNames: Record<string, string> = {
    block: "Block",
    rounded: "Block",
    block_rounded: "Block",
    text: "Enter text",
    image: "Image",
    item: "Item",
    hitbox: "Hitbox",
  };
  base.entries.push(
    ...entries([
      ["type", type === "item" ? "block" : type, "str"],
      ["id", type === "item" ? "item" : type === "image" ? "img" : type, "str"],
      ["name", defaultNames[type] ?? "Block", "str"],
      ["layer", layer, "float"],
      ["opacity", type === "image" ? 0 : 255, "int"],
      ["color", type === "text" || type === "image" ? "ffffff" : "8f8f8f", "str"],
    ]),
  );
  if (type === "text") {
    base.entries.push(
      ...entries([
        ["font", "default", "str"],
        ["align", "center", "str"],
        ["text", "New text", "str"],
      ]),
    );
  }
  if (type === "item") {
    base.entries.push(...entries([["item", "DIAMOND", "str"]]));
  }
  if (type === "image") {
    base.entries.push(...entries([["align", "left", "str"]]));
  }
  const model = new BlockModel(base);
  model.setX(910);
  model.setY(490);
  model.setWidth(type === "text" ? 125 : 100);
  model.setHeight(type === "text" ? 900 / 7 : 100);
  model.setVisible(true);
  model.setLocked(false);
  return base;
}
