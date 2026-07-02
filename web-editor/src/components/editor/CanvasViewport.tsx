"use client";

import {
  PointerEvent as ReactPointerEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { useEditorStore } from "@/store/editor";

export interface CanvasViewportProps {
  contentWidth: number;
  contentHeight: number;
  children: ReactNode;
  /** Fired on background click (used to clear selection). */
  onBackgroundClick?: () => void;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 6;

// Space-pan state is module-scoped so the canvas tools can suppress block
// drags while a space+drag pan is active (QA-D2).
let spaceHeld = false;

/** Whether the space bar is held (pan mode). */
export function isSpacePanning(): boolean {
  return spaceHeld;
}

/**
 * Zoom/pan container: wheel zooms towards the pointer, middle-mouse (or
 * space+left) drag pans, Zoom tool clicks step in/out. Viewport state lives
 * in the store so tools can convert screen deltas to canvas units.
 */
export function CanvasViewport({
  contentWidth,
  contentHeight,
  children,
  onBackgroundClick,
}: CanvasViewportProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const view = useEditorStore((s) => s.viewport);
  const setViewport = useEditorStore((s) => s.setViewport);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  // Fit content to the viewport on mount.
  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;
    const rect = outer.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const zoom = Math.min(rect.width / contentWidth, rect.height / contentHeight) * 0.92;
    setViewport({
      zoom,
      panX: (rect.width - contentWidth * zoom) / 2,
      panY: (rect.height - contentHeight * zoom) / 2,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentWidth, contentHeight]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceHeld = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceHeld = false;
    };
    // Alt+Tab while holding space must not leave pan mode stuck (QA-D10).
    const blur = () => {
      spaceHeld = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      spaceHeld = false;
    };
  }, []);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const outer = outerRef.current;
      if (!outer) return;
      const rect = outer.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const v = useEditorStore.getState().viewport;
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
      const scale = zoom / v.zoom;
      setViewport({
        zoom,
        panX: px - (px - v.panX) * scale,
        panY: py - (py - v.panY) * scale,
      });
    },
    [setViewport],
  );

  // Native non-passive wheel listener: React's onWheel is passive, so its
  // preventDefault is a no-op and ctrl+wheel fires browser page-zoom (QA-D1).
  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      // Firefox line-mode wheel deltas are in lines, not pixels (≈33px each).
      const deltaY = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomAt(e.clientX, e.clientY, Math.exp(-deltaY * 0.0015));
    };
    outer.addEventListener("wheel", handler, { passive: false });
    return () => outer.removeEventListener("wheel", handler);
  }, [zoomAt]);

  const onPointerDown = useCallback((e: ReactPointerEvent) => {
    const panButton = e.button === 1 || (e.button === 0 && spaceHeld);
    if (!panButton) return;
    e.preventDefault();
    const v = useEditorStore.getState().viewport;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      panX: v.panX,
      panY: v.panY,
      moved: false,
    };
    // Keep the pan alive when the pointer leaves the viewport (QA-D7).
    outerRef.current?.setPointerCapture?.(e.pointerId);
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      setViewport({ panX: drag.panX + dx, panY: drag.panY + dy });
    },
    [setViewport],
  );

  const endDrag = useCallback((e?: ReactPointerEvent) => {
    if (dragRef.current?.moved) suppressClick.current = true;
    dragRef.current = null;
    if (e) {
      try {
        outerRef.current?.releasePointerCapture?.(e.pointerId);
      } catch {
        // capture may already be gone
      }
    }
  }, []);

  const onClick = useCallback(
    (e: ReactMouseEvent) => {
      // Releasing a pan is not a click: no selection clear, no zoom step (QA-D7).
      if (suppressClick.current) {
        suppressClick.current = false;
        return;
      }
      const tool = useEditorStore.getState().tool;
      if (tool === "zoom") {
        zoomAt(e.clientX, e.clientY, e.altKey ? 0.8 : 1.25);
        return;
      }
      if (e.target === e.currentTarget) onBackgroundClick?.();
    },
    [onBackgroundClick, zoomAt],
  );

  const onContextMenu = useCallback(
    (e: ReactMouseEvent) => {
      if (useEditorStore.getState().tool === "zoom") {
        e.preventDefault();
        zoomAt(e.clientX, e.clientY, 0.8);
      }
    },
    [zoomAt],
  );

  return (
    <div
      ref={outerRef}
      data-testid="canvas-viewport"
      className="relative h-full w-full overflow-hidden bg-[#101114] [background-image:radial-gradient(#1c1e24_1px,transparent_1px)] [background-size:24px_24px]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      <div
        className="absolute shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_24px_80px_rgba(0,0,0,0.55)]"
        style={{
          transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`,
          transformOrigin: "0 0",
          width: contentWidth,
          height: contentHeight,
        }}
      >
        {children}
      </div>
      <div className="pointer-events-none absolute bottom-3 right-3 rounded bg-black/50 px-2 py-1 text-xs text-zinc-300">
        {(view.zoom * 100).toFixed(0)}%
      </div>
    </div>
  );
}
