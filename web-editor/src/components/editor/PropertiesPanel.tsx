"use client";

import { ReactNode, useCallback, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isValidNumericInput } from "@/lib/expr";
import {
  BlockModel,
  KeyframeValue,
  PositionKeyValue,
  ScaleKeyValue,
  TrackName,
  fileOpacityToUi,
  recordKeyframeEdit,
  sampleTrackValue,
  uiOpacityToFile,
} from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

/**
 * Text input that shows a raw value and commits on Enter/blur. When a
 * `validate` predicate is given, input failing it is never committed — the
 * field is flagged invalid instead (Escape reverts). Expressions and
 * %placeholders% stay enterable via isValidNumericInput (QA-A2).
 */
function RawField({
  id,
  label,
  value,
  onCommit,
  className,
  validate,
  invalidHint,
}: {
  id: string;
  label: string;
  value: string;
  onCommit: (text: string) => void;
  className?: string;
  validate?: (text: string) => boolean;
  invalidHint?: string;
}) {
  const [text, setText] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  const [invalid, setInvalid] = useState(false);
  if (prevValue !== value) {
    // Adjust state during render when the underlying model value changes.
    setPrevValue(value);
    setText(value);
    setInvalid(false);
  }
  const commit = useCallback(() => {
    if (text === value) {
      setInvalid(false);
      return;
    }
    if (validate && !validate(text)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onCommit(text);
  }, [text, value, onCommit, validate]);
  return (
    <div className={className}>
      <Label htmlFor={id} className="mb-1 block text-[11px] text-zinc-400">
        {label}
      </Label>
      <Input
        id={id}
        value={text}
        aria-invalid={invalid || undefined}
        className="h-7 px-2 font-mono text-xs"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commit();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setText(value);
            setInvalid(false);
          }
          e.stopPropagation();
        }}
        onBlur={commit}
      />
      {invalid && (
        <p role="alert" className="mt-0.5 text-[10px] leading-3 text-red-400">
          {invalidHint ?? "Not a number, expression or %placeholder% — not saved."}
        </p>
      )}
    </div>
  );
}

function rawText(v: string | number | boolean | null | undefined): string {
  if (v === undefined || v === null) return "";
  return String(v);
}

