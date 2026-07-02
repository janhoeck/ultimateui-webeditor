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
  if (doc.commentBefore != null) pushComment(doc.commentBefore, 0, lines);
  if (doc.root != null) emitNode(doc.root, 0, lines);
  if (doc.comment != null) pushComment(doc.comment, 0, lines);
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
    // An empty comment line is a blank line between/after comment lines.
    lines.push(line === "" ? "" : " ".repeat(indent) + `#${line}`);
  }
}

/**
 * Push a content line with an optional trailing comment. Comments spanning
 * multiple lines put the first line on the content line and the rest as
 * full-line comments indented one level deeper (so they re-attach to the same
 * node on re-parse).
 */
function pushWithTrailing(
  base: string,
  comment: string | undefined,
  indent: number,
  lines: string[],
): void {
  if (comment == null) {
    lines.push(base);
    return;
  }
  const parts = comment.split("\n");
  if (parts[0] === "" && parts.length > 1) {
    lines.push(base);
    pushComment(parts.slice(1).join("\n"), indent + 2, lines);
    return;
  }
  lines.push(`${base} #${parts[0]}`);
  if (parts.length > 1) pushComment(parts.slice(1).join("\n"), indent + 2, lines);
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
  if (map.headComment != null) pushComment(map.headComment, indent, lines);
  for (const entry of map.entries) {
    if (entry.spaceBefore) lines.push("");
    if (entry.commentBefore != null) pushComment(entry.commentBefore, indent, lines);
    const key = scalarText(entry.key);
    const value = entry.value;
    if (value.t === "scalar") {
      const text = scalarText(value);
      pushWithTrailing(
        pad + key + ":" + (text === "" ? "" : ` ${text}`),
        entry.comment,
        indent,
        lines,
      );
    } else if (isEmptyCollection(value)) {
      pushWithTrailing(pad + key + `: ${flowText(value)}`, entry.comment, indent, lines);
    } else if (value.t === "map") {
      pushWithTrailing(pad + key + ":", entry.comment, indent, lines);
      emitMap(value, indent + 2, lines);
      if (entry.commentAfter != null) pushComment(entry.commentAfter, indent + 2, lines);
    } else {
      pushWithTrailing(pad + key + ":", entry.comment, indent, lines);
      // SnakeYAML block sequences are NOT indented relative to their key.
      emitSeq(value, indent, lines);
      if (entry.commentAfter != null) pushComment(entry.commentAfter, indent + 2, lines);
    }
  }
}

function emitSeq(seq: USeq, indent: number, lines: string[]): void {
  if (seq.items.length === 0) {
    lines.push(" ".repeat(indent) + "[]");
    return;
  }
  const pad = " ".repeat(indent);
  if (seq.headComment != null) pushComment(seq.headComment, indent, lines);
  for (const item of seq.items) {
    if (item.spaceBefore) lines.push("");
    if (item.commentBefore != null) pushComment(item.commentBefore, indent, lines);
    if (item.t === "scalar") {
      const text = scalarText(item);
      pushWithTrailing(pad + "-" + (text === "" ? "" : ` ${text}`), item.comment, indent, lines);
    } else if (isEmptyCollection(item)) {
      pushWithTrailing(pad + `- ${flowText(item)}`, item.comment, indent, lines);
    } else {
      // Emit the collection at indent+2, then splice "- " into the first line.
      const start = lines.length;
      emitNode(item, indent + 2, lines);
      if (lines.length === start) throw new UiYamlError("empty block collection item");
      lines[start] = pad + "- " + lines[start].slice(indent + 2);
      if (item.commentAfter != null) pushComment(item.commentAfter, indent + 2, lines);
    }
  }
}
