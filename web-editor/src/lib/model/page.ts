import {
  UDocument,
  UMap,
  UNode,
  USeq,
  findEntry,
  getChild,
  isMap,
  isSeq,
  uscalar,
} from "../uiyaml";
import { resolveNumericValue } from "../expr";
import { getPathValue, setAliased } from "./paths";
import { BlockModel, BlockType, createBlockNode } from "./block";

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
    if (!seq || index < 0 || index >= seq.items.length) return undefined;
    return seq.items.splice(index, 1)[0];
  }

  moveBlock(from: number, to: number): void {
    const seq = this.blocksSeq();
    if (!seq) return;
    if (from < 0 || from >= seq.items.length) return;
    const [item] = seq.items.splice(from, 1);
    seq.items.splice(Math.max(0, Math.min(to, seq.items.length)), 0, item);
  }
}
