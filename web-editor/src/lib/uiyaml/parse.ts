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
  return { root, newline, trailingNewline };
}

type YNode = Scalar | YAMLMap | YAMLSeq;

function convertNode(node: unknown, src: string): UNode {
  if (yIsAlias(node)) {
    throw new UiYamlError("YAML anchors/aliases are not supported in UltimateUI files");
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
    if (valueNode && typeof valueNode === "object" && valueNode.comment != null) {
      entry.comment = valueNode.comment;
    }
    return entry;
  });
  const map: UMap = { t: "map", entries };
  if (node.flow) map.flow = true;
  return map;
}

function convertSeq(node: YAMLSeq, src: string): UNode {
  const items = node.items.map((item) =>
    item == null ? emptyScalar() : convertNode(item, src),
  );
  const seq: UNode = { t: "seq", items };
  if (node.flow) seq.flow = true;
  return seq;
}
