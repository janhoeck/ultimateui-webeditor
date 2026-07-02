"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { EffectModel, EffectType } from "@/lib/model";
import { serializeUiDocument } from "@/lib/uiyaml";
import { useEditorStore } from "@/store/editor";

const EFFECT_INTERPOLATIONS = [
  "linear",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "smooth",
  "bounce",
  "back",
];

function NumberField({
  id,
  label,
  value,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  onCommit: (v: number) => void;
}) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1 block text-[11px] text-zinc-400">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        defaultValue={value}
        key={`${id}-${value}`}
        className="h-7 px-2 text-xs"
        onKeyDown={(e) => {
          // Enter commits via blur (QA-E4)
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        onBlur={(e) => {
          const n = parseFloat(e.target.value);
          if (Number.isFinite(n) && n !== value) onCommit(n);
        }}
      />
    </div>
  );
}

function EffectForm({ name }: { name: string }) {
  const store = useEditorStore();
  const doc = store.effects[name];
  useEditorStore((s) => s.version);
  if (!doc) return null;
  const fx = new EffectModel(doc);

  const edit = (fn: (m: EffectModel) => void) => {
    fn(fx);
    store.touch();
  };

  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="col-span-2">
        <Label htmlFor="fx-name" className="mb-1 block text-[11px] text-zinc-400">
          Display name
        </Label>
        <Input
          id="fx-name"
          key={`name-${fx.displayName()}`}
          defaultValue={fx.displayName()}
          className="h-7 px-2 text-xs"
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          onBlur={(e) => {
            if (e.target.value !== fx.displayName()) edit((m) => m.setDisplayName(e.target.value));
          }}
        />
      </div>
      <div>
        <Label htmlFor="fx-type" className="mb-1 block text-[11px] text-zinc-400">
          Type
        </Label>
        <Select value={fx.type()} onValueChange={(v) => edit((m) => m.setType(v as EffectType))}>
          <SelectTrigger id="fx-type" size="sm" className="h-7 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="move" className="text-xs">
              move
            </SelectItem>
            <SelectItem value="scale" className="text-xs">
              scale
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="fx-interp" className="mb-1 block text-[11px] text-zinc-400">
          Interpolation
        </Label>
        <Select
          value={fx.interpolation()}
          onValueChange={(v) => edit((m) => m.setInterpolation(v))}
        >
          <SelectTrigger id="fx-interp" size="sm" className="h-7 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EFFECT_INTERPOLATIONS.map((mode) => (
              <SelectItem key={mode} value={mode} className="text-xs">
                {mode}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <NumberField
        id="fx-duration"
        label="Duration (ms)"
        value={fx.durationMs()}
        onCommit={(v) => edit((m) => m.setDurationMs(v))}
      />
      <NumberField
        id="fx-amount"
        label="Amount %"
        value={fx.amountPercent()}
        onCommit={(v) => edit((m) => m.setAmountPercent(v))}
      />
      {fx.type() === "move" ? (
        <>
          <NumberField
            id="fx-move-x"
            label="Move X"
            value={fx.moveX()}
            onCommit={(v) => edit((m) => m.setMoveX(v))}
          />
          <NumberField
            id="fx-move-y"
            label="Move Y"
            value={fx.moveY()}
            onCommit={(v) => edit((m) => m.setMoveY(v))}
          />
          <NumberField
            id="fx-start-x"
            label="Start X"
            value={fx.startX()}
            onCommit={(v) => edit((m) => m.setStartX(v))}
          />
          <NumberField
            id="fx-start-y"
            label="Start Y"
            value={fx.startY()}
            onCommit={(v) => edit((m) => m.setStartY(v))}
          />
        </>
      ) : (
        <>
          <div>
            <Label htmlFor="fx-scale-x" className="mb-1 block text-[11px] text-zinc-400">
              Scale X (e.g. 2%)
            </Label>
            <Input
              id="fx-scale-x"
              key={`sx-${String(fx.scaleX() ?? "")}`}
              defaultValue={String(fx.scaleX() ?? "")}
              className="h-7 px-2 text-xs"
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              onBlur={(e) => {
                // only write on an actual change (QA-B1: tabbing through must
                // not rewrite `scale-x: 2` as `scale-x: '2'`)
                if (e.target.value !== String(fx.scaleX() ?? ""))
                  edit((m) => m.setScaleX(e.target.value));
              }}
            />
          </div>
          <div>
            <Label htmlFor="fx-scale-y" className="mb-1 block text-[11px] text-zinc-400">
              Scale Y (e.g. 2%)
            </Label>
            <Input
              id="fx-scale-y"
              key={`sy-${String(fx.scaleY() ?? "")}`}
              defaultValue={String(fx.scaleY() ?? "")}
              className="h-7 px-2 text-xs"
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              onBlur={(e) => {
                if (e.target.value !== String(fx.scaleY() ?? ""))
                  edit((m) => m.setScaleY(e.target.value));
              }}
            />
          </div>
        </>
      )}
      <NumberField
        id="fx-opacity-delta"
        label="Opacity delta"
        value={fx.opacityDelta()}
        onCommit={(v) => edit((m) => m.setOpacityDelta(v))}
      />
      <NumberField
        id="fx-rotation"
        label="Rotation (deg)"
        value={fx.rotationDeg()}
        onCommit={(v) => edit((m) => m.setRotationDeg(v))}
      />
      <div className="col-span-2 flex items-center gap-2">
        <Switch
          id="fx-close-reversed"
          checked={fx.closeReversed()}
          onCheckedChange={(v) => edit((m) => m.setCloseReversed(v))}
        />
        <Label htmlFor="fx-close-reversed" className="text-xs text-zinc-300">
          Play in reverse on close
        </Label>
      </div>
    </div>
  );
}

