import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";

function page(src: string): { doc: ReturnType<typeof parseUiDocument>; page: PageModel } {
  const doc = parseUiDocument(src);
  return { doc, page: new PageModel(doc) };
}

describe("QA-B5: setAliased never emits duplicate keys", () => {
  it("replaces a non-map intermediate instead of appending a second key", () => {
    const { doc, page: p } = page("blocks:\n- type: block\n  position: 5\n");
    p.blocks()[0].setX(10);
    const out = serializeUiDocument(doc);
    expect(out.match(/position/g)!.length).toBe(1);
    expect(out).toContain("  position:\n    x: 10.0\n");
  });
});

describe("QA-B6: int page props stay consistent with the file", () => {
  it("truncates decimals for int-kind props", () => {
    const { doc, page: p } = page("screen:\n  width: 1920\n");
    p.setNumberProp("screen.width", 1920.5);
    expect(p.numberProp("screen.width")).toBe(1920);
    expect(serializeUiDocument(doc)).toContain("width: 1920\n");
  });
});

describe("QA-B7: clearing design values removes keys instead of writing ''", () => {
  it("image None removes the image key", () => {
    const { doc, page: p } = page("blocks:\n- type: image\n  image: banner\n");
    p.blocks()[0].setImageName("");
    const out = serializeUiDocument(doc);
    expect(out).not.toContain("image:");
    expect(p.blocks()[0].imageName()).toBeUndefined();
  });

  it("empty item token removes the item key", () => {
    const { doc, page: p } = page("blocks:\n- type: block\n  item: DIAMOND\n");
    p.blocks()[0].setItemToken("");
    expect(serializeUiDocument(doc)).not.toContain("item:");
  });

  it("clearing a style.hover value prunes the dangling containers", () => {
    const { doc, page: p } = page(
      "blocks:\n- type: block\n  style:\n    hover:\n      color: ff0000\n",
    );
    p.blocks()[0].setHoverValue("color", undefined);
    const out = serializeUiDocument(doc);
    expect(out).not.toContain("hover");
    expect(out).not.toContain("style");
  });

  it("keeps a style map that still has other keys", () => {
    const { doc, page: p } = page(
      "blocks:\n- type: block\n  style:\n    color: ffffff\n    hover:\n      color: ff0000\n",
    );
    p.blocks()[0].setHoverValue("color", undefined);
    const out = serializeUiDocument(doc);
    expect(out).toContain("  style:\n    color: ffffff\n");
    expect(out).not.toContain("hover");
  });
});

describe("QA-B8: raw display and int-kind preservation", () => {
  it("displays the file's scalar form (int without .0)", () => {
    const { page: p } = page("blocks:\n- type: block\n  x: 94\n  y: 209.0\n");
    expect(p.blocks()[0].rawDisplay(["position.x", "x"])).toBe("94");
    expect(p.blocks()[0].rawDisplay(["position.y", "y"])).toBe("209.0");
  });

  it("editing an int scalar with an integral value keeps the int kind", () => {
    const { doc, page: p } = page("blocks:\n- type: block\n  x: 94\n  y: 209.0\n");
    p.blocks()[0].setXRaw("95");
    p.blocks()[0].setYRaw("300");
    const out = serializeUiDocument(doc);
    expect(out).toContain("  x: 95\n"); // int stays int
    expect(out).toContain("  y: 300.0\n"); // float stays float
  });

  it("an explicit decimal upgrades an int scalar to float", () => {
    const { doc, page: p } = page("blocks:\n- type: block\n  x: 94\n");
    p.blocks()[0].setXRaw("95.0");
    expect(serializeUiDocument(doc)).toContain("  x: 95.0\n");
  });
});

describe("QA-B9: stray non-map items never shift block indices", () => {
  const SRC =
    "blocks:\n- stray scalar\n- type: block\n  id: a\n- type: block\n  id: b\n";

  it("blockByKey and removeBlockByKey agree on which block is which", () => {
    const { doc, page: p } = page(SRC);
    expect(p.blockByKey("0")!.id()).toBe("a");
    expect(p.removeBlockByKey("0")).toBe(true);
    expect(p.blocks().map((b) => b.id())).toEqual(["b"]);
    // the stray item is untouched
    expect(serializeUiDocument(doc)).toContain("- stray scalar\n");
  });

  it("duplicate clones the selected block, not its raw-index neighbor", () => {
    const { page: p } = page(SRC);
    const copy = p.duplicateBlockByKey("1");
    expect(copy!.id()).toBe("b");
  });

  it("rejects malformed keys", () => {
    const { page: p } = page(SRC);
    expect(p.blockByKey("")).toBeUndefined();
    expect(p.blockByKey("children.0")).toBeUndefined();
    expect(p.removeBlockByKey("")).toBe(false);
    expect(p.removeBlockByKey("children.0")).toBe(false);
  });
});
