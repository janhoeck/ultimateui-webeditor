import { UDocument, UMap, UNode, UScalar, USeq, UiYamlError } from "./tree";
import { formatScalarValue } from "./scalars";

/**
 * Serialize a UDocument the way the plugin itself would: SnakeYAML block
 * style, indent 2, zero-indented sequences, no line wrapping, allowUnicode.
 * Unmodified scalars are emitted from their verbatim `source`; everything
 * else uses SnakeYAML-compatible formatting (see scalars.ts).
 */
export function serializeUiDocument(doc: UDocument): string {
  const lines: string[] = [];
  if (doc.root != null) emitNode(doc.root, 0, lines);
  let text = lines.join(doc.newline);
  if (doc.trailingNewline && text.length > 0) text += doc.newline;
  return text;
}

function scalarText(scalar: UScalar): string {
  if (scalar.source !== undefined) return scalar.source;
  return formatScalarValue(scalar.kind, scalar.value);
}

function isEmptyCollection(node: UNode): boolean {
  return (
    (node.t === "map" && node.entries.length === 0) ||
    (node.t === "seq" && node.items.length === 0)
  );
}

function flowText(node: UNode): string {
  switch (node.t) {
    case "scalar":
      return scalarText(node);
    case "map":
      if (node.entries.length === 0) return "{}";
      return `{${node.entries
        .map((e) => `${scalarText(e.key)}: ${flowText(e.value)}`)
        .join(", ")}}`;
    case "seq":
      if (node.items.length === 0) return "[]";
      return `[${node.items.map(flowText).join(", ")}]`;
  }
}

function emitNode(node: UNode, indent: number, lines: string[]): void {
  switch (node.t) {
    case "scalar":
      lines.push(" ".repeat(indent) + scalarText(node));
      break;
    case "map":
      emitMap(node, indent, lines);
      break;
    case "seq":
      emitSeq(node, indent, lines);
      break;
  }
}

function pushComment(comment: string, indent: number, lines: string[]): void {
  for (const line of comment.split("\n")) {
    lines.push(line === "" ? "#" : " ".repeat(indent) + `#${line}`);
  }
}

function emitMap(map: UMap, indent: number, lines: string[]): void {
  // SnakeYAML block-style dump: flow only ever appears for EMPTY collections
  // ({} / []); a collection that gains items switches to block style, exactly
  // like the plugin's own save.
  if (map.entries.length === 0) {
    lines.push(" ".repeat(indent) + "{}");
    return;
  }
  const pad = " ".repeat(indent);
  for (const entry of map.entries) {
    if (entry.spaceBefore) lines.push("");
    if (entry.commentBefore != null) pushComment(entry.commentBefore, indent, lines);
    const key = scalarText(entry.key);
    const value = entry.value;
    const trailing = entry.comment != null ? ` #${entry.comment}` : "";
    if (value.t === "scalar") {
      const text = scalarText(value);
      lines.push(pad + key + ":" + (text === "" ? "" : ` ${text}`) + trailing);
    } else if (isEmptyCollection(value)) {
      lines.push(pad + key + `: ${flowText(value)}` + trailing);
    } else if (value.t === "map") {
      lines.push(pad + key + ":" + trailing);
      emitMap(value, indent + 2, lines);
    } else {
      lines.push(pad + key + ":" + trailing);
      // SnakeYAML block sequences are NOT indented relative to their key.
      emitSeq(value, indent, lines);
    }
  }
}

function emitSeq(seq: USeq, indent: number, lines: string[]): void {
  if (seq.items.length === 0) {
    lines.push(" ".repeat(indent) + "[]");
    return;
  }
  const pad = " ".repeat(indent);
  for (const item of seq.items) {
    if (item.t === "scalar") {
      const text = scalarText(item);
      lines.push(pad + "-" + (text === "" ? "" : ` ${text}`));
    } else if (isEmptyCollection(item)) {
      lines.push(pad + `- ${flowText(item)}`);
    } else {
      // Emit the collection at indent+2, then splice "- " into the first line.
      const start = lines.length;
      emitNode(item, indent + 2, lines);
      if (lines.length === start) throw new UiYamlError("empty block collection item");
      lines[start] = pad + "- " + lines[start].slice(indent + 2);
    }
  }
}
