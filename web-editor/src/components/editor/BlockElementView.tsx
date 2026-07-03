"use client";

import { CSSProperties, ReactElement } from "react";
import { ITEM_CONTENT_RATIO, RenderElement, TEXT_VISUAL_HEIGHT_RATIO, toCssMatrix } from "@/lib/render";
import { hexToCss } from "@/lib/model";
import { parseMcText } from "@/lib/text";

/** Rounded corner radius is hardcoded 26 px, clamped to half the box (B.6). */
function roundedRadius(el: RenderElement): number {
  return Math.min(26, Math.min(el.width, el.height) / 2);
}

function playerHeadUrl(token: string): string | undefined {
  const m = /^PLAYER_HEAD[:=]?(.*)$/i.exec(token.trim());
  if (!m) return undefined;
  const owner = m[1].trim();
  if (owner === "" || owner.includes("%")) {
    // Dynamic per-viewer head — show a generic Steve head in the preview.
    return "https://mc-heads.net/avatar/MHF_Steve/64";
  }
  return `https://mc-heads.net/avatar/${encodeURIComponent(owner)}/64`;
}

/**
 * In-game, a text element's glyph cell sits at [y + c/8, y + c + c/8] with the
 * cap band (digits/uppercase) spanning [y + c/8, y + c], where c = 0.11667 x h
 * (baseline at y + c, 7/8 x c cap height). Measured on the in-game
 * stats_player reference calibrated on its rounded pills: "25M" caps at
 * virtual [115.2, 129.3] for y=113, h=128.57 (predicted [114.9, 128]); the
 * name confirms within +-1.5px. Silkscreen at lineHeight 1.15 renders its cap
 * top ~= TEXT_CAP_TOP_EM x fontSize below the line-box top (measured in-app),
 * so the line box is shifted up to land the cap at y + c/8.
 */
const TEXT_CAP_TOP_EM = 0.3;
const TEXT_FONT_SIZE_FACTOR = 1.35;

/**
 * Horizontal glyph scale exceeds the vertical cell scale by 1.055 — the same
 * factor the plugin uses for its LEFT/RIGHT entity shift (`applyTextAlignmentOffset`,
 * GSR:1651: LEFT x + w*1.055, RIGHT x − w*1.055). One virtual px per GUI text px
 * is therefore (0.11667*h/8) * 1.055.
 */
const TEXT_ALIGN_SHIFT_FACTOR = 1.055;
/** Default TextDisplay wrap width in GUI px (`readTextWrapLineWidth`, GSR:1609). */
const TEXT_WRAP_DEFAULT = 200;

/**
 * Unicode small capitals (U+1D00 block + IPA/latin-extended strays), as used
 * by the sample pages for labels like `ᴘʟᴀʏᴇʀ:`. The canvas font has no such
 * glyphs, so the browser falls back to a system font with alien metrics.
 * Map them to ASCII lowercase for display: Silkscreen's lowercase forms ARE
 * small caps, which is exactly how Minecraft's font renders these chars.
 * Display-only — the YAML text is never touched.
 */
const SMALL_CAPS: Record<string, string> = {
  "ᴀ": "a", "ʙ": "b", "ᴄ": "c", "ᴅ": "d", "ᴇ": "e",
  "ꜰ": "f", "ɢ": "g", "ʜ": "h", "ɪ": "i", "ᴊ": "j",
  "ᴋ": "k", "ʟ": "l", "ᴍ": "m", "ɴ": "n", "ᴏ": "o",
  "ᴘ": "p", "ǫ": "q", "ʀ": "r", "ꜱ": "s", "ᴛ": "t",
  "ᴜ": "u", "ᴠ": "v", "ᴡ": "w", "ʏ": "y", "ᴢ": "z",
};
const SMALL_CAPS_RE = new RegExp(`[${Object.keys(SMALL_CAPS).join("")}]`, "g");

