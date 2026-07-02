/**
 * In-memory representation of an UltimateUI YAML file.
 *
 * Design goals (see docs/superpowers/specs/2026-07-02-web-editor-design.md):
 * - Preserve everything: unknown keys, key order, int-vs-float style, quoting,
 *   private-use glyph characters, raw expressions, comments, blank lines.
 * - Scalars keep their exact `source` text (including quotes) and are emitted
 *   verbatim until modified; modified/new scalars are emitted using
 *   SnakeYAML-compatible formatting so output matches what the plugin's own
 *   save would produce.
 */

export type UScalarValue = string | number | boolean | null;

export type UScalarKind = "str" | "int" | "float" | "bool" | "null";

export type UScalarStyle = "plain" | "single" | "double";

/**
 * Comment/blank-line slots shared by all node kinds. They are only meaningful
 * when the node is a SEQUENCE ITEM (map entries carry their own slots on
 * UMapEntry) — except `headComment`, which applies to a collection that is a
 * map entry's value (comment lines between the `key:` line and the first
 * entry/item).
 */
interface UNodeComments {
  /** Blank line before this sequence item in the source. */
  spaceBefore?: boolean;
  /** Full-line comment(s) before this sequence item ('\n'-joined). */
  commentBefore?: string;
  /** Trailing comment on the item's own line (scalar / empty-collection items). */
  comment?: string;
  /** Full-line comment(s) after a block collection item's content. */
  commentAfter?: string;
  /** Comment lines between a `key:` line and this collection's first entry. */
  headComment?: string;
}

export interface UScalar extends UNodeComments {
  t: "scalar";
  value: UScalarValue;
  kind: UScalarKind;
  /**
   * Exact source text as written in the file (including quotes, if any).
   * Present only while the scalar is unmodified since parse; cleared/omitted
   * for new or edited values so the emitter re-formats them.
   */
  source?: string;
  /** Quoting style observed at parse time (informational). */
  style?: UScalarStyle;
}

export interface UMapEntry {
  key: UScalar;
  value: UNode;
  /** Blank line before this entry in the source. */
  spaceBefore?: boolean;
  /** Full-line comment(s) before this entry (raw text after '#', '\n'-joined). */
  commentBefore?: string;
  /** Trailing comment on the same line. */
  comment?: string;
  /** Full-line comment(s) after a block collection value's content. */
  commentAfter?: string;
}

export interface UMap extends UNodeComments {
  t: "map";
  entries: UMapEntry[];
  /** Rendered in flow style (`{}` / `{a: b}`). */
  flow?: boolean;
}

export interface USeq extends UNodeComments {
  t: "seq";
  items: UNode[];
  /** Rendered in flow style (`[]` / `[a, b]`). */
  flow?: boolean;
}

export type UNode = UScalar | UMap | USeq;

export interface UDocument {
  root: UNode | null;
  /** Newline convention of the source file; reused on save. */
  newline: "\n" | "\r\n";
  /** Whether the source file ended with a newline; reused on save. */
  trailingNewline: boolean;
  /** Full-line comment(s) before the document content (comments-only files). */
  commentBefore?: string;
  /** Full-line comment(s) after the document content. */
  comment?: string;
}

export class UiYamlError extends Error {}

// ---------------------------------------------------------------------------
// Constructors & helpers

export function uscalar(value: UScalarValue, kind?: UScalarKind): UScalar {
  const k: UScalarKind =
    kind ??
    (value === null
      ? "null"
      : typeof value === "boolean"
        ? "bool"
        : typeof value === "number"
          ? Number.isInteger(value)
            ? "int"
            : "float"
          : "str");
  return { t: "scalar", value, kind: k };
}

export function umap(entries: UMapEntry[] = [], flow?: boolean): UMap {
  return flow ? { t: "map", entries, flow } : { t: "map", entries };
}

export function useq(items: UNode[] = [], flow?: boolean): USeq {
  return flow ? { t: "seq", items, flow } : { t: "seq", items };
}

export function isScalar(node: UNode | null | undefined): node is UScalar {
  return node?.t === "scalar";
}

export function isMap(node: UNode | null | undefined): node is UMap {
  return node?.t === "map";
}

export function isSeq(node: UNode | null | undefined): node is USeq {
  return node?.t === "seq";
}

/** The string form of a map key. */
export function keyText(key: UScalar): string {
  return key.value === null ? "" : String(key.value);
}

/** Find a map entry by key text. */
export function findEntry(map: UMap, key: string): UMapEntry | undefined {
  return map.entries.find((e) => keyText(e.key) === key);
}

/** Get a child node by key text. */
export function getChild(map: UMap, key: string): UNode | undefined {
  return findEntry(map, key)?.value;
}

/** Deep-clone a UNode (verbatim sources and styles preserved). */
export function cloneNode<T extends UNode>(node: T): T {
  switch (node.t) {
    case "scalar":
      return { ...node };
    case "map":
      return {
        ...node,
        entries: (node as UMap).entries.map((e) => ({
          ...e,
          key: { ...e.key },
          value: cloneNode(e.value),
        })),
      };
    case "seq":
      return { ...node, items: (node as USeq).items.map(cloneNode) };
  }
}

/** Deep-convert a UNode to plain JS data (for rendering / inspection). */
export function toJS(node: UNode | null | undefined): unknown {
  if (node == null) return null;
  switch (node.t) {
    case "scalar":
      return node.value;
    case "map": {
      const out: Record<string, unknown> = {};
      for (const e of node.entries) out[keyText(e.key)] = toJS(e.value);
      return out;
    }
    case "seq":
      return node.items.map(toJS);
  }
}
