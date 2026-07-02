"use client";

import { CSSProperties, ReactElement } from "react";
import { RenderElement, TEXT_VISUAL_HEIGHT_RATIO, toCssMatrix } from "@/lib/render";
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

function TextContent({ el }: { el: RenderElement }): ReactElement {
  const fontSize = Math.max(2, el.height * TEXT_VISUAL_HEIGHT_RATIO * 1.35);
  const spans = parseMcText(el.text ?? el.unicode ?? "");
  const anchor: CSSProperties =
    el.textAlign === "center"
      ? { left: el.width / 2, transform: "translateX(-50%)", textAlign: "center" }
      : el.textAlign === "right"
        ? { left: el.width, transform: "translateX(-100%)", textAlign: "right" }
        : { left: 0, textAlign: "left" };
  return (
    <div
      className="mc-text absolute top-0 whitespace-pre"
      style={{
        ...anchor,
        fontSize,
        lineHeight: 1.15,
        // Escape the shrink-to-fit of the absolutely positioned box so text
        // lays out at its natural width (wrapped only by text-wrap).
        width: "max-content",
        ...(el.textWrap
          ? { maxWidth: el.textWrap, whiteSpace: "pre-wrap" as const }
          : null),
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
            {span.text}
          </span>
        );
      })}
    </div>
  );
}

/**
 * Minecraft ItemDisplay renders items noticeably smaller than their virtual
 * box (authors place heads over text without covering it). Approximate with
 * a centered ~62% content area.
 */
const ITEM_CONTENT_RATIO = 0.62;

function ItemContent({ el }: { el: RenderElement }): ReactElement {
  const head = el.itemToken ? playerHeadUrl(el.itemToken) : undefined;
  const inner: CSSProperties = {
    position: "absolute",
    left: `${(50 * (1 - ITEM_CONTENT_RATIO)).toFixed(2)}%`,
    top: `${(50 * (1 - ITEM_CONTENT_RATIO)).toFixed(2)}%`,
    width: `${ITEM_CONTENT_RATIO * 100}%`,
    height: `${ITEM_CONTENT_RATIO * 100}%`,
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
    pointerEvents: interactive ? "auto" : "none",
    cursor: interactive ? (el.locked ? "default" : "pointer") : undefined,
  };

  let content: ReactElement | null = null;
  let ghost = false;
  if (el.hidden) {
    // Runtime-invisible (hitbox / opacity 0): editor ghost outline.
    ghost = true;
  } else if (el.type === "text") {
    content = <TextContent el={el} />;
  } else if (el.type === "image") {
    content = <ImageContent el={el} images={images} />;
  } else if (el.itemToken !== undefined) {
    content = <ItemContent el={el} />;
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