function toDisplayText(text: string): string {
  return text.replace(SMALL_CAPS_RE, (ch) => SMALL_CAPS[ch]);
}

/**
 * Pictographic icon chars (☄ ★ 🪓 ⌚ ♢ ☀ …) render via the browser's emoji /
 * symbol fallback with arbitrary size and baseline. In-game they are ordinary
 * font glyphs: cap-height, sitting on the text baseline, ~6-8 GUI px wide.
 * Rendering them at 0.72em (≈ the canvas font's cap height) restores the
 * vertical alignment and keeps their advance close to the in-game width.
 */
const ICON_RUN_RE = /([\u2190-\u2BFF\u{1F000}-\u{1FAFF}]\uFE0F?)+/gu;

function splitIconRuns(text: string): { text: string; icon: boolean }[] {
  const out: { text: string; icon: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(ICON_RUN_RE)) {
    const i = m.index!;
    if (i > last) out.push({ text: text.slice(last, i), icon: false });
    out.push({ text: m[0], icon: true });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), icon: false });
  return out;
}

/**
 * In-game horizontal text anchoring (decompile + measured on the in-game
 * stats_display/stats_player/profile references): the TextDisplay entity sits
 * at x + w/2 − w*1.25/160, shifted ±w*1.055 for LEFT/RIGHT; the client lays
 * the text in a `text-wrap`-wide box centered on the entity and justifies
 * lines inside it. So LEFT text starts at entity − wrap/2 (NOT at x — for the
 * plugin-editor default w≈h, wrap=200 that happens to collapse to ≈x, but
 * stats_display's wrap-500 event message starts 296px left of its x; measured
 * in-game left edge 790.1 vs 789.5 predicted). CENTER text centers on the
 * entity; RIGHT mirrors LEFT.
 */
function TextContent({ el, interactive }: { el: RenderElement; interactive?: boolean }): ReactElement {
  const cell = el.height * TEXT_VISUAL_HEIGHT_RATIO;
  const fontSize = Math.max(2, cell * TEXT_FONT_SIZE_FACTOR);
  const capTopShift = cell / 8 - TEXT_CAP_TOP_EM * fontSize;
  const guiPx = (cell / 8) * TEXT_ALIGN_SHIFT_FACTOR;
  const wrapGui = el.textWrap && el.textWrap > 0 ? el.textWrap : TEXT_WRAP_DEFAULT;
  const wrapPx = wrapGui * guiPx;
  const entityX = el.width / 2 - (el.width * 1.25) / 160;
  const spans = parseMcText(el.text ?? el.unicode ?? "");
  const anchor: CSSProperties =
    el.textAlign === "center"
      ? { left: entityX, transform: "translateX(-50%)", textAlign: "center" }
      : el.textAlign === "right"
        ? {
            left: entityX - el.width * TEXT_ALIGN_SHIFT_FACTOR + wrapPx / 2,
            transform: "translateX(-100%)",
            textAlign: "right",
          }
        : {
            left: entityX + el.width * TEXT_ALIGN_SHIFT_FACTOR - wrapPx / 2,
            textAlign: "left",
          };
  return (
    <div
      className="mc-text absolute whitespace-pre"
      style={{
        ...anchor,
        top: capTopShift,
        fontSize,
        lineHeight: 1.15,
        // Escape the shrink-to-fit of the absolutely positioned box so text
        // lays out at its natural width, capped at the in-game wrap width.
        width: "max-content",
        maxWidth: wrapPx,
        whiteSpace: "pre-wrap",
        // In editing mode the glyph block is the click target (the container
        // box lets events pass through — see BlockElementView).
        ...(interactive ? { pointerEvents: "auto" as const } : null),
      }}
    >
      {spans.map((span, i) => {
        const style: CSSProperties = {};
        if (span.gradientTo && span.color) {
          style.background = `linear-gradient(90deg, #${span.color}, #${span.gradientTo})`;
          style.backgroundClip = "text";
          style.WebkitBackgroundClip = "text";
          style.color = "transparent";
        } else {
          style.color = span.color ? `#${span.color}` : `#${el.colorHex ?? "ffffff"}`;
        }
        if (span.bold) style.fontWeight = 700;
        if (span.italic) style.fontStyle = "italic";
        const deco = [
          span.underline ? "underline" : "",
          span.strikethrough ? "line-through" : "",
        ]
          .filter(Boolean)
          .join(" ");
        if (deco) style.textDecoration = deco;
        return (
          <span key={i} style={style} title={span.tooltip}>
            {splitIconRuns(toDisplayText(span.text)).map((seg, j) =>
              seg.icon ? (
                <span key={j} style={{ fontSize: "0.72em" }}>
                  {seg.text}
                </span>
              ) : (
                seg.text
              ),
            )}
          </span>
        );
      })}
    </div>
  );
}