export function PropertiesPanel() {
  const page = useActivePage();
  const store = useEditorStore();
  const key = store.selection.length === 1 ? store.selection[0] : undefined;
  const block = key && page ? page.blockByKey(key) : undefined;
  // One drag across the native color picker fires onChange per pixel — batch
  // the whole pick into a single undo transaction (QA-E2).
  const colorTxOpen = useRef(false);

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

  // Record mode: in the Animation tool with the playhead on a tick, transform
  // edits write a keyframe there (and the fields show the value AT that tick),
  // instead of the resting base pose. `animTick` is forced null when the tool
  // unmounts, so this can only be true inside the Animation tool.
  const recording =
    store.tool === "animation" && store.animTick != null && store.selection.length === 1;
  const recordTick = store.animTick ?? 0;
  const effPos = recording
    ? (sampleTrackValue("position", block, recordTick) as PositionKeyValue)
    : undefined;
  const effScale = recording
    ? (sampleTrackValue("scale", block, recordTick) as ScaleKeyValue)
    : undefined;
  const effRot = recording ? (sampleTrackValue("rotation", block, recordTick) as number) : undefined;
  const effOpacity = recording
    ? (sampleTrackValue("opacity", block, recordTick) as number)
    : undefined;

  /**
   * Commit a numeric transform edit: record it at the playhead when recording,
   * otherwise a normal base edit (which preserves expressions/placeholders).
   */
  const recordOr = (
    track: TrackName,
    text: string,
    build: (eff: KeyframeValue, n: number) => KeyframeValue,
    baseEdit: (b: BlockModel) => void,
  ) => {
    const n = Number(text.trim());
    if (recording && text.trim() !== "" && Number.isFinite(n)) {
      store.beginEdit();
      recordKeyframeEdit(block, track, recordTick, build(sampleTrackValue(track, block, recordTick), n));
      store.commitEdit();
    } else {
      edit(baseEdit);
    }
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
        value={effPos ? String(Math.round(effPos.x)) : block.rawDisplay(["position.x", "x"]) ?? "0"}
        validate={isValidNumericInput}
        onCommit={(t) =>
          recordOr(
            "position",
            t,
            (eff, n) => ({ ...(eff as PositionKeyValue), x: n }),
            (b) => b.setXRaw(t),
          )
        }
      />
      <RawField
        id="prop-y"
        label="Y"
        value={effPos ? String(Math.round(effPos.y)) : block.rawDisplay(["position.y", "y"]) ?? "0"}
        validate={isValidNumericInput}
        onCommit={(t) =>
          recordOr(
            "position",
            t,
            (eff, n) => ({ ...(eff as PositionKeyValue), y: n }),
            (b) => b.setYRaw(t),
          )
        }
      />
      <RawField
        id="prop-w"
        label="Width"
        value={
          effScale
            ? String(Math.round(effScale.width))
            : block.rawDisplay(["size.width", "width", "scale.width"]) ?? "20"
        }
        validate={isValidNumericInput}
        onCommit={(t) =>
          recordOr(
            "scale",
            t,
            (eff, n) => ({ ...(eff as ScaleKeyValue), width: n }),
            (b) => b.setWidthRaw(t),
          )
        }
      />
      <RawField
        id="prop-h"
        label="Height"
        value={
          effScale
            ? String(Math.round(effScale.height))
            : block.rawDisplay(["size.height", "height", "scale.height"]) ?? "20"
        }
        validate={isValidNumericInput}
        onCommit={(t) =>
          recordOr(
            "scale",
            t,
            (eff, n) => ({ ...(eff as ScaleKeyValue), height: n }),
            (b) => b.setHeightRaw(t),
          )
        }
      />
      <RawField
        id="prop-layer"
        label="Layer"
        value={block.rawDisplay(["layer", "size.depth", "depth"]) ?? "0"}
        validate={isValidNumericInput}
        onCommit={(t) => edit((b) => b.setLayerRaw(t))}
      />
      <RawField
        id="prop-rotation"
        label="Rotation"
        value={
          effRot !== undefined
            ? String(Math.round(effRot))
            : block.rawDisplay(["rotation", "rotate"]) ?? "0"
        }
        validate={isValidNumericInput}
        onCommit={(t) => recordOr("rotation", t, (_eff, n) => n, (b) => b.setRotationRaw(t))}
      />
      <RawField
        id="prop-opacity"
        label="Opacity (0-100)"
        value={String(fileOpacityToUi(effOpacity ?? block.opacity()))}
        validate={(t) => {
          const n = Number(t.trim());
          return t.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 100;
        }}
        invalidHint="Enter a number between 0 and 100 (file stores 0-255)."
        onCommit={(t) => {
          const n = Number(t.trim());
          if (!Number.isFinite(n)) return;
          if (recording) {
            store.beginEdit();
            recordKeyframeEdit(block, "opacity", recordTick, uiOpacityToFile(n));
            store.commitEdit();
          } else {
            edit((b) => b.setOpacity(uiOpacityToFile(n)));
          }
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
            onChange={(e) => {
              if (!colorTxOpen.current) {
                store.beginEdit();
                colorTxOpen.current = true;
              }
              block.setColorHex(e.target.value);
              store.touch();
            }}
            onBlur={() => {
              if (colorTxOpen.current) {
                colorTxOpen.current = false;
                store.commitEdit();
              }
            }}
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
            validate={(t) => t.trim() === "" || /^[0-9]+$/.test(t.trim())}
            invalidHint="Enter a wrap width in px, or leave empty for none."
            onCommit={(t) =>
              edit((b) => b.setTextWrap(t.trim() === "" ? undefined : parseInt(t, 10)))
            }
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
  const [invalid, setInvalid] = useState(false);
  if (prevValue !== value) {
    setPrevValue(value);
    setText(value);
    setInvalid(false);
  }
  const commit = () => {
    if (text === value) {
      setInvalid(false);
      return;
    }
    // accept the forms the plugin accepts: bare/#-prefixed 6-hex (QA-E5)
    const normalized = text.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{6}$/.test(normalized)) {
      setInvalid(false);
      onCommit(normalized.toLowerCase());
    } else {
      setInvalid(true);
    }
  };
  return (
    <div className="min-w-0 flex-1">
      <Input
        aria-label="Color hex"
        value={text}
        aria-invalid={invalid || undefined}
        className="h-7 px-2 font-mono text-xs"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commit();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setText(value);
            setInvalid(false);
          }
          e.stopPropagation();
        }}
        onBlur={commit}
      />
      {invalid && (
        <p role="alert" className="mt-0.5 text-[10px] leading-3 text-red-400">
          Use a 6-digit hex color — not saved.
        </p>
      )}
    </div>
  );
}
