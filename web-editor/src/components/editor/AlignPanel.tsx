"use client";

import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
} from "lucide-react";
import { IMAGE_VISUAL_OFFSET_X } from "@/lib/render";
import { useActivePage, useEditorStore } from "@/store/editor";

type AlignOp = "h-left" | "h-center" | "h-right" | "v-top" | "v-center" | "v-bottom";

const OPS: { id: AlignOp; icon: typeof AlignStartVertical; label: string }[] = [
  { id: "h-left", icon: AlignStartVertical, label: "Align left" },
  { id: "h-center", icon: AlignCenterVertical, label: "Align horizontal center" },
  { id: "h-right", icon: AlignEndVertical, label: "Align right" },
  { id: "v-top", icon: AlignStartHorizontal, label: "Align top" },
  { id: "v-center", icon: AlignCenterHorizontal, label: "Align vertical center" },
  { id: "v-bottom", icon: AlignEndHorizontal, label: "Align bottom" },
];

/** Floating page-alignment actions, shown while the Align tool is active. */
export function AlignPanel() {
  const page = useActivePage();
  const store = useEditorStore();
  if (!page || store.tool !== "align" || store.selection.length === 0) return null;

  const apply = (op: AlignOp) => {
    const screen = page.screen();
    store.beginEdit();
    for (const key of store.selection) {
      // Page-relative alignment applies to top-level elements only.
      if (key.includes(".")) continue;
      const block = page.blockByKey(key);
      if (!block || block.locked()) continue;
      // Never overwrite expression coordinates with flattened literals
      // (QA-E6/QA-A7): alignment writes absolute numbers, so blocks whose
      // target axis is expression-driven are skipped.
      const horizontal = op.startsWith("h-");
      const raw = horizontal ? block.xRaw() : block.yRaw();
      if (typeof raw === "string" && !/^[-+]?[0-9]+(?:\.[0-9]+)?$/.test(raw.trim())) {
        continue;
      }
      const w = Math.abs(block.width());
      const h = Math.abs(block.height());
      // Compact image visuals render +29 X of their file coordinate
      // (IMAGE_VISUAL_OFFSET_X): align the visible art, not the file box.
      const dx = block.type() === "image" ? IMAGE_VISUAL_OFFSET_X : 0;
      switch (op) {
        case "h-left":
          block.setX(-dx);
          break;
        case "h-center":
          block.setX(Math.round((screen.width - w) / 2 - dx));
          break;
        case "h-right":
          block.setX(Math.round(screen.width - w - dx));
          break;
        case "v-top":
          block.setY(0);
          break;
        case "v-center":
          block.setY(Math.round((screen.height - h) / 2));
          break;
        case "v-bottom":
          block.setY(Math.round(screen.height - h));
          break;
      }
    }
    store.commitEdit();
  };

  return (
    <div
      data-testid="align-panel"
      className="absolute left-1/2 top-3 z-40 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-zinc-800 bg-[#101114]/95 p-1 shadow-xl"
    >
      {OPS.map((op) => {
        const Icon = op.icon;
        return (
          <button
            key={op.id}
            title={op.label}
            data-testid={`align-${op.id}`}
            className="grid h-7 w-7 place-items-center rounded text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
            onClick={() => apply(op.id)}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}
    </div>
  );
}
