/**
 * Bukkit ConfigurationSection-style dotted-path access over the UNode tree,
 * with the alias tolerance the plugin's readers exhibit (see
 * reference/decompiled-semantics.md A.2).
 */

import {
  UMap,
  UMapEntry,
  UNode,
  UScalar,
  UScalarKind,
  UScalarValue,
  findEntry,
  getChild,
  isMap,
  isScalar,
  uscalar,
} from "../uiyaml";

/** Traverse a dotted path ("position.x") through nested maps. */
export function getPath(map: UMap, path: string): UNode | undefined {
  let node: UNode | undefined = map;
  for (const seg of path.split(".")) {
    if (!isMap(node)) return undefined;
    node = getChild(node, seg);
  }
  return node;
}

/** Scalar value at a dotted path, or undefined when absent / not a scalar. */
export function getPathValue(map: UMap, path: string): UScalarValue | undefined {
  const node = getPath(map, path);
  return isScalar(node) ? node.value : undefined;
}

/** First defined scalar value among alias paths (plugin fallback order). */
export function readAliased(map: UMap, paths: readonly string[]): UScalarValue | undefined {
  for (const p of paths) {
    const v = getPathValue(map, p);
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
}

/** The scalar NODE at the first defined alias path (kind/source inspection). */
export function readAliasedScalar(map: UMap, paths: readonly string[]): UScalar | undefined {
  for (const p of paths) {
    const node = getPath(map, p);
    if (isScalar(node) && node.value !== null) return node;
  }
  return undefined;
}

interface Located {
  parent: UMap;
  entry: UMapEntry;
}

/** Locate the map entry holding the scalar at a dotted path. */
function locateScalarEntry(map: UMap, path: string): Located | undefined {
  const segs = path.split(".");
  let cur: UNode | undefined = map;
  for (let i = 0; i < segs.length - 1; i++) {
    if (!isMap(cur)) return undefined;
    cur = getChild(cur, segs[i]);
  }
  if (!isMap(cur)) return undefined;
  const entry = findEntry(cur, segs[segs.length - 1]);
  if (!entry || !isScalar(entry.value)) return undefined;
  return { parent: cur, entry };
}

function freshScalar(value: UScalarValue, kind: UScalarKind): UScalar {
  // No `source`: forces SnakeYAML-style re-formatting on emit.
  return uscalar(value, kind);
}

function keyScalar(text: string): UScalar {
  return uscalar(text, "str");
}

/**
 * Write a scalar field. Updates the alias the file actually uses (first match
 * wins, minimizing the diff); creates the canonical nested path when absent.
 */
export function setAliased(
  map: UMap,
  aliasPaths: readonly string[],
  canonicalPath: string,
  value: UScalarValue,
  kind: UScalarKind,
): void {
  for (const p of aliasPaths) {
    const found = locateScalarEntry(map, p);
    if (found) {
      found.entry.value = freshScalar(value, kind);
      return;
    }
  }
  const segs = canonicalPath.split(".");
  let cur = map;
  for (let i = 0; i < segs.length - 1; i++) {
    const entry = findEntry(cur, segs[i]);
    if (entry && isMap(entry.value)) {
      cur = entry.value;
    } else if (entry) {
      // The path exists but as a non-map (`position: 5`): replace it in
      // place — appending a second `position:` key would emit YAML-invalid
      // duplicate keys (QA-B5).
      const created: UMap = { t: "map", entries: [] };
      entry.value = created;
      cur = created;
    } else {
      const created: UMap = { t: "map", entries: [] };
      cur.entries.push({ key: keyScalar(segs[i]), value: created });
      cur = created;
    }
  }
  const last = segs[segs.length - 1];
  const entry = findEntry(cur, last);
  if (entry) {
    entry.value = freshScalar(value, kind);
  } else {
    cur.entries.push({ key: keyScalar(last), value: freshScalar(value, kind) });
  }
}

/** Remove the entry at a dotted path (all aliases). Returns true if removed. */
export function removeAliased(map: UMap, aliasPaths: readonly string[]): boolean {
  let removed = false;
  for (const p of aliasPaths) {
    const segs = p.split(".");
    let cur: UNode | undefined = map;
    for (let i = 0; i < segs.length - 1; i++) {
      if (!isMap(cur)) break;
      cur = getChild(cur, segs[i]);
    }
    if (isMap(cur)) {
      const idx = cur.entries.findIndex(
        (e) => String(e.key.value) === segs[segs.length - 1],
      );
      if (idx >= 0) {
        cur.entries.splice(idx, 1);
        removed = true;
      }
    }
  }
  return removed;
}
