"use client";

import { useMemo } from "react";
import { PageModel } from "@/lib/model";
import { flattenPage } from "@/lib/render";
import { BlockElementView } from "./BlockElementView";

export interface PageCanvasProps {
  page: PageModel;
  images: Record<string, string>;
  mode: "gui" | "hud";
  /** Bump to recompute layout after in-place document mutations. */
  version?: number;
  showHidden?: boolean;
  /** Enable pointer events on elements (editing mode). */
  interactive?: boolean;
  /** Animation preview playhead (ticks). */
  animTick?: number;
  /** Component templates for expansion (render-only). */
  components?: Record<string, string>;
  /** Sample values for %placeholder% substitution in numeric fields. */
  placeholderValues?: Record<string, string>;
  /**
   * Optional HUD reference backdrop (editor aid): a faint image drawn behind
   * the blocks so the user can position UI around the real hotbar.
   */
  reference?: { url: string; opacity: number };
}

function CursorOverlay({ x, y }: { x: number; y: number }) {
  return (
    <svg
      data-testid="cursor-overlay"
      className="pointer-events-none absolute"
      style={{ left: x - 8, top: y - 8, zIndex: 10000 }}
      width={24}
      height={24}
      viewBox="0 0 24 24"
    >
      <path
        d="M4 2 L4 18 L8.5 14.5 L11 21 L14 20 L11.5 13.5 L17 13 Z"
        fill="#ffffff"
        stroke="#000000"
        strokeWidth="1.4"
      />
    </svg>
  );
}

/**
 * The virtual screen (default 1920x1080): renders every block in layer order.
 * Pure presentation — pan/zoom lives in CanvasViewport, editing tools overlay
 * on top of this component.
 */
export function PageCanvas({
  page,
  images,
  mode,
  version,
  showHidden,
  interactive,
  animTick,
  components,
  placeholderValues,
  reference,
}: PageCanvasProps) {
  const screen = page.screen();
  const elements = useMemo(
    () =>
      flattenPage(
        page,
        placeholderValues ? (name) => placeholderValues[name] : undefined,
        animTick,
        components,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, version, animTick, components, placeholderValues],
  );
  return (
    <div
      data-testid="page-canvas"
      className="relative overflow-hidden"
      style={{
        width: screen.width,
        height: screen.height,
        background:
          "radial-gradient(120% 120% at 50% 40%, #3b4252 0%, #23272e 55%, #16181d 100%)",
      }}
    >
      {/* HUD reference backdrop: first child so it sits over the gradient but
          behind every block. Anchored bottom-center so the hotbar stays put
          even if the screen size differs from the image's 1920x1080. */}
      {reference && (
        <div
          data-testid="hud-reference"
          aria-hidden
          className="absolute inset-0"
          style={{
            pointerEvents: "none",
            backgroundImage: `url(${reference.url})`,
            backgroundSize: "cover",
            backgroundPosition: "center bottom",
            backgroundRepeat: "no-repeat",
            opacity: reference.opacity,
          }}
        />
      )}
      {elements.map((el) => (
        <BlockElementView
          key={el.key}
          el={el}
          images={images}
          showHidden={showHidden}
          interactive={interactive}
        />
      ))}
      {mode === "gui" && (
        // cursor rest position includes the vertical offset (default +20,
        // spec CS:273 - QA-C7)
        <CursorOverlay
          x={screen.width / 2 + screen.offsetX}
          y={screen.height / 2 + screen.offsetY}
        />
      )}
    </div>
  );
}
