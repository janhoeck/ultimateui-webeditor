"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEditorStore } from "@/store/editor";

/** Normalize a user-typed page name to a safe file base name. */
export function normalizePageName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "");
}

export function NewPageDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [raw, setRaw] = useState("");
  const pages = useEditorStore((s) => s.pages);
  const createBlankPage = useEditorStore((s) => s.createBlankPage);

  const name = normalizePageName(raw);
  const duplicate =
    name.length > 0 &&
    Object.keys(pages).some((k) => k.toLowerCase() === name.toLowerCase());
  const valid = name.length > 0 && !duplicate;

  const close = (o: boolean) => {
    if (!o) setRaw("");
    onOpenChange(o);
  };

  const submit = () => {
    if (!valid) return;
    if (createBlankPage(name)) {
      setRaw("");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>New page</DialogTitle>
          <DialogDescription>
            Create an empty 1920×1080 canvas. The name is the tab label and the
            export filename.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="np-name" className="mb-1 block text-[11px] text-zinc-400">
            Page name
          </Label>
          <Input
            id="np-name"
            data-testid="new-page-name"
            autoFocus
            value={raw}
            placeholder="my_menu"
            className="h-8 px-2 text-xs"
            aria-invalid={duplicate || undefined}
            onChange={(e) => setRaw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
          />
          {duplicate && (
            <p role="alert" className="mt-1 text-[10px] leading-3 text-red-400">
              A page named "{name}" already exists.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            data-testid="new-page-create"
            disabled={!valid}
            onClick={submit}
          >
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
