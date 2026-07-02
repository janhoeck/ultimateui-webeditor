import { describe, it, expect } from "vitest";
import { parseUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";

function pageWithBlocks(count: number): PageModel {
  const blocks = Array.from(
    { length: count },
    (_, i) => `- type: block\n  id: b${i}\n  x: ${i}\n  y: 0\n`,
  ).join("");
  return new PageModel(parseUiDocument(`name: test\nblocks:\n${blocks}`));
}

describe("QA-A3: multi-delete removes exactly the selected blocks", () => {
  it("deletes keys 9 and 10 (not 9 and 11) with 12 top-level blocks", () => {
    const page = pageWithBlocks(12);
    const removed = page.removeBlocksByKeys(["9", "10"]);
    expect(removed).toBe(2);
    const ids = page.blocks().map((b) => b.id());
    expect(ids).not.toContain("b9");
    expect(ids).not.toContain("b10");
    expect(ids).toContain("b11");
    expect(ids.length).toBe(10);
  });

  it("deletes a parent and its child without index drift", () => {
    const doc = parseUiDocument(
      [
        "blocks:",
        "- type: block",
        "  id: p0",
        "- type: block",
        "  id: p1",
        "  children:",
        "  - type: block",
        "    id: c0",
        "  - type: block",
        "    id: c1",
        "- type: block",
        "  id: p2",
        "",
      ].join("\n"),
    );
    const page = new PageModel(doc);
    // child key of p1 plus p1 itself plus p2 — children must go first
    const removed = page.removeBlocksByKeys(["1", "1.children.0", "2"]);
    expect(removed).toBe(3);
    const ids = page.blocks().map((b) => b.id());
    expect(ids).toEqual(["p0"]);
  });

  it("removes children of the same parent from highest index down", () => {
    const doc = parseUiDocument(
      [
        "blocks:",
        "- type: block",
        "  id: p0",
        "  children:",
        ...Array.from({ length: 11 }, (_, i) => [
          "  - type: block",
          `    id: c${i}`,
        ]).flat(),
        "",
      ].join("\n"),
    );
    const page = new PageModel(doc);
    const removed = page.removeBlocksByKeys(["0.children.2", "0.children.10"]);
    expect(removed).toBe(2);
    const ids = page.blocks()[0].children().map((b) => b.id());
    expect(ids).not.toContain("c2");
    expect(ids).not.toContain("c10");
    expect(ids).toContain("c9");
  });
});
