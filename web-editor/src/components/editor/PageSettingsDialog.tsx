"use client";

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
import { PageModel } from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

const NONE = "__none__";

function TextRow({
  id,
  label,
  value,
  placeholder,
  onCommit,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onCommit: (v: string) => void;
}) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1 block text-[11px] text-zinc-400">
        {label}
      </Label>
      <Input
        id={id}
        key={`${id}-${value}`}
        defaultValue={value}
        placeholder={placeholder}
        className="h-7 px-2 text-xs"
        onBlur={(e) => {
          if (e.target.value !== value) onCommit(e.target.value);
        }}
      />
    </div>
  );
}

function NumberRow({
  id,
  label,
  value,
  fallback,
  onCommit,
}: {
  id: string;
  label: string;
  value: number | undefined;
  fallback: number;
  onCommit: (v: number | undefined) => void;
}) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1 block text-[11px] text-zinc-400">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        key={`${id}-${value ?? "d"}`}
        defaultValue={value ?? ""}
        placeholder={String(fallback)}
        className="h-7 px-2 text-xs"
        onBlur={(e) => {
          if (e.target.value === "") {
            onCommit(undefined);
            return;
          }
          const n = parseFloat(e.target.value);
          if (Number.isFinite(n) && n !== value) onCommit(n);
        }}
      />
    </div>
  );
}

function BoolRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <Label htmlFor={id} className="text-xs text-zinc-300">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function EffectSelect({
  id,
  label,
  value,
  effects,
  onChange,
}: {
  id: string;
  label: string;
  value: string | undefined;
  effects: string[];
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={id} className="text-xs text-zinc-400">
        {label}
      </Label>
      <Select
        value={value ?? NONE}
        onValueChange={(v) => onChange(v === NONE ? undefined : v)}
      >
        <SelectTrigger id={id} size="sm" className="h-7 w-44 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE} className="text-xs">
            None
          </SelectItem>
          {effects.map((name) => (
            <SelectItem key={name} value={name} className="text-xs">
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function PageSettingsDialog() {
  const page = useActivePage();
  const store = useEditorStore();
  useEditorStore((s) => s.version);
  if (!page) return null;

  const edit = (fn: (p: PageModel) => void) => {
    store.beginEdit();
    fn(page);
    store.commitEdit();
  };

  const effects = Object.keys(store.effects);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Page settings…
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Page settings — {page.name() || store.activePage}</DialogTitle>
          <DialogDescription>
            Top-level page keys (screen, behavior, open/close animations, open-on-join).
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-2">
            <TextRow
              id="ps-name"
              label="Name"
              value={page.name()}
              onCommit={(v) => edit((p) => p.setName(v))}
            />
            <TextRow
              id="ps-command"
              label="Command (opens this UI)"
              value={page.command() ?? ""}
              placeholder="profile"
              onCommit={(v) => edit((p) => p.setStringProp("command", v.replace(/^\//, "").toLowerCase()))}
            />
            <TextRow
              id="ps-permission"
              label="Permission"
              value={page.stringProp("permission") ?? ""}
              placeholder="server.vip.shop"
              onCommit={(v) => edit((p) => p.setStringProp("permission", v))}
            />
          </div>

          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Screen
            </div>
            <div className="grid grid-cols-4 gap-2">
              <NumberRow
                id="ps-width"
                label="Width"
                value={page.numberProp("screen.width")}
                fallback={1920}
                onCommit={(v) => edit((p) => p.setNumberProp("screen.width", v))}
              />
              <NumberRow
                id="ps-height"
                label="Height"
                value={page.numberProp("screen.height")}
                fallback={1080}
                onCommit={(v) => edit((p) => p.setNumberProp("screen.height", v))}
              />
              <NumberRow
                id="ps-cursor-size"
                label="Cursor size"
                value={page.numberProp("screen.cursorSize")}
                fallback={10}
                onCommit={(v) => edit((p) => p.setNumberProp("screen.cursorSize", v))}
              />
              <NumberRow
                id="ps-cursor-speed"
                label="Cursor speed"
                value={page.numberProp("screen.cursorSpeed")}
                fallback={1}
                onCommit={(v) => edit((p) => p.setNumberProp("screen.cursorSpeed", v, "float"))}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Behavior
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2">
              <BoolRow
                id="ps-keep-open"
                label="Keep open"
                checked={page.boolProp("behavior.keep-open")}
                onChange={(v) => edit((p) => p.setBoolProp("behavior.keep-open", v))}
              />
              <BoolRow
                id="ps-reopen"
                label="Reopen previous UI"
                checked={page.boolProp("behavior.reopen")}
                onChange={(v) => edit((p) => p.setBoolProp("behavior.reopen", v))}
              />
              <BoolRow
                id="ps-close-death"
                label="Close on death"
                checked={page.boolProp("behavior.close-on-death")}
                onChange={(v) => edit((p) => p.setBoolProp("behavior.close-on-death", v))}
              />
              <BoolRow
                id="ps-close-damage"
                label="Close on damage"
                checked={page.boolProp("behavior.close-on-damage")}
                onChange={(v) => edit((p) => p.setBoolProp("behavior.close-on-damage", v))}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Open / close animation
            </div>
            <div className="flex flex-col gap-2">
              <EffectSelect
                id="ps-open-effect"
                label="Open effect"
                value={page.stringProp("animation.open.effect")}
                effects={effects}
                onChange={(v) => edit((p) => p.setStringProp("animation.open.effect", v ?? ""))}
              />
              <EffectSelect
                id="ps-close-effect"
                label="Close effect"
                value={page.stringProp("animation.close.effect")}
                effects={effects}
                onChange={(v) => edit((p) => p.setStringProp("animation.close.effect", v ?? ""))}
              />
              <BoolRow
                id="ps-close-usehud"
                label="Player can move during close animation (usehud)"
                checked={page.boolProp("animation.close.usehud")}
                onChange={(v) => edit((p) => p.setBoolProp("animation.close.usehud", v))}
              />
              <BoolRow
                id="ps-anim-loop"
                label="Loop element animations (animation-loop)"
                checked={page.boolProp("animation-loop")}
                onChange={(v) => edit((p) => p.setBoolProp("animation-loop", v))}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Open on join
            </div>
            <div className="flex items-end gap-3">
              <BoolRow
                id="ps-join-enabled"
                label="Enabled"
                checked={page.boolProp("open-on-join.enabled")}
                onChange={(v) => edit((p) => p.setBoolProp("open-on-join.enabled", v))}
              />
              <div className="flex items-center gap-2">
                <Label htmlFor="ps-join-type" className="text-xs text-zinc-400">
                  Type
                </Label>
                <Select
                  value={page.stringProp("open-on-join.type") ?? "gui"}
                  onValueChange={(v) =>
                    edit((p) => p.setStringProp("open-on-join.type", v === "gui" ? "" : v))
                  }
                >
                  <SelectTrigger id="ps-join-type" size="sm" className="h-7 w-24 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gui" className="text-xs">
                      gui
                    </SelectItem>
                    <SelectItem value="hud" className="text-xs">
                      hud
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <NumberRow
                id="ps-join-delay"
                label="Delay (ticks)"
                value={page.numberProp("open-on-join.delay")}
                fallback={0}
                onCommit={(v) => edit((p) => p.setNumberProp("open-on-join.delay", v))}
              />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
