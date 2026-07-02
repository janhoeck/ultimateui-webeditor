"use client";

import { useMemo } from "react";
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
import { collectPlaceholders } from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

/** Editable sample values for the %placeholders% found on the active page. */
export function PlaceholdersDialog() {
  const page = useActivePage();
  const store = useEditorStore();

  const detected = useMemo(() => {
    if (!page) return [];
    const found = collectPlaceholders(page.doc.root);
    for (const key of Object.keys(store.placeholderValues)) found.add(key);
    return [...found].sort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.doc, store.version]);

  if (!page) return null;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Preview values…
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[80vh] max-w-md overflow-y-auto"
        onEscapeKeyDown={() => (document.activeElement as HTMLElement | null)?.blur?.()}
      >
        <DialogHeader>
          <DialogTitle>Placeholder preview values</DialogTitle>
          <DialogDescription>
            Sample values substituted for %placeholders% in the canvas preview (e.g.
            expression widths). Files always keep the raw placeholder.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {detected.length === 0 && (
            <div className="text-xs text-zinc-500">
              No placeholders found on this page.
            </div>
          )}
          {detected.map((name) => (
            <div key={name} className="flex items-center gap-2">
              <Label
                htmlFor={`ph-${name}`}
                className="w-1/2 truncate font-mono text-[11px] text-zinc-400"
                title={`%${name}%`}
              >
                %{name}%
              </Label>
              <Input
                id={`ph-${name}`}
                key={`${name}-${store.placeholderValues[name] ?? ""}`}
                defaultValue={store.placeholderValues[name] ?? ""}
                placeholder="(unset)"
                className="h-7 flex-1 px-2 text-xs"
                onBlur={(e) => store.setPlaceholderValue(name, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
              />
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
