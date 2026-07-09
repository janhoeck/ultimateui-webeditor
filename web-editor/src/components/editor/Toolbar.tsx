"use client";

import { useEffect } from "react";
import {
  AlignCenterHorizontal,
  Clapperboard,
  Grid3x3,
  Image as ImageIcon,
  MousePointer2,
  MousePointerClick,
  PaintBucket,
  Pipette,
  Scaling,
  Type,
  ZoomIn,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { isEditableEventTarget } from "@/lib/utils";
import { GRID_SIZES } from "@/lib/render";
import { EditorTool, useEditorStore } from "@/store/editor";

const TOOLS: { id: EditorTool; icon: typeof MousePointer2; label: string; hotkey?: string; disabled?: boolean }[] = [
  { id: "move", icon: MousePointer2, label: "Move (V) — drag elements, Shift snaps", hotkey: "v" },
  { id: "scale", icon: Scaling, label: "Scale (S) — drag handles, Shift proportional", hotkey: "s" },
  { id: "align", icon: AlignCenterHorizontal, label: "Align (A) — align selection to page", hotkey: "a" },
  { id: "fill", icon: PaintBucket, label: "Fill (F) — apply active color", hotkey: "f" },
  { id: "picker", icon: Pipette, label: "Picker (I) — copy element color", hotkey: "i" },
  { id: "zoom", icon: ZoomIn, label: "Zoom (Z) — click to zoom, Alt/right-click out", hotkey: "z" },
  { id: "text", icon: Type, label: "Text (T) — click a text element to edit", hotkey: "t" },
  { id: "action", icon: MousePointerClick, label: "Actions — click an element to edit its click actions" },
  { id: "animation", icon: Clapperboard, label: "Animation — keyframe timeline for the selected element" },
];

export function Toolbar() {
  const store = useEditorStore();

  useEffect(() => {
    useEditorStore.getState().restoreGridPrefs();
    useEditorStore.getState().restoreReferencePrefs();
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableEventTarget(e.target)) return;
      if (e.key.toLowerCase() === "g") {
        useEditorStore.getState().toggleGrid();
        return;
      }
      if (e.key.toLowerCase() === "h") {
        useEditorStore.getState().toggleReference();
        return;
      }
      const tool = TOOLS.find((t) => !t.disabled && t.hotkey === e.key.toLowerCase());
      if (tool) useEditorStore.getState().setTool(tool.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-zinc-800 bg-[#101114] py-2">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = store.tool === tool.id;
          return (
            <Tooltip key={tool.id}>
              <TooltipTrigger asChild>
                <button
                  data-testid={`tool-${tool.id}`}
                  disabled={tool.disabled}
                  aria-label={tool.label}
                  aria-pressed={active}
                  className={`grid h-8 w-8 place-items-center rounded-md transition-colors ${
                    active
                      ? "bg-sky-500/20 text-sky-300"
                      : tool.disabled
                        ? "text-zinc-700"
                        : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  }`}
                  onClick={() => !tool.disabled && store.setTool(tool.id)}
                >
                  <Icon className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                {tool.label}
              </TooltipContent>
            </Tooltip>
          );
        })}
        <div className="mt-1 flex flex-col items-center gap-1 border-t border-zinc-800 pt-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                data-testid="grid-toggle"
                aria-label="Grid (G) — snap moving/scaling to a fixed grid"
                aria-pressed={store.gridEnabled}
                className={`grid h-8 w-8 place-items-center rounded-md transition-colors ${
                  store.gridEnabled
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                }`}
                onClick={() => store.toggleGrid()}
              >
                <Grid3x3 className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Grid (G) — snap moving/scaling to a fixed grid
            </TooltipContent>
          </Tooltip>
          <select
            data-testid="grid-size"
            aria-label="Grid size"
            className="w-9 rounded border border-zinc-800 bg-[#101114] px-0.5 py-0.5 text-center text-[10px] text-zinc-400"
            value={store.gridSize}
            onChange={(e) => store.setGridSize(Number(e.target.value))}
          >
            {GRID_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-1 flex flex-col items-center gap-1 border-t border-zinc-800 pt-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                data-testid="reference-toggle"
                aria-label="HUD reference (H) — faint Minecraft screenshot behind the canvas"
                aria-pressed={store.referenceEnabled}
                className={`grid h-8 w-8 place-items-center rounded-md transition-colors ${
                  store.referenceEnabled
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                }`}
                onClick={() => store.toggleReference()}
              >
                <ImageIcon className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              HUD reference (H) — shows where the hotbar sits (a guide; exact
              size depends on the player&apos;s GUI scale)
            </TooltipContent>
          </Tooltip>
          <Popover>
            <PopoverTrigger asChild>
              <button
                data-testid="reference-opacity"
                aria-label="HUD reference opacity"
                disabled={!store.referenceEnabled}
                className="w-9 rounded border border-zinc-800 bg-[#101114] px-0.5 py-0.5 text-center text-[10px] text-zinc-400 hover:text-zinc-100 disabled:opacity-40"
              >
                {Math.round(store.referenceOpacity * 100)}%
              </button>
            </PopoverTrigger>
            <PopoverContent side="right" align="end" className="w-48">
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">Opacity</span>
                <Slider
                  data-testid="reference-opacity-slider"
                  min={0}
                  max={100}
                  step={5}
                  value={[Math.round(store.referenceOpacity * 100)]}
                  onValueChange={(v) => store.setReferenceOpacity((v[0] ?? 0) / 100)}
                  className="flex-1"
                />
                <span className="w-8 text-right text-xs tabular-nums text-zinc-300">
                  {Math.round(store.referenceOpacity * 100)}%
                </span>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <div className="mt-auto flex flex-col items-center gap-1 pb-1">
          <label
            title="Active color (Fill tool)"
            className="block h-7 w-7 cursor-pointer overflow-hidden rounded-md border border-zinc-700"
            style={{ backgroundColor: `#${store.activeColor}` }}
          >
            <input
              type="color"
              aria-label="Active color"
              className="h-0 w-0 opacity-0"
              value={`#${store.activeColor}`}
              onChange={(e) => store.setActiveColor(e.target.value.slice(1))}
            />
          </label>
        </div>
      </div>
    </TooltipProvider>
  );
}