export function EffectsDialog() {
  const store = useEditorStore();
  const [selected, setSelected] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const names = Object.keys(store.effects);
  const active = selected && store.effects[selected] ? selected : (names[0] ?? null);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Effects…
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-w-2xl"
        // commit the focused field before Escape closes the dialog (QA-E4)
        onEscapeKeyDown={() => (document.activeElement as HTMLElement | null)?.blur?.()}
      >
        <DialogHeader>
          <DialogTitle>Effects</DialogTitle>
          <DialogDescription>
            Reusable hover / open / close animations (contents/effects/*.yml). Referenced by
            elements via Design → Hover effect.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-4">
          <div className="flex w-48 shrink-0 flex-col gap-1">
            {names.map((name) => (
              <div key={name} className="flex items-center gap-1">
                <button
                  className={`flex-1 truncate rounded px-2 py-1 text-left text-xs ${
                    active === name
                      ? "bg-sky-500/15 text-sky-100"
                      : "text-zinc-300 hover:bg-zinc-900"
                  }`}
                  onClick={() => setSelected(name)}
                >
                  {name}
                </button>
                <button
                  title={`Delete effect ${name}`}
                  className="rounded p-1 text-zinc-600 hover:bg-zinc-900 hover:text-red-400"
                  onClick={() => {
                    // Effect deletion bypasses the page undo history — never
                    // destroy the file on a stray click (QA-A8).
                    if (
                      !window.confirm(
                        `Delete effect "${name}"? This cannot be undone; elements referencing it will keep a dangling reference.`,
                      )
                    ) {
                      return;
                    }
                    const next = { ...useEditorStore.getState().effects };
                    delete next[name];
                    useEditorStore.setState((s) => ({
                      effects: next,
                      version: s.version + 1,
                    }));
                    if (selected === name) setSelected(null);
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
            <div className="mt-2 flex items-center gap-1">
              <Input
                aria-label="New effect id"
                placeholder="new_effect_id"
                title="Lowercase letters, digits, _ and - only"
                value={newName}
                aria-invalid={
                  newName !== "" && !/^[a-z0-9_-]+$/.test(newName) ? true : undefined
                }
                className="h-7 px-2 text-xs"
                onChange={(e) => setNewName(e.target.value)}
              />
              <Button
                size="icon"
                variant="secondary"
                className="h-7 w-7 shrink-0"
                title="Create effect"
                disabled={!/^[a-z0-9_-]+$/.test(newName) || !!store.effects[newName]}
                onClick={() => {
                  const fx = EffectModel.create(newName, newName, "move");
                  fx.setDurationMs(250);
                  fx.setInterpolation("ease-out");
                  store.openYamlFile(
                    `effects/${newName}.yml`,
                    serializeUiDocument(fx.doc),
                    "effect",
                  );
                  setSelected(newName);
                  setNewName("");
                }}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            {active ? (
              <EffectForm name={active} />
            ) : (
              <div className="p-4 text-xs text-zinc-500">
                No effects in the workspace yet — create one on the left.
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
