import { UMap, findEntry, getChild, isMap, uscalar } from "../uiyaml";
import { getPath } from "./paths";
import { BlockModel } from "./block";

/**
 * Rounding presets swap the corner glyph art (B.6). Glyph codepoints are
 * sequential per level, in tl/tr/br/bl order (verified against the plugin's
 * corner defaults and the profile fixture: regular = U+EF60..63).
 */
export const ROUNDING_PRESETS = ["none", "small", "regular", "medium", "large"] as const;

export type RoundingPreset = (typeof ROUNDING_PRESETS)[number];

const GLYPH_BASE: Record<Exclude<RoundingPreset, "none">, number> = {
  small: 0xef64,
  regular: 0xef60,
  medium: 0xef68,
  large: 0xef6c,
};

const CORNERS = ["tl", "tr", "br", "bl"] as const;

function presetGlyph(preset: Exclude<RoundingPreset, "none">, cornerIndex: number): string {
  return String.fromCharCode(GLYPH_BASE[preset] + cornerIndex);
}

/** Detect the preset from the block's corner glyphs (or scalar mode). */
export function readRoundingPreset(block: BlockModel): RoundingPreset {
  const rounding = getChild(block.node, "rounding");
  if (!rounding) return "none";
  if (rounding.t === "scalar") {
    if (rounding.value === false) return "none";
    const mode = String(rounding.value ?? "").toLowerCase();
    // disabled forms mean NO rounding, not the regular preset (QA-C7)
    if (["off", "disabled", "false", "none", "0", "no"].includes(mode)) return "none";
    if (mode === "default" || mode === "normal") return "regular";
    return (ROUNDING_PRESETS as readonly string[]).includes(mode)
      ? (mode as RoundingPreset)
      : "regular";
  }
  const tl = getPath(block.node, "rounding.unicode.tl");
  if (tl?.t === "scalar") {
    const text = String(tl.value ?? "");
    const glyph = text.replace(/^<#[0-9a-fA-F]{6}>/, "").charCodeAt(0);
    for (const preset of Object.keys(GLYPH_BASE) as (keyof typeof GLYPH_BASE)[]) {
      if (glyph === GLYPH_BASE[preset]) return preset;
    }
  }
  return "regular";
}

/**
 * Apply a preset the way the in-game editor saves it: a rounding.unicode map
 * with per-corner `<#bodycolor>` + level glyph. "none" removes rounding.
 */
export function applyRoundingPreset(block: BlockModel, preset: RoundingPreset): void {
  const map = block.node;
  const idx = map.entries.findIndex((e) => String(e.key.value) === "rounding");
  if (preset === "none") {
    if (idx >= 0) map.entries.splice(idx, 1);
    return;
  }
  const color = block.colorHex() ?? "ffffff";
  const unicode: UMap = {
    t: "map",
    entries: CORNERS.map((corner, i) => ({
      key: uscalar(corner, "str"),
      value: uscalar(`<#${color}>${presetGlyph(preset, i)}`, "str"),
    })),
  };
  const rounding: UMap = {
    t: "map",
    entries: [{ key: uscalar("unicode", "str"), value: unicode }],
  };
  if (idx >= 0) {
    const existing = map.entries[idx].value;
    if (isMap(existing)) {
      const unicodeEntry = findEntry(existing, "unicode");
      if (unicodeEntry) {
        unicodeEntry.value = unicode;
        return;
      }
    }
    map.entries[idx].value = rounding;
  } else {
    map.entries.push({ key: uscalar("rounding", "str"), value: rounding });
  }
}
