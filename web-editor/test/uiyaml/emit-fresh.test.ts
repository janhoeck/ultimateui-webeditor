import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { UNode } from "@/lib/uiyaml";
import { PLUGIN_SAVED_FIXTURES, readFixture } from "../fixtures";

/** Recursively delete verbatim `source` so every scalar is re-formatted. */
function stripSources(node: UNode | null): void {
  if (node == null) return;
  switch (node.t) {
    case "scalar":
      delete node.source;
      break;
    case "map":
      for (const e of node.entries) {
        delete e.key.source;
        stripSources(e.value);
      }
      break;
    case "seq":
      for (const item of node.items) stripSources(item);
      break;
  }
}

/**
 * The plugin-saved fixtures are exactly what SnakeYAML dumps. If our
 * from-scratch scalar formatting (no verbatim source available — the "edited
 * value" path) matches SnakeYAML, re-emitting a source-stripped tree must
 * still reproduce the file byte-for-byte.
 */
describe("fresh emission matches SnakeYAML style (no verbatim sources)", () => {
  for (const fixture of PLUGIN_SAVED_FIXTURES) {
    it(fixture, () => {
      const src = readFixture(fixture);
      const doc = parseUiDocument(src);
      stripSources(doc.root);
      expect(serializeUiDocument(doc)).toBe(src);
    });
  }
});
