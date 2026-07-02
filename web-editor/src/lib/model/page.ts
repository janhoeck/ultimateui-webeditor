import {
  UDocument,
  UMap,
  UNode,
  USeq,
  cloneNode,
  findEntry,
  getChild,
  isMap,
  isSeq,
  uscalar,
} from "../uiyaml";
import { resolveNumericValue } from "../expr";
import { getPath, getPathValue, removeAliased, setAliased } from "./paths";
import { BlockModel, BlockType, createBlockNode, offsetRawCoord } from "./block";

export interface ScreenSettings {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  cursorSize: number;
  cursorSpeed: number;
  cursorLayer: number | undefined;
  cursorUnicode: string;
}

/**
 * Typed view over a page document. All edits mutate the underlying UDocument
 * in place so serialization keeps every untouched byte identical.
 */
export class PageModel {
  constructor(readonly doc: UDocument) {
    if (!isMap(doc.root)) {
      // An empty document becomes an empty page on first edit.
      doc.root = { t: "map", entries: [] };
    }
  }

  root(): UMap {
    return this.doc.root as UMap;
  }

  name(): string {
    const v = getPathValue(this.root(), "name");
    return v === undefined || v === null ? "" : String(v);
  }

  setName(name: string): void {
    setAliased(this.root(), ["name"], "name", name, "str");
  }

  command(): string | undefined {
    const v = getPathValue(this.root(), "command");
    return v == null ? undefined : String(v);
  }

  /** String page property; empty string removes the key. */
  stringProp(path: string): string | undefined {
    const v = getPathValue(this.root(), path);
    return v == null ? undefined : String(v);
  }

  setStringProp(path: string, value: string): void {
    if (value.trim() === "") {
      removeAliased(this.root(), [path]);
      this.pruneEmpty(path);
    } else {
      setAliased(this.root(), [path], path, value, "str");
    }
  }

  boolProp(path: string, fallback = false): boolean {
    const v = getPathValue(this.root(), path);
    return typeof v === "boolean" ? v : fallback;
  }

  setBoolProp(path: string, value: boolean, fallback = false): void {
    if (value === fallback) {
      removeAliased(this.root(), [path]);
      this.pruneEmpty(path);
    } else {
      setAliased(this.root(), [path], path, value, "bool");
    }
  }

  numberProp(path: string): number | undefined {
    const v = getPathValue(this.root(), path);
    if (v == null || typeof v === "boolean") return undefined;
    return resolveNumericValue(v);
  }

  setNumberProp(path: string, value: number | undefined, kind: "int" | "float" = "int"): void {
    if (value === undefined) {
      removeAliased(this.root(), [path]);
      this.pruneEmpty(path);
    } else {
      // int props truncate up front so the in-memory value never disagrees
      // with what the emitter writes (QA-B6: 1920.5 vs `1920`)
      setAliased(this.root(), [path], path, kind === "int" ? Math.trunc(value) : value, kind);
    }
  }

  /** Remove now-empty ancestor maps of a dotted path (e.g. animation.open). */
  private pruneEmpty(path: string): void {
    const segs = path.split(".");
    while (segs.length > 1) {
      segs.pop();
      const parentPath = segs.join(".");
      const node = getPath(this.root(), parentPath);
      if (isMap(node) && node.entries.length === 0) {
        removeAliased(this.root(), [parentPath]);
      } else {
        break;
      }
    }
  }

  /** screen.* with plugin defaults (ED:214-231; height uses page-size 1080). */
  screen(): ScreenSettings {
    const root = this.root();
    const num = (path: string, alias: string | null, fallback: number): number => {
      const raw =
        getPathValue(root, path) ?? (alias ? getPathValue(root, alias) : undefined);
      if (raw === undefined || raw === null || typeof raw === "boolean") return fallback;
      return resolveNumericValue(raw) ?? fallback;
    };
    const cursorLayerRaw = num("screen.cursorLayer", "screen.cursor.layer", NaN);
    return {
      width: num("screen.width", null, 1920),
      height: num("screen.height", null, 1080),
      offsetX: num("screen.offsetX", null, 0),
      offsetY: num("screen.offsetY", null, 20),
      cursorSize: num("screen.cursorSize", "screen.cursor.size", 10),
      cursorSpeed: num("screen.cursorSpeed", "screen.cursor.speed", 1),
      cursorLayer: Number.isNaN(cursorLayerRaw) ? undefined : cursorLayerRaw,
      cursorUnicode: String(
        getPathValue(root, "screen.cursorUnicode") ??
          getPathValue(root, "screen.cursor.unicode") ??
          "",
      ),
    };
  }

  private blocksSeq(create = false): USeq | undefined {
    const root = this.root();
    const node = getChild(root, "blocks");
    if (isSeq(node)) return node;
    if (!create) return undefined;
    const seq: USeq = { t: "seq", items: [] };
    const existing = findEntry(root, "blocks");
    if (existing) {
      existing.value = seq;
    } else {
      root.entries.push({ key: uscalar("blocks", "str"), value: seq });
    }
    return seq;
  }

  blocks(): BlockModel[] {
    const seq = this.blocksSeq();
    if (!seq) return [];
    return seq.items.filter(isMap).map((m) => new BlockModel(m));
  }

