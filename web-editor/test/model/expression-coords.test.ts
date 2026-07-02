import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { PageModel, offsetRawCoord } from "@/lib/model";

describe("offsetRawCoord (QA-A7)", () => {
  it("moves numeric raws numerically", () => {
    expect(offsetRawCoord(94, 94, 10)).toBe(104);
    expect(offsetRawCoord(94.5, 94.5, -4.4)).toBe(90);
    expect(offsetRawCoord(undefined, 0, 7)).toBe(7);
  });

  it("treats plain numeric strings as numbers", () => {
    expect(offsetRawCoord("94", 94, 10)).toBe(104);
  });

  it("appends offsets to expressions instead of flattening", () => {
    expect(offsetRawCoord("548.0-65", 483, 10)).toBe("548.0-65+10");
    expect(offsetRawCoord("548.0-65", 483, -10)).toBe("548.0-65-10");
    expect(offsetRawCoord("-1920/2", -960, 10)).toBe("-1920/2+10");
    expect(offsetRawCoord("%papi_width%", 0, 25)).toBe("%papi_width%+25");
  });

  it("returns the raw unchanged for a zero offset", () => {
    expect(offsetRawCoord("548.0-65", 483, 0)).toBe("548.0-65");
  });
});

describe("QA-A7: duplicate preserves expression coordinates", () => {
  it("offsets `x: -1920/2` as an expression, not a flattened float", () => {
    const doc = parseUiDocument(
      "blocks:\n- type: block\n  id: a\n  x: -1920/2\n  y: 20.0\n",
    );
    const page = new PageModel(doc);
    const copy = page.duplicateBlockByKey("0")!;
    expect(copy).toBeDefined();
    const out = serializeUiDocument(doc);
    // the original stays untouched
    expect(out).toContain("  x: -1920/2\n");
    // the copy keeps the expression with an offset
    expect(out).toContain("  x: -1920/2+10\n");
    expect(out).toContain("  y: 30.0\n");
    expect(out).not.toContain("-950");
  });
});
