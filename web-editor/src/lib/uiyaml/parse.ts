import {
  parseDocument,
  isScalar as yIsScalar,
  isMap as yIsMap,
  isSeq as yIsSeq,
  isAlias as yIsAlias,
  Scalar,
  YAMLMap,
  YAMLSeq,
} from "yaml";
import {
  UDocument,
  UMap,
  UMapEntry,
  UNode,
  UScalar,
  UScalarStyle,
  USeq,
  UiYamlError,
} from "./tree";
import { classifyPlainScalar } from "./scalars";

/**
 * Parse an UltimateUI YAML file into a lossless UDocument.
 *
 * Parsing uses the failsafe schema (every scalar is a string) so that scalar
 * resolution can be done with SnakeYAML 1.1 rules (see scalars.ts) instead of
 * the library's YAML 1.2 rules, which disagree on inputs that actually occur
 * in these files (`080808`, `000000`, `on`, ...).
 */
export function parseUiDocument(src: string): UDocument {
  const newline: "\n" | "\r\n" = src.includes("\r\n") ? "\r\n" : "\n";
  const trailingNewline = /\r?\n$/.test(src);
  const doc = parseDocument(src, {
    schema: "failsafe",
    uniqueKeys: false,
  });
  const fatal = doc.errors.filter((e) => e.name === "YAMLParseError");
  if (fatal.length > 0) {
    throw new UiYamlError(`YAML parse error: ${fatal[0].message}`);
  }
  const root = doc.contents == null ? null : convertNode(doc.contents, src);
  const out: UDocument = { root, newline, trailingNewline };
  if (doc.commentBefore != null) out.commentBefore = doc.commentBefore;
  if (doc.comment != null) out.comment = doc.comment;
  return out;
}

type YNode = Scalar | YAMLMap | YAMLSeq;

function convertNode(node: unknown, src: string): UNode {
  if (yIsAlias(node)) {
    throw new UiYamlError("YAML anchors/aliases are not supported in UltimateUI files");
  }
  // Anchors would be silently stripped on re-emit (byte-altering the file) —
  // reject them loudly like aliases (QA-G6).
  if (node && typeof node === "object" && (node as YNode).anchor) {
    throw new UiYamlError(
      `YAML anchors/aliases are not supported in UltimateUI files (found &${(node as YNode).anchor})`,
    );
  }
  if (yIsScalar(node)) return convertScalar(node as Scalar, src);
  if (yIsMap(node)) return convertMap(node as YAMLMap, src);
  if (yIsSeq(node)) return convertSeq(node as YAMLSeq, src);
  throw new UiYamlError(`Unsupported YAML node: ${String(node)}`);
}

function styleOf(node: Scalar): UScalarStyle {
  switch (node.type) {
    case Scalar.QUOTE_SINGLE:
      return "single";
    case Scalar.QUOTE_DOUBLE:
      return "double";
    default:
      return "plain";
  }
}

function convertScalar(node: Scalar, src: string): UScalar {
  const style = styleOf(node);
  if (node.type === Scalar.BLOCK_LITERAL || node.type === Scalar.BLOCK_FOLDED) {
    // No fixture uses block scalars; represent the data, re-emit as quoted.
    return { t: "scalar", value: String(node.value ?? ""), kind: "str", style: "plain" };
  }
  const raw =
    node.range != null ? src.slice(node.range[0], node.range[1]) : undefined;
  // With the failsafe schema every scalar value is a string.
  const text = String(node.value ?? "");
  const scalar: UScalar =
    style === "plain"
      ? { t: "scalar", ...classifyPlainScalar(text), style }
      : { t: "scalar", value: text, kind: "str", style };
  // Keep verbatim source for single-line scalars so unedited values round-trip
  // byte-for-byte. Multi-line (folded) scalars are re-emitted from the value.
  if (raw !== undefined && !/[\r\n]/.test(raw)) scalar.source = raw;
  return scalar;
}

function emptyScalar(): UScalar {
  return { t: "scalar", value: null, kind: "null", style: "plain", source: "" };
}

function convertKey(key: unknown, src: string): UScalar {
  if (key == null) return emptyScalar();
  if (!yIsScalar(key)) throw new UiYamlError("Non-scalar mapping keys are not supported");
  return convertScalar(key as Scalar, src);
}

function isEmptyCollection(node: UNode): boolean {
  return (
    (node.t === "map" && node.entries.length === 0) ||
    (node.t === "seq" && node.items.length === 0)
  );
}

function convertMap(node: YAMLMap, src: string): UMap {
  const entries: UMapEntry[] = node.items.map((pair) => {
    const key = convertKey(pair.key, src);
    const value = pair.value == null ? emptyScalar() : convertNode(pair.value, src);
    const entry: UMapEntry = { key, value };
    const keyNode = pair.key as Scalar | null;
    if (keyNode && typeof keyNode === "object") {
      if (keyNode.spaceBefore) entry.spaceBefore = true;
      if (keyNode.commentBefore != null) entry.commentBefore = keyNode.commentBefore;
    }
    const valueNode = pair.value as YNode | null;
    if (valueNode && typeof valueNode === "object") {
      // Comment routing depends on the value's shape: for scalars (and empty
      // collections, which emit inline) `comment` is a same-line trailing
      // comment; for non-empty block collections it holds full-line comments
      // AFTER the collection's content (re-emitting those on the key line
      // would corrupt the file — QA-G1).
      const blockCollection = value.t !== "scalar" && !isEmptyCollection(value);
      if (valueNode.comment != null) {
        if (blockCollection) entry.commentAfter = valueNode.comment;
        else entry.comment = valueNode.comment;
      }
      if (valueNode.commentBefore != null) {
        if (blockCollection) {
          // Comment on the `key:` line or between it and the first entry.
          (value as UMap | USeq).headComment = valueNode.commentBefore;
        } else {
          entry.commentBefore =
            entry.commentBefore == null
              ? valueNode.commentBefore
              : `${entry.commentBefore}\n${valueNode.commentBefore}`;
        }
      }
    }
    return entry;
  });
  const map: UMap = { t: "map", entries };
  if (node.flow) map.flow = true;
  return map;
}

function convertSeq(node: YAMLSeq, src: string): USeq {
  const items = node.items.map((item) => {
    const u = item == null ? emptyScalar() : convertNode(item, src);
    const yNode = item as YNode | null;
    if (yNode && typeof yNode === "object") {
      if (yNode.spaceBefore) u.spaceBefore = true;
      if (yNode.commentBefore != null) u.commentBefore = yNode.commentBefore;
      if (yNode.comment != null) {
        // Same routing as map values: trailing for scalar/inline items,
        // after-content for block collection items.
        if (u.t !== "scalar" && !isEmptyCollection(u)) u.commentAfter = yNode.comment;
        else u.comment = yNode.comment;
      }
    }
    return u;
  });
  const seq: USeq = { t: "seq", items };
  if (node.flow) seq.flow = true;
  return seq;
}
