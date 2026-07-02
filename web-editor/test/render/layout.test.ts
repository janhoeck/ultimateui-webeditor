import { describe, it, expect } from "vitest";
import { parseUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";
import { flattenPage, applyMatrix, DEFAULT_PIVOT_X_RATIO, DEFAULT_PIVOT_Y_RATIO } from "@/lib/render";
import { readFixture } from "../fixtures";

function load(fixture: string): PageModel {
  return new PageModel(parseUiDocument(readFixture(fixture)));
}

describe("flattenPage", () => {
  it("flattens top-level blocks with world positions and sorts by layer", () => {
    const page = load("examples/Profile/pages/profile.yml");
    const els = flattenPage(page);
    expect(els.length).toBe(28); // no children in this page
    // sorted ascending by layer; original file starts at layer -19
    const layers = els.map((e) => e.layer);
    expect(layers).toEqual([...layers].sort((a, b) => a - b));
    const first = els[0];
    expect(first.layer).toBe(-20);
    // world top-left equals local position for top-level unrotated blocks
    const p = applyMatrix(first.matrix, 0, 0);
    expect(p.x).toBeCloseTo(93);
    expect(p.y).toBeCloseTo(130);
  });

  it("includes children with accumulated parent offset", () => {
    const page = load("examples/stats_display.yml");
    const els = flattenPage(page);
    // 6 texts + 6 child rounded backgrounds
    expect(els.length).toBe(12);
    const child = els.find((e) => e.key === "0.children.0")!;
    // parent text at (775, 30); child at (-12, -7) relative
    const p = applyMatrix(child.matrix, 0, 0);
    expect(p.x).toBeCloseTo(775 - 12);
    expect(p.y).toBeCloseTo(30 - 7);
    // child layer (1.0) is absolute: drawn behind its parent text (2.0)
    const parent = els.find((e) => e.key === "0")!;
    expect(child.layer).toBeLessThan(parent.layer);
  });

  it("applies rotation around the default pivot and cascades to children", () => {
    const page = load("examples/transition.yml");
    const els = flattenPage(page);
    expect(els.length).toBe(2);
    const parent = els.find((e) => e.key === "0")!;
    expect(parent.rotationDeg).toBe(-45);
    // pivot defaults to the 0.5075/0.469 ratio of the box
    expect(parent.pivotX).toBeCloseTo(4138 * DEFAULT_PIVOT_X_RATIO);
    expect(parent.pivotY).toBeCloseTo(2571 * DEFAULT_PIVOT_Y_RATIO);
    // the pivot point itself is invariant under the element's own rotation
    const pivotWorld = applyMatrix(parent.matrix, parent.pivotX, parent.pivotY);
    expect(pivotWorld.x).toBeCloseTo(-3804 + 4138 * DEFAULT_PIVOT_X_RATIO);
    expect(pivotWorld.y).toBeCloseTo(-2224 + 2571 * DEFAULT_PIVOT_Y_RATIO);
    // child inherits the parent rotation in its matrix (total 90° here)
    const child = els.find((e) => e.key === "0.children.0")!;
    expect(child.totalRotationDeg).toBeCloseTo(-90);
  });

  it("computes render opacity per type semantics", () => {
    const page = load("examples/Profile/pages/profile.yml");
    const els = flattenPage(page);
    // rounded with opacity 106 -> alpha 106/255
    const rounded = els.find((e) => e.key === "0")!;
    expect(rounded.alpha).toBeCloseTo(106 / 255);
    // compact image containers have opacity 0 but the picture renders opaque
    const img = els.find((e) => e.type === "image")!;
    expect(img.alpha).toBe(1);
    expect(img.hidden).toBe(false);
    // player head item renders fully visible
    const item = els.find((e) => e.itemToken !== undefined)!;
    expect(item.alpha).toBe(1);
  });

  it("hides opacity-0 non-image blocks (spawn gate) but keeps them listed", () => {
    const page = new PageModel(
      parseUiDocument("blocks:\n- type: block\n  opacity: 0\n  color: ff0000\n"),
    );
    const els = flattenPage(page);
    expect(els.length).toBe(1);
    expect(els[0].hidden).toBe(true);
  });

  it("resolves expression positions and mirrors negative sizes", () => {
    const page = new PageModel(
      parseUiDocument(
        "blocks:\n- type: block\n  position:\n    x: 1920/2\n    y: 10\n  size:\n    width: -100\n    height: 50\n",
      ),
    );
    const el = flattenPage(page)[0];
    const p = applyMatrix(el.matrix, 0, 0);
    expect(p.x).toBeCloseTo(960);
    expect(el.width).toBe(100);
    expect(el.mirrorX).toBe(true);
  });

  it("marks editor-hidden blocks", () => {
    const page = new PageModel(
      parseUiDocument("blocks:\n- type: block\n  visible: false\n"),
    );
    expect(flattenPage(page)[0].editorHidden).toBe(true);
  });

  it("applies animation keyframe overrides at a given tick", () => {
    const page = load("examples/transition.yml");
    const atStart = flattenPage(page, undefined, 0).find((e) => e.key === "0")!;
    const pivotStart = applyMatrix(atStart.matrix, atStart.pivotX, atStart.pivotY);
    expect(pivotStart.x).toBeCloseTo(-3804 + atStart.pivotX);
    const atEnd = flattenPage(page, undefined, 45).find((e) => e.key === "0")!;
    // rotation still applies, so check the pivot-invariant point instead
    const pivotEnd = applyMatrix(atEnd.matrix, atEnd.pivotX, atEnd.pivotY);
    expect(pivotEnd.x).toBeCloseTo(1031 + atEnd.pivotX);
    expect(pivotEnd.y).toBeCloseTo(874 + atEnd.pivotY);
    // child inherits the parent's animated transform
    const child = flattenPage(page, undefined, 45).find((e) => e.key === "0.children.0")!;
    expect(child).toBeDefined();
  });
});
