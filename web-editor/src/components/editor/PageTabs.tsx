"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useEditorStore } from "@/store/editor";

export function PageTabs({ onNewPage }: { onNewPage: () => void }) {
  const pages = useEditorStore((s) => s.pages);
  const activePage = useEditorStore((s) => s.activePage);
  const setActivePage = useEditorStore((s) => s.setActivePage);
  const removePage = useEditorStore((s) => s.removePage);
  const [pageToRemove, setPageToRemove] = useState<string | null>(null);

  const pageNames = Object.keys(pages);
  if (pageNames.length === 0) return null;

  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-zinc-800 bg-[#0d0e11] px-3">
      {pageNames.map((name) => {
        const active = activePage === name;
        return (
          <div
            key={name}
            className={`group flex items-center rounded-t transition-colors ${
              active
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
            }`}
          >
            <button
              data-testid={`page-tab-${name}`}
              onClick={() => setActivePage(name)}
              className="py-1 pl-3 pr-1 text-xs"
            >
              {name}
            </button>
            <button
              data-testid={`page-tab-remove-${name}`}
              aria-label={`Remove page ${name}`}
              onClick={(e) => {
                e.stopPropagation();
                setPageToRemove(name);
              }}
              className={`mr-1 grid h-4 w-4 place-items-center rounded text-zinc-500 hover:bg-zinc-700 hover:text-zinc-100 ${
                active ? "" : "opacity-0 group-hover:opacity-100"
              }`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
      <button
        data-testid="page-tab-new"
        aria-label="New page"
        title="New page"
        onClick={onNewPage}
        className="ml-1 grid h-6 w-6 place-items-center rounded text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
      >
        <Plus className="h-4 w-4" />
      </button>

      <Dialog
        open={pageToRemove !== null}
        onOpenChange={(o) => {
          if (!o) setPageToRemove(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove page "{pageToRemove}"?</DialogTitle>
            <DialogDescription>
              This discards it from the editor. Export it first if you want to
              keep it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPageToRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              data-testid="page-remove-confirm"
              onClick={() => {
                if (pageToRemove) removePage(pageToRemove);
                setPageToRemove(null);
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
