import { describe, it, expect } from "vitest";
import { parse } from "yaml";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import {
  PLUGIN_SAVED_FIXTURES,
  HAND_AUTHORED_FIXTURES,
  readFixture,
} from "../fixtures";

/**
 * Tier 1 — plugin-saved files were emitted by the plugin's SnakeYAML dump.
 * Our serializer mirrors that emitter, so an unedited load->save must be
 * byte-identical (including CRLF line endings and private-use glyph chars).
 */
describe("golden round-trip: byte-identical (plugin-saved fixtures)", () => {
  for (const fixture of PLUGIN_SAVED_FIXTURES) {
    it(fixture, () => {
      const src = readFixture(fixture);
      const doc = parseUiDocument(src);
      expect(serializeUiDocument(doc)).toBe(src);
    });
  }
});

/**
 * Tier 2 — hand-authored files (jar resources) use styles the plugin itself
 * would not preserve on save (indented sequences, blank lines). We require
 * data-lossless round-trip plus a stable fixed point: emit(parse(emit(x))) === emit(x).
 */
describe("golden round-trip: data-lossless (hand-authored fixtures)", () => {
  for (const fixture of HAND_AUTHORED_FIXTURES) {
    it(fixture, () => {
      const src = readFixture(fixture);
      const out = serializeUiDocument(parseUiDocument(src));
      expect(parse(out, { uniqueKeys: false, version: "1.1" })).toEqual(
        parse(src, { uniqueKeys: false, version: "1.1" }),
      );
      const again = serializeUiDocument(parseUiDocument(out));
      expect(again).toBe(out);
    });
  }
});