/**
 * Minecraft ItemDisplay renders items noticeably smaller than their virtual
 * box (authors place heads over text without covering it). Approximate with a
 * ~55% content area, horizontally centered but **bottom-anchored**.
 *
 * The plugin shifts item displays up by 0.56×height before the box builder
 * (`GuiServiceRenderSupport.renderResolvedElement`: `var89 -= var54 * 0.56`,
 * applied only to resolved ItemDisplay elements — text/font-glyph images skip
 * it). The net on-screen result, measured against the in-game profile.yml
 * reference, is the item resting with its bottom edge at the box bottom, not
 * centered — a center-anchored head floats ~0.2×h too high.
 *
 * The 0.55 size is measured on the in-game stats_player reference (calibrated
 * on its rounded pills): `PLAYER_HEAD:Xqedii` in a 105.4px box renders 57.7px
 * wide (ratio 0.547), horizontally centered (center 59.65 vs box 59.7) with
 * its chin exactly at the box bottom (83.4 measured = 83.4 box). In-game the
 * 3D head reads ~4px taller at the top (perspective top face) — a 2D avatar
 * cannot show that, so the square 0.55 face extent is the faithful fit.
 * Ground truth is PLAYER_HEAD (a block item, whose skull model is a half-size
 * cube); other items may render differently in-game and are unverified.
 * (ITEM_CONTENT_RATIO lives in render/layout.ts — the selection frame and
 * snapping use the same geometry via itemContentRect.)
 */
function ItemContent({ el, interactive }: { el: RenderElement; interactive?: boolean }): ReactElement {
  const head = el.itemToken ? playerHeadUrl(el.itemToken) : undefined;
  const inner: CSSProperties = {
    position: "absolute",
    left: `${(50 * (1 - ITEM_CONTENT_RATIO)).toFixed(2)}%`,
    bottom: 0,
    width: `${ITEM_CONTENT_RATIO * 100}%`,
    height: `${ITEM_CONTENT_RATIO * 100}%`,
    // In editing mode the rendered item is the click target (the container
    // box lets events pass through — see BlockElementView).
    ...(interactive ? { pointerEvents: "auto" as const } : null),
  };
  if (head) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- canvas preview needs raw pixelated <img>, not next/image
      <img
        src={head}
        alt={el.itemToken ?? "item"}
        style={{ ...inner, imageRendering: "pixelated" }}
        draggable={false}
      />
    );
  }
  return (
    <div
      className="flex items-center justify-center rounded-sm border border-zinc-600 bg-zinc-800/80"
      style={inner}
    >
      <span
        className="overflow-hidden px-1 text-center text-zinc-300"
        style={{ fontSize: Math.max(8, Math.min(14, el.width / 8)) }}
      >
        {el.itemToken}
      </span>
    </div>
  );
}

