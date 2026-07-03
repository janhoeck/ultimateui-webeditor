import { describe, it, expect } from "vitest";
import { GRID_SIZES, snapLengthToGrid, snapMoveToGrid, snapToGridLine } from "@/lib/render";

describe("GRID_SIZES", () => {
  it("offers the documented steps", () => {
    expect([...GRID_SIZES]).toEqual([5, 10, 20, 40, 60]);
  });
});

describe("snapToGridLine", () => {
  it("rounds to the nearest grid line", () => {
    expect(snapToGridLine(137, 20)).toBe(140);
    expect(snapToGridLine(152, 20)).toBe(160);
    expect(snapToGridLine(149, 20)).toBe(140);
  });

  it("keeps exact hits in place", () => {
    expect(snapToGridLine(140, 20)).toBe(140);
    expect(snapToGridLine(0, 20)).toBe(0);
  });

  it("handles negative coordinates", () => {
    expect(snapToGridLine(-137, 20)).toBe(-140);
    expect(snapToGridLine(-12, 20)).toBe(-20);
  });
});

describe("snapMoveToGrid", () => {
  it("returns the delta that puts the top-left corner on the grid", () => {
    expect(snapMoveToGrid({ left: 137, top: 152 }, 20)).toEqual({ dx: 3, dy: 8 });
  });

  it("returns zero delta when already on the grid", () => {
    expect(snapMoveToGrid({ left: 40, top: 0 }, 20)).toEqual({ dx: 0, dy: 0 });
  });

  it("pulls off-grid positions onto the grid on both axes", () => {
    expect(snapMoveToGrid({ left: 100, top: 113 }, 20)).toEqual({ dx: 0, dy: 7 });
  });
});

describe("snapLengthToGrid", () => {
  it("quantizes lengths to grid multiples", () => {
    expect(snapLengthToGrid(47, 20)).toBe(40);
    expect(snapLengthToGrid(51, 20)).toBe(60);
  });

  it("never collapses below one cell", () => {
    expect(snapLengthToGrid(8, 20)).toBe(20);
    expect(snapLengthToGrid(0.4, 5)).toBe(5);
  });
});
