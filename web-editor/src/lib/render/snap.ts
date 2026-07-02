/**
 * Shift-drag snapping (the in-game Move tool aligns to page/other-element
 * edges). Pure math so it is unit-testable independent of the DOM.
 */

export interface SnapRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  /** World-space guide line positions that matched (for drawing). */
  guidesX: number[];
  guidesY: number[];
}

function candidateLines(rects: SnapRect[], pageW: number, pageH: number) {
  const xs: number[] = [0, pageW, pageW / 2];
  const ys: number[] = [0, pageH, pageH / 2];
  for (const r of rects) {
    xs.push(r.left, r.left + r.width, r.left + r.width / 2);
    ys.push(r.top, r.top + r.height, r.top + r.height / 2);
  }
  return { xs, ys };
}

function bestSnap(values: number[], lines: number[], threshold: number) {
  let best: { delta: number; line: number } | null = null;
  for (const v of values) {
    for (const line of lines) {
      const delta = line - v;
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, line };
      }
    }
  }
  return best;
}

/**
 * Compute the snap adjustment for a moving rect against page bounds and the
 * other blocks' rects. Axes snap independently; nearest line wins.
 */
export function computeSnap(
  moving: SnapRect,
  others: SnapRect[],
  page: { width: number; height: number },
  threshold: number,
): SnapResult {
  const { xs, ys } = candidateLines(others, page.width, page.height);
  const sx = bestSnap(
    [moving.left, moving.left + moving.width, moving.left + moving.width / 2],
    xs,
    threshold,
  );
  const sy = bestSnap(
    [moving.top, moving.top + moving.height, moving.top + moving.height / 2],
    ys,
    threshold,
  );
  return {
    dx: sx?.delta ?? 0,
    dy: sy?.delta ?? 0,
    guidesX: sx ? [sx.line] : [],
    guidesY: sy ? [sy.line] : [],
  };
}
