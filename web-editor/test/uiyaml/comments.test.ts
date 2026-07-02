import { describe, it, expect } from "vitest";
import { parse } from "yaml";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";

/** Byte-identical round trip. */
function roundTrip(src: string): void {
  expect(serializeUiDocument(parseUiDocument(src))).toBe(src);
}

/** Emission must be a fixed point and re-parseable with identical data. */
function stable(src: string): string {
  const out = serializeUiDocument(parseUiDocument(src));
  // must be valid YAML with the same data
  expect(parse(out, { uniqueKeys: false, version: "1.1" })).toEqual(
    parse(src, { uniqueKeys: false, version: "1.1" }),
  );
  // fixed point: a second parse/emit cycle must not change the bytes
  expect(serializeUiDocument(parseUiDocument(out))).toBe(out);
  return out;
}

describe("QA-G1: comments after the last entry of a nested block map", () => {
  it("re-emits multi-line comments in place (not as a same-line trailing comment)", () => {
    const src =
      "screen:\n  width: 1920\n  # note 1\n  # note 2\nbehavior:\n  keep-open: true\n";
    roundTrip(src);
  });

  it("keeps a single comment below the block instead of relocating it to the parent key", () => {
    const src = "screen:\n  width: 1920\n  # note\nbehavior:\n  keep-open: true\n";
    roundTrip(src);
  });

  it("never emits output the parser rejects", () => {
    const src =
      "screen:\n  width: 1920\n  # note 1\n  # note 2\nbehavior:\n  keep-open: true\n";
    const out = serializeUiDocument(parseUiDocument(src));
    // re-parse must not throw and must preserve the data
    expect(parse(out, { uniqueKeys: false, version: "1.1" })).toEqual(
      parse(src, { uniqueKeys: false, version: "1.1" }),
    );
  });

  it("comment after nested map followed by blank line", () => {
    const src = "screen:\n  width: 1920\n  # note\n\nbehavior: 1\n";
    roundTrip(src);
  });
});

describe("QA-G6: anchors are rejected, not silently stripped", () => {
  it("throws on anchored nodes like it does for aliases", () => {
    expect(() => parseUiDocument("a: &x hello\n")).toThrow(/anchor/i);
    expect(() => parseUiDocument("a: &x hello\nb: *x\n")).toThrow(/anchor|alias/i);
  });
});

describe("QA-G2: comment/blank-line positions previously lost", () => {
  it("full-line comment before a sequence item", () => {
    roundTrip("blocks:\n- type: block\n# hello\n- type: text\n");
  });

  it("comment + blank line before a sequence item", () => {
    roundTrip("blocks:\n- type: block\n\n# note\n- type: text\n");
  });

  it("blank lines between sequence items", () => {
    roundTrip("blocks:\n- type: block\n\n- type: text\n");
  });

  it("trailing comment on a scalar sequence item", () => {
    roundTrip("- 1 # one\n- 2\n");
  });

  it("trailing doc-level comment", () => {
    roundTrip("a: 1\n# the end\n");
  });

  it("comments-only file", () => {
    roundTrip("# only a comment\n");
  });

  it("multi-line comments-only file", () => {
    roundTrip("# c1\n# c2\n");
  });

  it("doc header comment", () => {
    roundTrip("# header\na: 1\n");
  });

  it("comment before the first item of a zero-indented sequence", () => {
    roundTrip("blocks:\n# before first\n- type: block\n");
  });

  it("comment inside a nested map before an entry", () => {
    roundTrip("screen:\n  # inside\n  width: 1920\n");
  });

  it("blank line inside a comment block stays blank (not a bare '#')", () => {
    roundTrip("a: 1\n# one\n\n# two\nb: 2\n");
  });

  it("comment after the last item of a sequence (attaches to next key)", () => {
    roundTrip("blocks:\n- a: 1\n# tail\nother: 2\n");
  });

  it("comment after the last entry of a seq item's map", () => {
    roundTrip("blocks:\n- a: 1\n  # tail\n- b: 2\n");
  });

  it("trailing comment on a map value stays on its line", () => {
    roundTrip("a: 1 # trail\nb: 2\n");
  });

  it("trailing comment plus follow-on comment lines", () => {
    roundTrip("a: 1 # trail\n  # more\nb: 2\n");
  });

  it("key-line comment on a block map value is preserved (may relocate below)", () => {
    const out = stable("screen: # side\n  width: 1920\n");
    expect(out).toContain("# side");
  });

  it("comment deeper than the following key is preserved (may relocate)", () => {
    const out = stable("screen:\n  width: 1920\n    # deep\nbehavior: 1\n");
    expect(out).toContain("# deep");
  });

  it("comment before a collection seq item's first key stays stable", () => {
    stable("blocks:\n- # my block\n  type: block\n");
  });
});
