import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import {
  PageModel,
  readAnimation,
  setAnimationKeyframe,
  removeAnimationKeyframe,
  setAnimationDelay,
  sampleAnimation,
  normalizeInterpolation,
} from "@/lib/model";
import { readFixture } from "../fixtures";

function transitionBlock() {
  const doc = parseUiDocument(readFixture("examples/transition.yml"));
  return { doc, block: new PageModel(doc).blocks()[0] };
}

describe("readAnimation", () => {
  it("reads keyframes from transition.yml", () => {
    const { block } = transitionBlock();
    const anim = readAnimation(block)!;
    expect(anim.delay).toBe(0);
    expect(anim.tracks.position).toEqual([
      { tick: 0, value: { x: -3804, y: -2224 }, interpolation: "smooth" },
      { tick: 45, value: { x: 1031, y: 874 }, interpolation: "smooth" },
    ]);
    expect(anim.tracks.opacity).toEqual([]);
  });

  it("returns undefined when a block has no animation", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n");
    expect(readAnimation(new PageModel(doc).blocks()[0])).toBeUndefined();
  });
});

describe("setAnimationKeyframe / lossless writing rules", () => {
  it("writes quoted integer tick keys and omits linear interpolation", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n  position:\n    x: 5\n    y: 6\n");
    const block = new PageModel(doc).blocks()[0];
    setAnimationKeyframe(block, "position", 0, { x: 5, y: 6 }, "linear");
    setAnimationKeyframe(block, "position", 20, { x: 50, y: 60 }, "smooth");
    const out = serializeUiDocument(doc);
    expect(out).toContain("  editor_animation:\n    keyframes:\n      position:\n");
    expect(out).toContain("        '0':\n          x: 5.0\n          y: 6.0\n");
    expect(out).toContain(
      "        '20':\n          x: 50.0\n          y: 60.0\n          interpolation: smooth\n",
    );
    expect(out).not.toContain("interpolation: linear");
  });

  it("keeps rotation scalar form for linear and upgrades to map for non-linear", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n");
    const block = new PageModel(doc).blocks()[0];
    setAnimationKeyframe(block, "rotation", 0, 0, "linear");
    setAnimationKeyframe(block, "rotation", 20, 90, "bounce");
    const out = serializeUiDocument(doc);
    expect(out).toContain("        '0': 0.0\n");
    expect(out).toContain("        '20':\n          value: 90.0\n          interpolation: bounce\n");
  });

  it("clamps ticks to 0..400 and opacity to 5..255", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n");
    const block = new PageModel(doc).blocks()[0];
    setAnimationKeyframe(block, "opacity", 999, 300, "linear");
    const anim = readAnimation(block)!;
    expect(anim.tracks.opacity).toEqual([{ tick: 400, value: 255 }]);
  });

  it("writes scale keyframes with redundant offsetX/offsetY", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n");
    const block = new PageModel(doc).blocks()[0];
    setAnimationKeyframe(
      block,
      "scale",
      10,
      { offsetX: -5, offsetY: -5, width: 120, height: 48 },
      "ease-in",
    );
    const out = serializeUiDocument(doc);
    expect(out).toContain("offsetX: -5.0");
    expect(out).toContain("x: -5.0");
    expect(out).toContain("offsetY: -5.0");
    expect(out).toContain("y: -5.0");
    expect(out).toContain("width: 120.0");
    expect(out).toContain("interpolation: ease-in");
  });

  it("removes keyframes and prunes empty animation", () => {
    const { block } = transitionBlock();
    removeAnimationKeyframe(block, "position", 0);
    expect(readAnimation(block)!.tracks.position.length).toBe(1);
    removeAnimationKeyframe(block, "position", 45);
    // keyframes empty -> editor_animation removed entirely
    expect(readAnimation(block)).toBeUndefined();
  });

  it("round-trips transition.yml byte-identically when untouched", () => {
    const src = readFixture("examples/transition.yml");
    expect(serializeUiDocument(parseUiDocument(src))).toBe(src);
  });

  it("sets delay in ticks", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n");
    const block = new PageModel(doc).blocks()[0];
    setAnimationKeyframe(block, "rotation", 0, 0, "linear");
    setAnimationDelay(block, 10);
    expect(readAnimation(block)!.delay).toBe(10);
    expect(serializeUiDocument(doc)).toContain("  editor_animation:\n    delay: 10\n");
  });
});

describe("normalizeInterpolation", () => {
  it("maps plugin aliases", () => {
    expect(normalizeInterpolation("ease-in-out")).toBe("smooth");
    expect(normalizeInterpolation("easeinout")).toBe("smooth");
    expect(normalizeInterpolation("easein")).toBe("ease-in");
    expect(normalizeInterpolation("smooth-out")).toBe("ease-out");
    expect(normalizeInterpolation("bouncein")).toBe("bounce-in");
    expect(normalizeInterpolation("garbage")).toBe("linear");
  });
});

describe("sampleAnimation", () => {
  it("interpolates position between keyframes", () => {
    const { block } = transitionBlock();
    const anim = readAnimation(block)!;
    const at0 = sampleAnimation(anim, 0);
    expect(at0.x).toBe(-3804);
    const atEnd = sampleAnimation(anim, 45);
    expect(atEnd.x).toBe(1031);
    const mid = sampleAnimation(anim, 22.5);
    expect(mid.x).toBeGreaterThan(-3804);
    expect(mid.x).toBeLessThan(1031);
    // clamped after the last keyframe
    expect(sampleAnimation(anim, 400).x).toBe(1031);
  });

  it("applies the delay before the first keyframe", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n  position:\n    x: 0\n    y: 0\n");
    const block = new PageModel(doc).blocks()[0];
    setAnimationKeyframe(block, "position", 0, { x: 0, y: 0 }, "linear");
    setAnimationKeyframe(block, "position", 10, { x: 100, y: 0 }, "linear");
    setAnimationDelay(block, 10);
    const anim = readAnimation(block)!;
    expect(sampleAnimation(anim, 5).x).toBe(0); // still delayed
    expect(sampleAnimation(anim, 15).x).toBe(50); // 5 ticks into the track
  });

  it("samples opacity and rotation scalars", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n");
    const block = new PageModel(doc).blocks()[0];
    setAnimationKeyframe(block, "opacity", 0, 5, "linear");
    setAnimationKeyframe(block, "opacity", 10, 255, "linear");
    setAnimationKeyframe(block, "rotation", 0, 0, "linear");
    setAnimationKeyframe(block, "rotation", 10, 90, "linear");
    const anim = readAnimation(block)!;
    expect(sampleAnimation(anim, 5).opacity).toBe(130);
    expect(sampleAnimation(anim, 5).rotation).toBe(45);
  });
});
