/**
 * Grid snapping (toolbar grid toggle). Unlike shift-drag edge snapping
 * (snap.ts) this is a HARD quantizer: when the grid is on, the dragged
 * corner/edge always lands on a grid line — no threshold. Pure math so it
 * is unit-testable independent of the DOM.
 */

/** Selectable grid cell sizes in virtual-screen units. */
export const GRID_SIZES = [5, 10, 20, 40, 60] as const;

export interface GridDelta {
  dx: number;
  dy: number;
}

/** Nearest grid line to a coordinate (negative coordinates included). */
export function snapToGridLine(value: number, gridSize: number): number {
  return Math.round(value / gridSize) * gridSize;
}

/** Delta that puts the rect's top-left corner on the nearest grid point. */
export function snapMoveToGrid(
  rect: { left: number; top: number },
  gridSize: number,
): GridDelta {
  return {
    dx: snapToGridLine(rect.left, gridSize) - rect.left,
    dy: snapToGridLine(rect.top, gridSize) - rect.top,
  };
}

/**
 * Quantize a length to a grid multiple, but never below one cell — a
 * resize must not collapse the element to zero. Fallback for rotated
 * elements, where world grid lines are undefined for a tilted edge.
 */
export function snapLengthToGrid(length: number, gridSize: number): number {
  const snapped = snapToGridLine(length, gridSize);
  return snapped >= 1 ? snapped : gridSize;
}
