"use client";

import {
  PointerEvent as ReactPointerEvent,
  ReactNode,
  WheelEvent as ReactWheelEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

export interface ViewportState {
  zoom: number;
  panX: number;
  panY: number;
}

export interface CanvasViewportProps {
  contentWidth: number;
  contentHeight: number;
  children: ReactNode;
  /** Fired on background click (used to clear selection later). */
  onBackgroundClick?: () => void;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 6;

/**
 * Zoom/pan container: wheel zooms towards the pointer, middle-mouse (or
 * space+left) drag pans. Fits the content on first mount.
 */
export function CanvasViewport({
  contentWidth,
  contentHeight,
  children,
  onBackgroundClick,
}: CanvasViewportProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ViewportState>({ zoom: 0.4, panX: 40, panY: 40 });
  const dragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(
    null,
  );
  const spaceDown = useRef(false);

  // Fit content to the viewport on mount.
  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;
    const fit = () => {
      const rect = outer.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const zoom = Math.min(rect.width / contentWidth, rect.height / contentHeight) * 0.92;
      setView({
        zoom,
        panX: (rect.width - contentWidth * zoom) / 2,
        panY: (rect.height - contentHeight * zoom) / 2,
      });
    };
    fit();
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

  const onWheel = useCallback((e: ReactWheelEvent) => {
    e.preventDefault();
    const outer = outerRef.current;
    if (!outer) return;
    const rect = outer.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    setView((v) => {
      const factor = Math.exp(-e.deltaY * 0.0015);
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
      const scale = zoom / v.zoom;
      return {
        zoom,
        panX: px - (px - v.panX) * scale,
        panY: py - (py - v.panY) * scale,
      };
    });
  }, []);

  const onPointerDown = useCallback((e: ReactPointerEvent) => {
    const panButton = e.button === 1 || (e.button === 0 && spaceDown.current);
    if (!panButton) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setView((v) => {
      dragRef.current = { startX: e.clientX, startY: e.clientY, panX: v.panX, panY: v.panY };
      return v;
    });
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    setView((v) => ({
      ...v,
      panX: drag.panX + (e.clientX - drag.startX),
      panY: drag.panY + (e.clientY - drag.startY),
    }));
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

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
      onClick={(e) => {
        if (e.target === e.currentTarget) onBackgroundClick?.();
      }}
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
