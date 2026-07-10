"use client";

import {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BlockType,
  PositionKeyValue,
  offsetRawCoord,
  recordKeyframeEdit,
  sampleTrackValue,
} from "@/lib/model";
import { UScalarValue } from "@/lib/uiyaml";
import {
  RenderElement,
  SnapRect,
  applyMatrix,
  applyMatrixVector,
  computeSnap,
  flattenPage,
  invertMatrix,
  itemContentRect,
  snapLengthToGrid,
  snapMoveToGrid,
  snapToGridLine,
  toCssMatrix,
} from "@/lib/render";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { isEditableEventTarget } from "@/lib/utils";
import { useActivePage, useEditorStore } from "@/store/editor";
import { isSpacePanning } from "./CanvasViewport";
import { PageCanvas } from "./PageCanvas";

interface DragState {
  kind: "move";
  startClientX: number;
  startClientY: number;
  moved: boolean;
  blocks: {
    key: string;
    startX: number;
    startY: number;
    /** Raw x/y at drag start — expressions must be offset, not overwritten (QA-A7). */
    startXRaw: UScalarValue | undefined;
    startYRaw: UScalarValue | undefined;
    touchedX: boolean;
    touchedY: boolean;
    /** Inverse of the parent linear transform (screen delta -> local delta). */
    invParent: ReturnType<typeof invertMatrix>;
    worldRect: SnapRect;
  }[];
}

interface ScaleDrag {
  kind: "scale";
  key: string;
  handle: string; // "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w"
  startX: number;
  startY: number;
  /** Magnitudes; the sign (mirroring, spec A.8-9) is kept separately (QA-D4). */
  startW: number;
  startH: number;
  signW: 1 | -1;
  signH: 1 | -1;
  startXRaw: UScalarValue | undefined;
  startYRaw: UScalarValue | undefined;
  startWRaw: UScalarValue | undefined;
  startHRaw: UScalarValue | undefined;
  touchedW: boolean;
  touchedH: boolean;
  startClientX: number;
  startClientY: number;
  invMatrix: ReturnType<typeof invertMatrix>;
  moved: boolean;
  /** World-space box origin + axis-alignment at drag start (grid resize). */
  worldLeft: number;
  worldTop: number;
  axisAligned: boolean;
}

/**
 * Record-mode drag (Animation tool, playhead active): moving the element writes
 * a position keyframe at the playhead tick instead of the resting base pose.
 */
interface RecordMoveDrag {
  kind: "record-move";
  key: string;
  startClientX: number;
  startClientY: number;
  /** Effective element-local position at the playhead when the drag began. */
  startX: number;
  startY: number;
  /** Inverse of the parent linear transform (screen delta -> local delta). */
  invParent: ReturnType<typeof invertMatrix>;
  /** Absolute playhead tick the drag records into. */
  tick: number;
  moved: boolean;
}

/** Element-local rect (pre-transform), same space the box (0,0,w,h) lives in. */
interface LocalRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Local visual rect of an ItemDisplay's rendered content (55% of the box,
 * bottom-anchored), or undefined for everything else. Text glyph rects are
 * DOM-measured instead (textRects) — this covers the analytic case.
 */
function itemRectOf(el: RenderElement): LocalRect | undefined {
  return el.itemToken !== undefined ? itemContentRect(el) : undefined;
}

/**
 * World-space axis-aligned bounding rect of an element (for snapping). `rect`
 * overrides the element box with a local visual rect (text glyph blocks,
 * item content).
 */