function ImageContent({ el, images }: { el: RenderElement; images: Record<string, string> }): ReactElement {
  // The in-game +29 X glyph-tile offset lives in the element matrix
  // (IMAGE_VISUAL_OFFSET_X in render/layout.ts), so the content just fills
  // the box and the selection frame sits on the visible art.
  const url = el.imageName ? images[el.imageName] : undefined;
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- workspace images are object URLs; next/image cannot optimize them
      <img
        src={url}
        alt={el.imageName}
        className="h-full w-full"
        style={{ imageRendering: "pixelated" }}
        draggable={false}
      />
    );
  }
  return (
    <div className="flex h-full w-full items-center justify-center border border-dashed border-amber-500/60 bg-amber-500/10">
      <span className="truncate px-1 text-[10px] text-amber-300">{el.imageName ?? "image"}</span>
    </div>
  );
}

export interface BlockElementViewProps {
  el: RenderElement;
  images: Record<string, string>;
  /** Show runtime-hidden elements (hitboxes, opacity 0) as dashed ghosts. */
  showHidden?: boolean;
  /** Enable pointer events (editing mode). Locked blocks stay inert. */
  interactive?: boolean;
}

export function BlockElementView({
  el,
  images,
  showHidden = true,
  interactive = false,
}: BlockElementViewProps) {
  if (el.editorHidden) return null;
  if (el.hidden && !showHidden) return null;

  // A text element's YAML box is a font-size container (glyphs can be far
  // smaller or overflow it on every side) and an ItemDisplay's box is ~2x its
  // rendered item (55%, bottom-anchored). In editing mode those boxes must
  // not swallow clicks meant for elements beneath them, so the container
  // passes events through and the visible content (TextContent's .mc-text /
  // ItemContent's inner) is the click target instead. Ghosts (runtime-hidden)
  // and empty texts keep the box clickable — there is no content to hit.
  const glyphsAreTarget =
    el.type === "text" && !el.hidden && (el.text ?? el.unicode ?? "") !== "";
  const itemIsTarget = el.type !== "text" && el.itemToken !== undefined && !el.hidden;

  const outer: CSSProperties = {
    position: "absolute",
    left: 0,
    top: 0,
    width: el.width,
    height: el.height,
    transform: toCssMatrix(el.matrix),
    transformOrigin: "0 0",
    opacity: el.hidden ? 1 : el.alpha,
    // Locked elements stay clickable (so they can be selected and unlocked);
    // the canvas tools refuse to mutate them.
    pointerEvents: interactive && !glyphsAreTarget && !itemIsTarget ? "auto" : "none",
    cursor: interactive ? (el.locked ? "default" : "pointer") : undefined,
  };

  let content: ReactElement | null = null;
  let ghost = false;
  if (el.hidden) {
    // Runtime-invisible (hitbox / opacity 0): editor ghost outline.
    ghost = true;
  } else if (el.type === "text") {
    content = <TextContent el={el} interactive={interactive && glyphsAreTarget} />;
  } else if (el.type === "image") {
    content = <ImageContent el={el} images={images} />;
  } else if (el.itemToken !== undefined) {
    content = <ItemContent el={el} interactive={interactive && itemIsTarget} />;
  } else {
    const radius = el.rounded ? roundedRadius(el) : 0;
    content = (
      <div
        className="h-full w-full"
        style={{
          backgroundColor: hexToCss(el.colorHex ?? "ffffff", 255),
          borderRadius: radius,
        }}
      />
    );
  }

  const mirror =
    el.mirrorX || el.mirrorY
      ? `scale(${el.mirrorX ? -1 : 1}, ${el.mirrorY ? -1 : 1})`
      : undefined;

  return (
    <div
      data-testid={`el-${el.key}`}
      data-block-key={el.key}
      data-block-type={el.type}
      data-runtime-hidden={el.hidden || undefined}
      style={outer}
    >
      {ghost ? (
        <div className="h-full w-full border border-dashed border-sky-400/40" />
      ) : (
        <div className="h-full w-full" style={mirror ? { transform: mirror } : undefined}>
          {content}
        </div>
      )}
    </div>
  );
}