  /**
   * Look up a block by its render path key: a top-level index optionally
   * followed by ".children.<i>" segments (e.g. "3", "0.children.1").
   * Malformed keys ("", "children.0") resolve to nothing (QA-B9).
   */
  blockByKey(key: string): BlockModel | undefined {
    if (!BLOCK_KEY_RE.test(key)) return undefined;
    const segs = key.split(".");
    let current: BlockModel | undefined = this.blocks()[Number(segs[0])];
    let i = 1;
    while (current && i < segs.length) {
      if (segs[i] !== "children" || segs[i + 1] === undefined) return undefined;
      current = current.children()[Number(segs[i + 1])];
      i += 2;
    }
    return current;
  }

  /** Highest top-level layer value (used to place new blocks in front). */
  maxLayer(): number {
    return this.blocks().reduce((max, b) => Math.max(max, b.layer()), 0);
  }

  addBlock(type: BlockType): BlockModel {
    const seq = this.blocksSeq(true)!;
    const node = createBlockNode(type, this.maxLayer() + 1);
    seq.items.push(node);
    return new BlockModel(node);
  }

  insertBlockNode(node: UMap, index?: number): BlockModel {
    const seq = this.blocksSeq(true)!;
    if (index === undefined || index >= seq.items.length) seq.items.push(node);
    else seq.items.splice(Math.max(0, index), 0, node);
    return new BlockModel(node);
  }

  removeBlock(index: number): UNode | undefined {
    const seq = this.blocksSeq();
    if (!seq) return undefined;
    const raw = rawMapIndex(seq, index);
    if (raw < 0) return undefined;
    return seq.items.splice(raw, 1)[0];
  }

  /**
   * Locate the sequence + RAW index containing the block at a path key.
   * Path keys count MAP items only (matching blocks()/render keys), so a
   * stray non-map item in `blocks:` can never shift which block is edited
   * or removed (QA-B9).
   */
  private locate(key: string): { seq: USeq; index: number } | undefined {
    if (!BLOCK_KEY_RE.test(key)) return undefined;
    const segs = key.split(".");
    let seq = this.blocksSeq();
    // Walk "i.children.j.children.k" → descend at every "children" boundary.
    for (let s = 0; seq && s + 2 < segs.length; s += 2) {
      if (segs[s + 1] !== "children") return undefined;
      const raw = rawMapIndex(seq, Number(segs[s]));
      const parent = raw >= 0 ? seq.items[raw] : undefined;
      if (!isMap(parent)) return undefined;
      const container = getChild(parent, "children");
      seq = isSeq(container) ? container : undefined;
    }
    if (!seq) return undefined;
    const index = rawMapIndex(seq, Number(segs[segs.length - 1]));
    if (index < 0) return undefined;
    return { seq, index };
  }

  removeBlockByKey(key: string): boolean {
    const loc = this.locate(key);
    if (!loc) return false;
    loc.seq.items.splice(loc.index, 1);
    return true;
  }

  /**
   * Remove several blocks at once. Removal is ordered numerically — children
   * before their parents, higher indices first — so earlier removals never
   * shift the indices of later ones (a lexicographic sort deletes block 11
   * when 9 and 10 were selected — QA-A3).
   */
  removeBlocksByKeys(keys: string[]): number {
    let removed = 0;
    for (const key of [...keys].sort(compareKeysForRemoval)) {
      if (this.removeBlockByKey(key)) removed++;
    }
    return removed;
  }

  /** Duplicate a block: deep clone appended at the end, offset by +10/+10. */
  duplicateBlockByKey(key: string): BlockModel | undefined {
    const loc = this.locate(key);
    if (!loc) return undefined;
    const source = loc.seq.items[loc.index];
    if (!isMap(source)) return undefined;
    const copy = cloneNode(source);
    loc.seq.items.push(copy);
    const model = new BlockModel(copy);
    // Offset without flattening raw expressions to literals (QA-A7).
    model.setXRaw(offsetRawCoord(model.xRaw(), model.x(), 10));
    model.setYRaw(offsetRawCoord(model.yRaw(), model.y(), 10));
    return model;
  }

  moveBlock(from: number, to: number): void {
    const seq = this.blocksSeq();
    if (!seq) return;
    const rawFrom = rawMapIndex(seq, from);
    if (rawFrom < 0) return;
    const [item] = seq.items.splice(rawFrom, 1);
    const rawTo = rawMapIndex(seq, Math.max(0, to));
    if (rawTo < 0) seq.items.push(item);
    else seq.items.splice(rawTo, 0, item);
  }
}

/** Valid block path key: "3", "0.children.1", ... */
const BLOCK_KEY_RE = /^\d+(?:\.children\.\d+)*$/;

/** Raw seq index of the i-th MAP item (path keys skip non-map items, QA-B9). */
function rawMapIndex(seq: USeq, filtered: number): number {
  if (!Number.isInteger(filtered) || filtered < 0) return -1;
  let count = -1;
  for (let i = 0; i < seq.items.length; i++) {
    if (isMap(seq.items[i])) {
      count++;
      if (count === filtered) return i;
    }
  }
  return -1;
}

/** Descending numeric path order: children before parents, high indices first. */
function compareKeysForRemoval(a: string, b: string): number {
  const as = a.split(".");
  const bs = b.split(".");
  const len = Math.min(as.length, bs.length);
  for (let i = 0; i < len; i++) {
    if (as[i] === bs[i]) continue;
    const an = Number(as[i]);
    const bn = Number(bs[i]);
    if (Number.isFinite(an) && Number.isFinite(bn)) return bn - an;
    return as[i] < bs[i] ? 1 : -1;
  }
  return bs.length - as.length;
}
