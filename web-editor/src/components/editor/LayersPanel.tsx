"use client";

import { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  Box,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Lock,
  LockOpen,
  MousePointerClick,
  Square,
  SquareDashed,
  Type,
} from "lucide-react";
import { BlockModel, BlockType } from "@/lib/model";
import { stripMcTags } from "@/lib/text";
import { useActivePage, useEditorStore } from "@/store/editor";

const TYPE_ICONS: Record<BlockType, typeof Box> = {
  block: Square,
  rounded: Square,
  block_rounded: Square,
  text: Type,
  image: ImageIcon,
  item: Box,
  hitbox: SquareDashed,
};

function rowLabel(block: BlockModel): string {
  const name = block.name();
  if (name) return name;
  if (block.type() === "text") {
    const text = stripMcTags(block.text() ?? "");
    if (text.trim()) return text.slice(0, 24);
  }
  return block.id() ?? block.type();
}

interface Row {
  key: string;
  index: number;
  block: BlockModel;
  layer: number;
}

export function LayersPanel() {
  const page = useActivePage();
  const store = useEditorStore();

  const rows: Row[] = useMemo(() => {
    if (!page) return [];
    return page
      .blocks()
      .map((block, index) => ({ key: String(index), index, block, layer: block.layer() }))
      .sort((a, b) => (b.layer !== a.layer ? b.layer - a.layer : b.index - a.index));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.doc, store.version]);

  if (!page) return null;

  /**
   * Move a row in z-order. Distinct neighbor layers get a value strictly
   * between them; when layer values tie (the default 0-0-0 case, where a
   * midpoint is a no-op — QA-E3) the block is repositioned in DOCUMENT order
   * instead, which is the tie-breaker the renderer uses.
   */
  const moveZ = (row: Row, dir: "up" | "down") => {
    const pos = rows.findIndex((r) => r.key === row.key);
    const neighbor = rows[pos + (dir === "up" ? -1 : 1)];
    if (!neighbor) return;
    const beyond = rows[pos + (dir === "up" ? -2 : 2)];
    store.beginEdit();
    if (beyond && beyond.layer !== neighbor.layer) {
      row.block.setLayer((neighbor.layer + beyond.layer) / 2);
    } else if (!beyond && neighbor.layer !== row.layer) {
      row.block.setLayer(neighbor.layer + (dir === "up" ? 1 : -1));
    } else {
      if (row.layer !== neighbor.layer) row.block.setLayer(neighbor.layer);
      page.moveBlock(row.index, neighbor.index);
      // document indices shifted: keep the moved row selected under its new key
      if (store.selection.includes(row.key)) {
        store.setSelection([String(neighbor.index)]);
      } else if (store.selection.length > 0) {
        store.clearSelection();
      }
    }
    store.commitEdit();
  };

  return (
    <div className="flex flex-col">
      <div className="border-b border-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-200">
        Layers <span className="text-zinc-500">({rows.length})</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {rows.map((row) => {
          const Icon =
            row.block.itemToken() !== undefined
              ? MousePointerClick
              : TYPE_ICONS[row.block.type()];
          const selected = store.selection.includes(row.key);
          const visible = row.block.visible();
          const locked = row.block.locked();
          return (
            <div
              key={row.key}
              data-testid={`layer-row-${row.key}`}
              className={`group flex cursor-pointer items-center gap-2 border-b border-zinc-900 px-2 py-1.5 text-xs ${
                selected ? "bg-sky-500/15 text-sky-100" : "text-zinc-300 hover:bg-zinc-900"
              }`}
              onClick={(e) => {
                if (e.shiftKey) store.toggleSelected(row.key);
                else store.setSelection([row.key]);
              }}
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span className="min-w-0 flex-1 truncate">{rowLabel(row.block)}</span>
              <span className="font-mono text-[10px] text-zinc-600">{row.layer}</span>
              <button
                title="Move up"
                className="rounded p-0.5 text-zinc-500 opacity-0 hover:bg-zinc-800 hover:text-zinc-200 focus-visible:opacity-100 group-hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  moveZ(row, "up");
                }}
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                title="Move down"
                className="rounded p-0.5 text-zinc-500 opacity-0 hover:bg-zinc-800 hover:text-zinc-200 focus-visible:opacity-100 group-hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  moveZ(row, "down");
                }}
              >
                <ArrowDown className="h-3 w-3" />
              </button>
              <button
                title="Toggle visibility"
                className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                onClick={(e) => {
                  e.stopPropagation();
                  store.beginEdit();
                  row.block.setVisible(!visible);
                  store.commitEdit();
                }}
              >
                {visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 text-amber-400" />}
              </button>
              <button
                title="Toggle lock"
                className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                onClick={(e) => {
                  e.stopPropagation();
                  store.beginEdit();
                  row.block.setLocked(!locked);
                  store.commitEdit();
                }}
              >
                {locked ? <Lock className="h-3 w-3 text-amber-400" /> : <LockOpen className="h-3 w-3" />}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
