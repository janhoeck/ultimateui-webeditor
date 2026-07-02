"use client";

import {
  PointerEvent as ReactPointerEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  WheelEvent as ReactWheelEvent,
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
  const dragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(
    null,
  );
  const spaceDown = useRef(false);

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
      if (e.code === "Space") spaceDown.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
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

  const onWheel = useCallback(
    (e: ReactWheelEvent) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
    },
    [zoomAt],
  );

  const onPointerDown = useCallback((e: ReactPointerEvent) => {
    const panButton = e.button === 1 || (e.button === 0 && spaceDown.current);
    if (!panButton) return;
    e.preventDefault();
    const v = useEditorStore.getState().viewport;
    dragRef.current = { startX: e.clientX, startY: e.clientY, panX: v.panX, panY: v.panY };
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      setViewport({
        panX: drag.panX + (e.clientX - drag.startX),
        panY: drag.panY + (e.clientY - drag.startY),
      });
    },
    [setViewport],
  );

  const endDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

  const onClick = useCallback(
    (e: ReactMouseEvent) => {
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
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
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