function worldRect(el: RenderElement, rect?: LocalRect): SnapRect {
  const r = rect ?? { x: 0, y: 0, w: el.width, h: el.height };
  const corners = [
    applyMatrix(el.matrix, r.x, r.y),
    applyMatrix(el.matrix, r.x + r.w, r.y),
    applyMatrix(el.matrix, r.x, r.y + r.h),
    applyMatrix(el.matrix, r.x + r.w, r.y + r.h),
  ];
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

const SNAP_THRESHOLD = 8;

/** Path key of the copy duplicateBlockByKey just appended (QA-D6). */
function appendedCopyKey(
  page: NonNullable<ReturnType<typeof useActivePage>>,
  sourceKey: string,
): string {
  const dot = sourceKey.lastIndexOf(".");
  const prefix = dot >= 0 ? sourceKey.slice(0, dot + 1) : "";
  const parentKey = sourceKey.includes(".children.")
    ? sourceKey.slice(0, sourceKey.lastIndexOf(".children."))
    : undefined;
  const count = parentKey
    ? (page.blockByKey(parentKey)?.children().length ?? 0)
    : page.blocks().length;
  return prefix + String(count - 1);
}

/** Bundled HUD reference backdrop (served from public/). */
const REFERENCE_IMAGE_URL = "/hud-reference/minecraft-hud.jpg";

const HANDLES: { id: string; x: number; y: number; cursor: string }[] = [
  { id: "nw", x: 0, y: 0, cursor: "nwse-resize" },
  { id: "n", x: 0.5, y: 0, cursor: "ns-resize" },
  { id: "ne", x: 1, y: 0, cursor: "nesw-resize" },
  { id: "e", x: 1, y: 0.5, cursor: "ew-resize" },
  { id: "se", x: 1, y: 1, cursor: "nwse-resize" },
  { id: "s", x: 0.5, y: 1, cursor: "ns-resize" },
  { id: "sw", x: 0, y: 1, cursor: "nesw-resize" },
  { id: "w", x: 0, y: 0.5, cursor: "ew-resize" },
];

export function EditorCanvas() {
  const page = useActivePage();
  const store = useEditorStore();
  const drag = useRef<DragState | ScaleDrag | RecordMoveDrag | null>(null);
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const [editingText, setEditingText] = useState<string | null>(null);
  const [contextTarget, setContextTarget] = useState<{
    x: number;
    y: number;
    blockKey?: string;
  }>({ x: 960, y: 540 });
  const rootRef = useRef<HTMLDivElement>(null);

  const elements = useMemo(
    () =>
      page
        ? flattenPage(
            page,
            (name) => useEditorStore.getState().placeholderValues[name],
            store.animTick ?? undefined,
            store.components,
          )
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page?.doc, store.version, store.animTick, store.components, store.placeholderValues],
  );
  const byKey = useMemo(() => {
    const m = new Map<string, RenderElement>();
    for (const el of elements) m.set(el.key, el);
    return m;
  }, [elements]);

  // WYSIWYG frames for text: a text element's YAML box is a font-size
  // container — the visual is the glyph block the browser lays out (font
  // metrics, wrap). Measure it back from the DOM in element-local
  // coordinates: offset* geometry ignores the zoom/rotation transforms, so
  // the rect drops into the same transformed overlay the box frame uses. The
  // ref feeds pointer handlers (drag/snap); the state feeds the overlay.
  const textRectsRef = useRef<Map<string, LocalRect>>(new Map());
  const [textRects, setTextRects] = useState<Map<string, LocalRect>>(new Map());
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const next = new Map<string, LocalRect>();
    for (const el of elements) {
      // Mirrored text is flipped by a transform offset* can't see — fall
      // back to the YAML box for it. Ghosts (runtime-hidden) frame their box.
      if (el.type !== "text" || el.hidden || el.mirrorX || el.mirrorY) continue;
      const node = root.querySelector(`[data-block-key="${el.key}"] .mc-text`);
      if (!(node instanceof HTMLElement)) continue;
      const w = node.offsetWidth;
      const h = node.offsetHeight;
      if (w <= 0 || h <= 0) continue;
      // offsetLeft ignores the translateX(-50%/-100%) centering transforms.
      const shift = el.textAlign === "center" ? -w / 2 : el.textAlign === "right" ? -w : 0;
      next.set(el.key, { x: node.offsetLeft + shift, y: node.offsetTop, w, h });
    }
    // Only publish real changes: this effect runs on every doc version bump
    // (including every drag move) and must not double the render work.
    const prev = textRectsRef.current;
    let same = prev.size === next.size;
    if (same) {
      for (const [k, r] of next) {
        const p = prev.get(k);
        if (!p || p.x !== r.x || p.y !== r.y || p.w !== r.w || p.h !== r.h) {
          same = false;
          break;
        }
      }
    }
    if (!same) {
      textRectsRef.current = next;
      setTextRects(next);
    }
  }, [elements]);

  const endDragCleanup = useCallback(() => {
    drag.current = null;
    setGuides({ x: [], y: [] });
  }, []);

  // ---- global pointer handlers (drag continues outside the canvas) --------
  useEffect(() => {
    if (!page) return;
    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const { gridEnabled, gridSize, viewport } = useEditorStore.getState();
      const zoom = viewport.zoom || 1;
      const dxScreen = (e.clientX - d.startClientX) / zoom;
      const dyScreen = (e.clientY - d.startClientY) / zoom;
      if (!d.moved && Math.abs(dxScreen) < 0.5 && Math.abs(dyScreen) < 0.5) return;
      d.moved = true;

      if (d.kind === "move") {
        let snapDx = 0;
        let snapDy = 0;
        if (e.shiftKey && d.blocks.length > 0) {
          const primary = d.blocks[0];
          const movedRect: SnapRect = {
            left: primary.worldRect.left + dxScreen,
            top: primary.worldRect.top + dyScreen,
            width: primary.worldRect.width,
            height: primary.worldRect.height,
          };
          const selectedKeys = new Set(d.blocks.map((b) => b.key));
          const others = elements
            .filter((el) => !selectedKeys.has(el.key) && !el.editorHidden)
            .map((el) => worldRect(el, textRectsRef.current.get(el.key) ?? itemRectOf(el)));
          const screen = page.screen();
          // Snap threshold is in SCREEN pixels — divide by zoom so snapping
          // feels the same at every zoom level (QA-D5).
          const snap = computeSnap(movedRect, others, screen, SNAP_THRESHOLD / zoom);
          snapDx = snap.dx;
          snapDy = snap.dy;
          setGuides({
            x: snap.guidesX,
            y: snap.guidesY,
          });
        } else if (gridEnabled && d.blocks.length > 0) {
          // Hard grid quantization: the primary element's visual top-left
          // always lands on a grid point (both axes — off-grid elements get
          // pulled flush on their first move); the rest of the selection
          // follows by the same delta. Shift-drag above bypasses the grid.
          const primary = d.blocks[0];
          const g = snapMoveToGrid(
            {
              left: primary.worldRect.left + dxScreen,
              top: primary.worldRect.top + dyScreen,
            },
            gridSize,
          );
          snapDx = g.dx;
          snapDy = g.dy;
          setGuides({ x: [], y: [] });
        } else {
          setGuides({ x: [], y: [] });
        }
        for (const b of d.blocks) {
          const local = applyMatrixVector(b.invParent, dxScreen + snapDx, dyScreen + snapDy);
          const block = page.blockByKey(b.key);
          if (!block) continue;
          // Only write axes the drag actually moved; keep writing a touched
          // axis so returning to the origin restores the start value.
          if (Math.round(local.x) !== 0) b.touchedX = true;
          if (Math.round(local.y) !== 0) b.touchedY = true;
          if (b.touchedX) block.setXRaw(offsetRawCoord(b.startXRaw, b.startX, local.x));
          if (b.touchedY) block.setYRaw(offsetRawCoord(b.startYRaw, b.startY, local.y));
        }
        store.touch();
      } else if (d.kind === "record-move") {
        // Record mode: write a position keyframe at the playhead instead of the
        // resting base pose. Offsets from the effective (sampled) start position
        // so the element tracks the cursor from wherever the playhead shows it.
        const block = page.blockByKey(d.key);
        if (!block) return;
        const local = applyMatrixVector(d.invParent, dxScreen, dyScreen);
        recordKeyframeEdit(block, "position", d.tick, {
          x: Math.round(d.startX + local.x),
          y: Math.round(d.startY + local.y),
        });
        store.touch();
      } else if (d.kind === "scale") {
        // scale
        const block = page.blockByKey(d.key);
        if (!block) return;
        const local = applyMatrixVector(d.invMatrix, dxScreen, dyScreen);
        let dw = 0;
        let dh = 0;
        if (d.handle.includes("e")) dw = local.x;
        if (d.handle.includes("s")) dh = local.y;
        if (d.handle.includes("w")) dw = -local.x;
        if (d.handle.includes("n")) dh = -local.y;
        if (e.shiftKey && d.handle.length === 2) {
          // proportional: match the dominant axis ratio
          const ratio = d.startW / Math.max(1, d.startH);
          if (Math.abs(dw) * 1 >= Math.abs(dh) * ratio) {
            const newW = Math.max(1, d.startW + dw);
            dh = newW / ratio - d.startH;
          } else {
            const newH = Math.max(1, d.startH + dh);
            dw = newH * ratio - d.startW;
          }
        }
        if (gridEnabled && !e.shiftKey) {
          // Resize quantizes the YAML box edge (not the visual rect the move
          // path uses): scale handles resize the box, so its edge is what
          // lands on the grid.
          if (d.axisAligned) {
            // Snap the dragged edge(s) onto grid lines.
            if (d.handle.includes("e"))
              dw = snapToGridLine(d.worldLeft + d.startW + dw, gridSize) - d.worldLeft - d.startW;
            if (d.handle.includes("w"))
              dw = d.worldLeft - snapToGridLine(d.worldLeft - dw, gridSize);
            if (d.handle.includes("s"))
              dh = snapToGridLine(d.worldTop + d.startH + dh, gridSize) - d.worldTop - d.startH;
            if (d.handle.includes("n"))
              dh = d.worldTop - snapToGridLine(d.worldTop - dh, gridSize);
            // A sub-half-cell element can snap its dragged edge past the
            // opposite one — bump a cell outward so the edge stays on the
            // grid (min one cell, mirroring snapLengthToGrid).
            if ((d.handle.includes("e") || d.handle.includes("w")) && d.startW + dw < 1)
              dw += gridSize;
            if ((d.handle.includes("n") || d.handle.includes("s")) && d.startH + dh < 1)
              dh += gridSize;
          } else {
            // Rotated/mirrored: grid lines are undefined for a tilted edge —
            // quantize the size to grid multiples instead (spec §1).
            if (d.handle.includes("e") || d.handle.includes("w"))
              dw = snapLengthToGrid(d.startW + dw, gridSize) - d.startW;
            if (d.handle.includes("n") || d.handle.includes("s"))
              dh = snapLengthToGrid(d.startH + dh, gridSize) - d.startH;
          }
        }
        const w = Math.max(1, Math.round(d.startW + dw));
        const h = Math.max(1, Math.round(d.startH + dh));
        // Only write dimensions this handle can change; re-apply the original
        // sign so mirrored blocks stay mirrored (QA-D4); offset raw
        // expressions instead of flattening them (QA-A7).
        if (w !== Math.round(d.startW)) d.touchedW = true;
        if (h !== Math.round(d.startH)) d.touchedH = true;
        if (d.touchedW) {
          block.setWidthRaw(
            offsetRawCoord(d.startWRaw, d.signW * d.startW, d.signW * (w - d.startW)),
          );
        }
        if (d.touchedH) {
          block.setHeightRaw(
            offsetRawCoord(d.startHRaw, d.signH * d.startH, d.signH * (h - d.startH)),
          );
        }
        if (d.handle.includes("w") && d.touchedW) {
          block.setXRaw(offsetRawCoord(d.startXRaw, d.startX, d.startW - w));
        }
        if (d.handle.includes("n") && d.touchedH) {
          block.setYRaw(offsetRawCoord(d.startYRaw, d.startY, d.startH - h));
        }
        store.touch();
      }
    };
    const onUp = () => {
      const d = drag.current;
      if (!d) return;
      if (d.moved) {
        store.commitEdit();
      } else {
        store.cancelEdit();
      }
      endDragCleanup();
    };
    // An interrupted drag (pointercancel) must not glue the block to the
    // next pointer move (QA-D10).
    const onCancel = () => {
      if (!drag.current) return;
      store.cancelEdit();
      endDragCleanup();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.doc, elements, endDragCleanup]);

  // ---- keyboard ------------------------------------------------------------
  useEffect(() => {
    if (!page) return;
    const onKey = (e: KeyboardEvent) => {
      // Escape is non-destructive (cancel drag / deselect) and must work even
      // when a panel switch has focus; text inputs stopPropagation themselves
      // and popups that consume Escape call preventDefault.
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        if (drag.current) {
          store.cancelEdit();
          endDragCleanup();
        } else if (editingText) {
          setEditingText(null);
        } else {
          store.clearSelection();
        }
        return;
      }
      // Destructive/editing shortcuts never fire from form controls or ARIA
      // widgets (QA-D3).
      if (isEditableEventTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          store.undo();
        } else if (k === "y" || (k === "z" && e.shiftKey)) {
          e.preventDefault();
          store.redo();
        } else if (k === "d") {
          e.preventDefault();
          store.beginEdit();
          const copies: string[] = [];
          for (const key of store.selection) {
            if (page.duplicateBlockByKey(key)) copies.push(appendedCopyKey(page, key));
          }
          store.commitEdit();
          // Select the copies so the user drags the new blocks (QA-D6).
          if (copies.length > 0) store.setSelection(copies);
        }
        return;
      }
      const sel = useEditorStore.getState().selection;
      if (sel.length === 0) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        // locked blocks are protected from deletion until unlocked
        const removable = sel.filter((key) => !page.blockByKey(key)?.locked());
        if (removable.length === 0) return;
        store.beginEdit();
        // numeric-descending order so indices stay valid (QA-A3)
        page.removeBlocksByKeys(removable);
        store.commitEdit();
        store.clearSelection();
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      const nudge: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const delta = nudge[e.key];
      if (delta) {
        e.preventDefault();
        store.beginEdit();
        for (const key of sel) {
          const block = page.blockByKey(key);
          if (!block || block.locked()) continue;
          // Only touch the nudged axis; offset expressions instead of
          // flattening them (QA-A7).
          if (delta[0] !== 0)
            block.setXRaw(offsetRawCoord(block.xRaw(), block.x(), delta[0]));
          if (delta[1] !== 0)
            block.setYRaw(offsetRawCoord(block.yRaw(), block.y(), delta[1]));
        }
        store.commitEdit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.doc, editingText, endDragCleanup, store.selection]);

  const onCanvasPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (!page || e.button !== 0) return;
      // Space+drag pans the viewport — never also start a block drag or
      // clear the selection (QA-D2).
      if (isSpacePanning()) return;
      // Clicking inside the inline text editor must not clear the selection (QA-D8).
      if ((e.target as HTMLElement).tagName === "TEXTAREA") return;
      const blockEl = (e.target as HTMLElement).closest?.(
        "[data-block-key]",
      ) as HTMLElement | null;
      const key = blockEl?.dataset.blockKey;
      const tool = useEditorStore.getState().tool;

      if (!key) {
        if (tool === "move") store.clearSelection();
        return;
      }
      const el = byKey.get(key);
      if (!el) return;

      switch (tool) {
        case "move": {
          const current = useEditorStore.getState().selection;
          let next: string[];
          if (e.shiftKey) {
            // shift-click toggles membership (QA-D6)
            next = current.includes(key)
              ? current.filter((k) => k !== key)
              : [...current, key];
          } else {
            next = current.includes(key) ? current : [key];
          }
          store.setSelection(next);
          if (e.shiftKey && !next.includes(key)) break; // deselected: no drag
          // Locked blocks are selectable (so they can be unlocked in the
          // Properties panel) but never draggable.
          const draggable = next.flatMap((k) => {
            const sel = byKey.get(k);
            const block = page.blockByKey(k);
            if (!sel || !block || block.locked()) return [];
            return [
              {
                key: k,
                startX: block.x(),
                startY: block.y(),
                startXRaw: block.xRaw(),
                startYRaw: block.yRaw(),
                touchedX: false,
                touchedY: false,
                invParent: invertMatrix(sel.parentMatrix),
                worldRect: worldRect(sel, textRectsRef.current.get(k) ?? itemRectOf(sel)),
              },
            ];
          });
          if (draggable.length === 0) break;
          store.beginEdit();
          drag.current = {
            kind: "move",
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            blocks: draggable,
          };
          break;
        }
        case "fill": {
          const block = page.blockByKey(key);
          if (!block || block.locked()) break;
          store.beginEdit();
          block.setColorHex(useEditorStore.getState().activeColor);
          store.commitEdit();
          break;
        }
        case "picker": {
          const hex = page.blockByKey(key)?.colorHex();
          if (hex) store.setActiveColor(hex);
          break;
        }
        case "text": {
          if (el.type === "text" && !el.locked) {
            store.setSelection([key]);
            setEditingText(key);
          }
          break;
        }
        case "animation": {
          // Selecting drives the timeline; dragging the selected element poses
          // it. With the playhead on a tick that pose is recorded as a keyframe
          // (record mode); with the playhead off it moves the resting base.
          store.setSelection([key]);
          const block = page.blockByKey(key);
          if (!block || block.locked()) break;
          const animTick = useEditorStore.getState().animTick;
          store.beginEdit();
          if (animTick != null) {
            const start = sampleTrackValue("position", block, animTick) as PositionKeyValue;
            drag.current = {
              kind: "record-move",
              key,
              startClientX: e.clientX,
              startClientY: e.clientY,
              startX: start.x,
              startY: start.y,
              invParent: invertMatrix(el.parentMatrix),
              tick: animTick,
              moved: false,
            };
          } else {
            drag.current = {
              kind: "move",
              startClientX: e.clientX,
              startClientY: e.clientY,
              moved: false,
              blocks: [
                {
                  key,
                  startX: block.x(),
                  startY: block.y(),
                  startXRaw: block.xRaw(),
                  startYRaw: block.yRaw(),
                  touchedX: false,
                  touchedY: false,
                  invParent: invertMatrix(el.parentMatrix),
                  worldRect: worldRect(el, textRectsRef.current.get(key) ?? itemRectOf(el)),
                },
              ],
            };
          }
          break;
        }
        default:
          store.setSelection([key]);
          if (tool === "action") store.setSidebarTab("actions");
      }
    },
    [byKey, page, store],
  );

  if (!page) return null;

  const addBlockAt = (type: BlockType) => {
    store.beginEdit();
    const block = page.addBlock(type);
    block.setX(Math.round(contextTarget.x - Math.abs(block.width()) / 2));
    block.setY(Math.round(contextTarget.y - Math.abs(block.height()) / 2));
    store.commitEdit();
    const index = page.blocks().length - 1;
    store.setSelection([String(index)]);
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
    <div
      ref={rootRef}
      data-testid="editor-canvas"
      className="relative"
      style={{ width: page.screen().width, height: page.screen().height }}
      onPointerDown={onCanvasPointerDown}
      onContextMenu={(e) => {
        const rect = rootRef.current?.getBoundingClientRect();
        const zoom = useEditorStore.getState().viewport.zoom || 1;
        const blockEl = (e.target as HTMLElement).closest?.("[data-block-key]");
        setContextTarget({
          x: rect ? (e.clientX - rect.left) / zoom : 960,
          y: rect ? (e.clientY - rect.top) / zoom : 540,
          blockKey: (blockEl as HTMLElement | null)?.dataset.blockKey,
        });
      }}
      onDoubleClick={(e) => {
        const blockEl = (e.target as HTMLElement).closest?.("[data-block-key]");
        const key = (blockEl as HTMLElement | null)?.dataset.blockKey;
        const el = key ? byKey.get(key) : undefined;
        if (key && el?.type === "text" && !el.locked) setEditingText(key);
      }}
    >
      <PageCanvas
        page={page}
        images={store.images}
        mode={store.mode}
        version={store.version}
        animTick={store.animTick ?? undefined}
        components={store.components}
        placeholderValues={store.placeholderValues}
        reference={
          store.referenceEnabled
            ? { url: REFERENCE_IMAGE_URL, opacity: store.referenceOpacity }
            : undefined
        }
        interactive
      />

      {/* grid overlay — drawing only; hidden when cells get too small on
          screen (moiré). Snapping itself stays active regardless. */}
      {store.gridEnabled && store.gridSize * store.viewport.zoom >= 4 && (
        <div
          data-testid="grid-overlay"
          className="absolute inset-0"
          style={{
            pointerEvents: "none",
            backgroundImage:
              "linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px)," +
              " linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)",
            backgroundSize: `${store.gridSize}px ${store.gridSize}px`,
          }}
        />
      )}

      {/* selection overlays */}
      {store.selection.map((key) => {
        const el = byKey.get(key);
        if (!el) return null;
        // Text frames the measured glyph block and items their rendered 55%
        // content, not the YAML box; the wrapper lives inside the transformed
        // overlay so rotation and zoom apply exactly as they do to the content.
        const rect =
          textRects.get(key) ?? itemRectOf(el) ?? { x: 0, y: 0, w: el.width, h: el.height };
        const style: CSSProperties = {
          position: "absolute",
          left: 0,
          top: 0,
          width: el.width,
          height: el.height,
          transform: toCssMatrix(el.matrix),
          transformOrigin: "0 0",
          pointerEvents: "none",
        };
        // Scale handles only under the move/scale tools — under Fill/Picker/
        // Zoom/Align a click near an edge must not resize (QA-D9).
        const single =
          store.selection.length === 1 &&
          (store.tool === "move" || store.tool === "scale") &&
          !el.locked;
        return (
          <div key={key} data-testid={`selection-box-${key}`} style={style}>
            <div
              data-testid={`selection-frame-${key}`}
              className="absolute"
              style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
            >
              <div
                className={`absolute inset-0 border ${
                  el.locked ? "border-amber-400/80 border-dashed" : "border-sky-400"
                }`}
              />
              {single &&
                HANDLES.map((h) => (
                  <div
                    key={h.id}
                    data-testid={`scale-handle-${h.id}`}
                    className="absolute h-2.5 w-2.5 rounded-[2px] border border-sky-300 bg-[#0b0c0e]"
                    style={{
                      left: `calc(${h.x * 100}% - 5px)`,
                      top: `calc(${h.y * 100}% - 5px)`,
                      cursor: h.cursor,
                      pointerEvents: "auto",
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (e.button !== 0) return;
                      const block = page.blockByKey(key);
                      if (!block) return;
                      store.beginEdit();
                      const w0 = block.width();
                      const h0 = block.height();
                      drag.current = {
                        kind: "scale",
                        key,
                        handle: h.id,
                        startX: block.x(),
                        startY: block.y(),
                        startW: Math.abs(w0),
                        startH: Math.abs(h0),
                        signW: w0 < 0 ? -1 : 1,
                        signH: h0 < 0 ? -1 : 1,
                        startXRaw: block.xRaw(),
                        startYRaw: block.yRaw(),
                        startWRaw: block.widthRaw(),
                        startHRaw: block.heightRaw(),
                        touchedW: false,
                        touchedH: false,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        invMatrix: invertMatrix(el.matrix),
                        moved: false,
                        worldLeft: el.matrix.e,
                        worldTop: el.matrix.f,
                        // pure translation: world edges stay axis-aligned, so
                        // they can land exactly on grid lines
                        axisAligned:
                          Math.abs(el.matrix.a - 1) < 1e-6 &&
                          Math.abs(el.matrix.d - 1) < 1e-6 &&
                          Math.abs(el.matrix.b) < 1e-6 &&
                          Math.abs(el.matrix.c) < 1e-6,
                      };
                    }}
                  />
                ))}
            </div>
          </div>
        );
      })}

      {/* snap guides */}
      {guides.x.map((x) => (
        <div
          key={`gx${x}`}
          className="pointer-events-none absolute top-0 h-full w-px bg-pink-500/80"
          style={{ left: x }}
        />
      ))}
      {guides.y.map((y) => (
        <div
          key={`gy${y}`}
          className="pointer-events-none absolute left-0 w-full bg-pink-500/80"
          style={{ top: y, height: 1 }}
        />
      ))}

      {/* inline text editing */}
      {editingText &&
        (() => {
          const el = byKey.get(editingText);
          const block = page.blockByKey(editingText);
          if (!el || !block) return null;
          return (
            <textarea
              data-testid="inline-text-editor"
              autoFocus
              defaultValue={block.text() ?? ""}
              className="absolute rounded border border-sky-400 bg-black/85 p-1 font-mono text-sm text-zinc-100 outline-none"
              style={{
                transform: toCssMatrix(el.matrix),
                transformOrigin: "0 0",
                width: Math.max(220, el.width),
                minHeight: 60,
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  (e.target as HTMLTextAreaElement).blur();
                } else if (e.key === "Escape") {
                  setEditingText(null);
                }
              }}
              onBlur={(e) => {
                const value = e.target.value;
                if (value !== (block.text() ?? "")) {
                  store.beginEdit();
                  block.setText(value);
                  store.commitEdit();
                }
                setEditingText(null);
              }}
            />
          );
        })()}
    </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => addBlockAt("block")}>New block</ContextMenuItem>
        <ContextMenuItem onSelect={() => addBlockAt("rounded")}>
          New rounded block
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => addBlockAt("text")}>New text</ContextMenuItem>
        <ContextMenuItem onSelect={() => addBlockAt("item")}>New item</ContextMenuItem>
        {contextTarget.blockKey &&
          (() => {
            const target = page.blockByKey(contextTarget.blockKey);
            const locked = target?.locked() ?? false;
            return (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem
                  disabled={!target}
                  onSelect={() => {
                    if (!target) return;
                    store.beginEdit();
                    const copy = page.duplicateBlockByKey(contextTarget.blockKey!);
                    store.commitEdit();
                    if (copy) {
                      store.setSelection([appendedCopyKey(page, contextTarget.blockKey!)]);
                    }
                  }}
                >
                  Duplicate
                </ContextMenuItem>
                <ContextMenuItem
                  variant="destructive"
                  // locked blocks are protected from deletion until unlocked
                  // (QA-A6: right-click must not bypass the lock)
                  disabled={!target || locked}
                  onSelect={() => {
                    if (!target || target.locked()) return;
                    store.beginEdit();
                    page.removeBlockByKey(contextTarget.blockKey!);
                    store.commitEdit();
                    store.clearSelection();
                  }}
                >
                  {locked ? "Delete (locked)" : "Delete"}
                </ContextMenuItem>
              </>
            );
          })()}
      </ContextMenuContent>
    </ContextMenu>
  );
}
