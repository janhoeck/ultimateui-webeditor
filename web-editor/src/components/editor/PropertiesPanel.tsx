"use client";

import { ReactNode, useCallback, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BlockModel, fileOpacityToUi, uiOpacityToFile } from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

/** Text input that shows a raw value and commits on Enter/blur. */
function RawField({
  id,
  label,
  value,
  onCommit,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onCommit: (text: string) => void;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  if (prevValue !== value) {
    // Adjust state during render when the underlying model value changes.
    setPrevValue(value);
    setText(value);
  }
  const commit = useCallback(() => {
    if (text !== value) onCommit(text);
  }, [text, value, onCommit]);
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1 block text-[11px] text-zinc-400">
        {label}
      </Label>
      <Input
        id={id}
        value={text}
        className="h-7 px-2 font-mono text-xs"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commit();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setText(value);
          }
          e.stopPropagation();
        }}
        onBlur={commit}
      />
    </div>
  );
}

function rawText(v: string | number | boolean | null | undefined): string {
  if (v === undefined || v === null) return "";
  return String(v);
}

/** Raw display value including the file's float style (94 -> "94.0"). */
function numText(block: BlockModel, raw: unknown, fallback = ""): string {
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw === "number" && Number.isInteger(raw)) {
    // Mirror how the value is stored: float kinds display with .0
    return `${raw}.0`;
  }
  return String(raw);
}

export function PropertiesPanel() {
  const page = useActivePage();
  const store = useEditorStore();
  const key = store.selection.length === 1 ? store.selection[0] : undefined;
  const block = key && page ? page.blockByKey(key) : undefined;

  if (!page || store.selection.length === 0) {
    return (
      <div className="p-3 text-xs text-zinc-500">
        Select an element to edit its properties.
      </div>
    );
  }
  if (!block) {
    return (
      <div className="p-3 text-xs text-zinc-500">
        {store.selection.length} elements selected — use Align or drag to move them
        together.
      </div>
    );
  }

  const edit = (fn: (b: BlockModel) => void) => {
    store.beginEdit();
    fn(block);
    store.commitEdit();
  };

  const rows: ReactNode = (
    <div className="grid grid-cols-2 gap-2 p-3">
      <RawField
        id="prop-id"
        label="ID"
        value={block.id() ?? ""}
        onCommit={(t) => edit((b) => b.setId(t))}
        className="col-span-2"
      />
      <RawField
        id="prop-name"
        label="Name"
        value={block.name() ?? ""}
        onCommit={(t) => edit((b) => b.setName(t))}
        className="col-span-2"
      />
      <RawField
        id="prop-x"
        label="X"
        value={numText(block, block.xRaw(), "0")}
        onCommit={(t) => edit((b) => b.setXRaw(t))}
      />
      <RawField
        id="prop-y"
        label="Y"
        value={numText(block, block.yRaw(), "0")}
        onCommit={(t) => edit((b) => b.setYRaw(t))}
      />
      <RawField
        id="prop-w"
        label="Width"
        value={numText(block, block.widthRaw(), "20")}
        onCommit={(t) => edit((b) => b.setWidthRaw(t))}
      />
      <RawField
        id="prop-h"
        label="Height"
        value={numText(block, block.heightRaw(), "20")}
        onCommit={(t) => edit((b) => b.setHeightRaw(t))}
      />
      <RawField
        id="prop-layer"
        label="Layer"
        value={numText(block, block.raw(["layer", "size.depth", "depth"]), "0")}
        onCommit={(t) => edit((b) => b.setLayerRaw(t))}
      />
      <RawField
        id="prop-rotation"
        label="Rotation"
        value={numText(block, block.raw(["rotation", "rotate"]), "0")}
        onCommit={(t) => edit((b) => b.setRotationRaw(t))}
      />
      <RawField
        id="prop-opacity"
        label="Opacity"
        value={String(fileOpacityToUi(block.opacity()))}
        onCommit={(t) => {
          const n = parseFloat(t);
          if (Number.isFinite(n)) edit((b) => b.setOpacity(uiOpacityToFile(n)));
        }}
      />
      <div>
        <Label htmlFor="prop-color" className="mb-1 block text-[11px] text-zinc-400">
          Color hex
        </Label>
        <div className="flex items-center gap-1">
          <input
            type="color"
            aria-label="Color picker"
            className="h-7 w-8 shrink-0 cursor-pointer rounded border border-zinc-700 bg-transparent"
            value={`#${block.colorHex() ?? "ffffff"}`}
            onChange={(e) => edit((b) => b.setColorHex(e.target.value))}
          />
          <ColorHexInput
            value={block.colorHex() ?? ""}
            onCommit={(t) => edit((b) => b.setColorHex(t))}
          />
        </div>
      </div>
      {block.type() === "text" && (
        <>
          <RawField
            id="prop-text"
            label="Text"
            value={rawText(block.text())}
            onCommit={(t) => edit((b) => b.setText(t))}
            className="col-span-2"
          />
          <RawField
            id="prop-font"
            label="Font"
            value={block.font() ?? "default"}
            onCommit={(t) => edit((b) => b.setFont(t))}
          />
          <RawField
            id="prop-wrap"
            label="Text wrap"
            value={rawText(block.textWrap())}
            onCommit={(t) => edit((b) => b.setTextWrap(t === "" ? undefined : parseInt(t, 10)))}
          />
        </>
      )}
      <div className="col-span-2 mt-1 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Switch
            id="prop-visible"
            checked={block.visible()}
            onCheckedChange={(v) => edit((b) => b.setVisible(v))}
          />
          <Label htmlFor="prop-visible" className="text-xs text-zinc-300">
            Visible
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            id="prop-locked"
            checked={block.locked()}
            onCheckedChange={(v) => edit((b) => b.setLocked(v))}
          />
          <Label htmlFor="prop-locked" className="text-xs text-zinc-300">
            Locked
          </Label>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col">
      <div className="border-b border-zinc-800 px-3 py-2">
        <div className="text-xs font-semibold text-zinc-200">
          {block.name() ?? block.id() ?? "Element"}
        </div>
        <div className="text-[11px] text-zinc-500">type: {block.type()}</div>
      </div>
      {rows}
    </div>
  );
}

function ColorHexInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  if (prevValue !== value) {
    setPrevValue(value);
    setText(value);
  }
  const commit = () => {
    if (text !== value && /^[0-9a-fA-F]{6}$/.test(text)) onCommit(text);
  };
  return (
    <Input
      aria-label="Color hex"
      value={text}
      className="h-7 px-2 font-mono text-xs"
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit();
          (e.target as HTMLInputElement).blur();
        }
        e.stopPropagation();
      }}
      onBlur={commit}
    />
  );
}
