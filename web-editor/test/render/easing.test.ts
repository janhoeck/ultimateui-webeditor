import { describe, it, expect } from "vitest";
import { applyEasing } from "@/lib/render";
import { INTERPOLATIONS } from "@/lib/model";

describe("applyEasing", () => {
  it("all modes hit 0 at 0 and 1 at 1", () => {
    for (const mode of INTERPOLATIONS) {
      expect(applyEasing(mode, 0)).toBeCloseTo(0, 6);
      expect(applyEasing(mode, 1)).toBeCloseTo(1, 6);
    }
  });

  it("linear is identity, clamped", () => {
    expect(applyEasing("linear", 0.25)).toBe(0.25);
    expect(applyEasing("linear", -1)).toBe(0);
    expect(applyEasing("linear", 2)).toBe(1);
  });

  it("ease-in starts slower and ease-out faster than linear", () => {
    expect(applyEasing("ease-in", 0.25)).toBeLessThan(0.25);
    expect(applyEasing("ease-out", 0.25)).toBeGreaterThan(0.25);
  });

  it("back-in undershoots below 0", () => {
    expect(applyEasing("back-in", 0.2)).toBeLessThan(0);
  });
});
