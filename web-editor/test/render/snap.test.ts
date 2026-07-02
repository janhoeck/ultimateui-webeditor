import { describe, it, expect } from "vitest";
import {
  computeSnap,
  invertMatrix,
  multiply,
  rotationDeg,
  translation,
  applyMatrix,
} from "@/lib/render";

describe("invertMatrix", () => {
  it("inverts translate+rotate transforms", () => {
    const m = multiply(translation(10, 20), rotationDeg(37));
    const inv = invertMatrix(m);
    const p = applyMatrix(m, 5, -3);
    const back = applyMatrix(inv, p.x, p.y);
    expect(back.x).toBeCloseTo(5, 10);
    expect(back.y).toBeCloseTo(-3, 10);
  });
});

describe("computeSnap", () => {
  const page = { width: 1920, height: 1080 };

  it("snaps to page edges within threshold", () => {
    const r = computeSnap(
      { left: 4, top: 500, width: 100, height: 50 },
      [],
      page,
      8,
    );
    expect(r.dx).toBe(-4); // left edge -> 0
    expect(r.guidesX).toContain(0);
  });

  it("snaps to page center", () => {
    const r = computeSnap(
      { left: 905, top: 100, width: 100, height: 50 },
      [],
      page,
      8,
    );
    // centerX 955 -> 960
    expect(r.dx).toBe(5);
    expect(r.guidesX).toContain(960);
  });

  it("snaps to other block edges", () => {
    const r = computeSnap(
      { left: 203, top: 300, width: 100, height: 50 },
      [{ left: 100, top: 100, width: 100, height: 50 }], // right edge at 200
      page,
      8,
    );
    expect(r.dx).toBe(-3); // left 203 -> 200
    expect(r.guidesX).toContain(200);
  });

  it("does not snap outside the threshold", () => {
    const r = computeSnap(
      { left: 420, top: 466, width: 100, height: 100 },
      [],
      page,
      8,
    );
    expect(r.dx).toBe(0);
    expect(r.dy).toBe(0);
    expect(r.guidesX).toEqual([]);
  });

  it("picks the nearest candidate and snaps both axes independently", () => {
    const r = computeSnap(
      { left: 2, top: 1077, width: 100, height: 2 },
      [],
      page,
      8,
    );
    expect(r.dx).toBe(-2); // left->0
    expect(r.dy).toBe(1); // bottom 1079 -> 1080
  });
});
