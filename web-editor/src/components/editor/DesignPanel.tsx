"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BlockModel,
  ROUNDING_PRESETS,
  RoundingPreset,
  applyRoundingPreset,
  normalizeHexColor,
  readRoundingPreset,
} from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

const NONE = "__none__";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-zinc-900 px-3 py-3">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
        {title}
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </div>
  );
}

function LabeledSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={id} className="text-xs text-zinc-400">
        {label}
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} size="sm" className="h-7 w-40 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value} className="text-xs">
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function TokenInput({
  id,
  label,
  value,
  placeholder,
  onCommit,
  validate,
  invalidHint,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onCommit: (v: string) => void;
  validate?: (v: string) => boolean;
  invalidHint?: string;
}) {
  const [text, setText] = useState(value);
  const [prev, setPrev] = useState(value);
  const [invalid, setInvalid] = useState(false);
  if (prev !== value) {
    setPrev(value);
    setText(value);
    setInvalid(false);
  }
  const commit = () => {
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
  };
  return (
    <div>
      <Label htmlFor={id} className="mb-1 block text-[11px] text-zinc-400">
        {label}
      </Label>
      <Input
        id={id}
        value={text}
        placeholder={placeholder}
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
          {invalidHint ?? "Invalid value — not saved."}
        </p>
      )}
    </div>
  );
}

/** Ensure the current file value stays visible even when it isn't in the workspace (QA-E5). */
function withCurrentOption(
  options: { value: string; label: string }[],
  current: string | undefined,
): { value: string; label: string }[] {
  if (!current || options.some((o) => o.value === current)) return options;
  return [...options, { value: current, label: `${current} (missing)` }];
}

export function DesignPanel() {
  const page = useActivePage();
  const store = useEditorStore();
  const key = store.selection.length === 1 ? store.selection[0] : undefined;
  const block = key && page ? page.blockByKey(key) : undefined;

  if (!page || !block) {
    return (
      <div className="p-3 text-xs text-zinc-500">Select a single element to style it.</div>
    );
  }

  const edit = (fn: (b: BlockModel) => void) => {
    store.beginEdit();
    fn(block);
    store.commitEdit();
  };

  const effectOptions = [
    { value: NONE, label: "None" },
    ...Object.keys(store.effects).map((name) => ({ value: name, label: name })),
  ];
  const imageOptions = [
    { value: NONE, label: "None" },
    ...Object.keys(store.images).map((name) => ({ value: name, label: name })),
  ];
  const type = block.type();
  const rounded = type === "rounded" || type === "block_rounded";

  return (
    <div className="flex flex-col">
      {rounded && (
        <Section title="Rounding">
          <LabeledSelect
            id="design-rounding"
            label="Preset"
            value={readRoundingPreset(block)}
            options={ROUNDING_PRESETS.map((p) => ({ value: p, label: p }))}
            onChange={(v) => edit((b) => applyRoundingPreset(b, v as RoundingPreset))}
          />
        </Section>
      )}

      {type === "image" && (
        <Section title="Image">
          <LabeledSelect
            id="design-image"
            label="Image"
            value={block.imageName() ?? NONE}
            options={withCurrentOption(imageOptions, block.imageName())}
            onChange={(v) => edit((b) => b.setImageName(v === NONE ? "" : v))}
          />
        </Section>
      )}

      {block.itemToken() !== undefined && (
        <Section title="Item">
          <TokenInput
            id="design-item"
            label="Item token"
            value={block.itemToken() ?? ""}
            placeholder="DIAMOND / PLAYER_HEAD:%player% / ia:ns:id"
            onCommit={(v) => edit((b) => b.setItemToken(v))}
          />
        </Section>
      )}

      {type === "text" && (
        <Section title="Text">
          <LabeledSelect
            id="design-align"
            label="Align"
            value={block.textAlign()}
            options={[
              { value: "left", label: "left" },
              { value: "center", label: "center" },
              { value: "right", label: "right" },
            ]}
            onChange={(v) => edit((b) => b.setTextAlign(v as "left" | "center" | "right"))}
          />
        </Section>
      )}

      <Section title="Hover">
        <TokenInput
          id="design-hover-color"
          label="Hover color (hex or 'none')"
          value={block.hoverValue("color") ?? ""}
          placeholder="none"
          validate={(v) => {
            const t = v.trim();
            return t === "" || t.toLowerCase() === "none" || normalizeHexColor(t) !== null;
          }}
          invalidHint="Use a hex color or 'none' — not saved."
          onCommit={(v) => edit((b) => b.setHoverValue("color", v || undefined))}
        />
        <LabeledSelect
          id="design-hover-effect"
          label="Hover effect"
          value={block.hoverValue("effect") ?? NONE}
          options={withCurrentOption(effectOptions, block.hoverValue("effect"))}
          onChange={(v) => edit((b) => b.setHoverValue("effect", v === NONE ? undefined : v))}
        />
        {type === "image" && (
          <LabeledSelect
            id="design-hover-image"
            label="Hover image"
            value={block.hoverValue("image") ?? NONE}
            options={withCurrentOption(imageOptions, block.hoverValue("image"))}
            onChange={(v) => edit((b) => b.setHoverValue("image", v === NONE ? undefined : v))}
          />
        )}
      </Section>

      <Section title="HUD anchor">
        <LabeledSelect
          id="design-aligned"
          label="Aligned"
          value={block.hudAligned() ?? NONE}
          options={[
            { value: NONE, label: "Not set" },
            { value: "left", label: "left" },
            { value: "center", label: "center" },
            { value: "right", label: "right" },
          ]}
          onChange={(v) =>
            edit((b) =>
              b.setHudAligned(v === NONE ? undefined : (v as "left" | "center" | "right")),
            )
          }
        />
      </Section>
    </div>
  );
}
