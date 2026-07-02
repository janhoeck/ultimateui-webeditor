"use client";

import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  SidebarTab,
  enableWorkspaceAutosave,
  loadSampleWorkspace,
  restoreWorkspace,
  serializePage,
  useActivePage,
  useEditorStore,
} from "@/store/editor";
import { ActionsPanel } from "./ActionsPanel";
import { AlignPanel } from "./AlignPanel";
import { CanvasViewport } from "./CanvasViewport";
import { DesignPanel } from "./DesignPanel";
import { EditorCanvas } from "./EditorCanvas";
import { EffectsDialog } from "./EffectsDialog";
import { LayersPanel } from "./LayersPanel";
import { PageSettingsDialog } from "./PageSettingsDialog";
import { PlaceholdersDialog } from "./PlaceholdersDialog";
import { PropertiesPanel } from "./PropertiesPanel";
import { TimelinePanel } from "./TimelinePanel";
import { Toolbar } from "./Toolbar";

function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  // Revoking synchronously can abort the download in some browsers (QA-F5).
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function downloadText(fileName: string, text: string): void {
  downloadBlob(fileName, new Blob([text], { type: "text/yaml" }));
}

function downloadBuffer(fileName: string, buf: ArrayBuffer): void {
  downloadBlob(fileName, new Blob([buf], { type: "application/zip" }));
}

export function EditorShell() {
  const store = useEditorStore();
  const page = useActivePage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragOver, setDragOver] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [notices, setNotices] = useState<string[]>([]);

  // Restore the previous session once, then autosave on every change.
  useEffect(() => {
    restoreWorkspace();
    return enableWorkspaceAutosave();
  }, []);

  const openFiles = useCallback(
    async (files: FileList | File[]) => {
      // One broken file must not abort the rest and never fails silently
      // (QA-A4/QA-E8/QA-G5).
      const errors: string[] = [];
      for (const file of Array.from(files)) {
        try {
          if (/\.(yml|yaml)$/i.test(file.name)) {
            store.openYamlFile(file.name, await file.text());
          } else if (/\.png$/i.test(file.name)) {
            store.openImageFile(
              file.name,
              URL.createObjectURL(file),
              await file.arrayBuffer(),
            );
          } else if (/\.zip$/i.test(file.name)) {
            const zipErrors = await store.importZip(await file.arrayBuffer());
            errors.push(...zipErrors.map((m) => `${file.name}: ${m}`));
          } else {
            errors.push(`${file.name}: unsupported file type — use .yml, .png or .zip`);
          }
        } catch (err) {
          errors.push(
            `${file.name}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
      if (errors.length > 0) setNotices((n) => [...n, ...errors]);
    },
    [store],
  );

  const onFileInput = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) await openFiles(e.target.files);
      e.target.value = "";
    },
    [openFiles],
  );

  const loadSamples = useCallback(async () => {
    setLoadingSamples(true);
    try {
      await loadSampleWorkspace();
    } catch (err) {
      setNotices((n) => [
        ...n,
        `Failed to load the sample UI: ${err instanceof Error ? err.message : String(err)}`,
      ]);
    } finally {
      setLoadingSamples(false);
    }
  }, []);

  const pageNames = Object.keys(store.pages);

  return (
    <div
      className="flex h-screen flex-col bg-[#0b0c0e] text-zinc-200"
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepth.current++;
        setDragOver(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragOver(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragOver(false);
        await openFiles(e.dataTransfer.files);
      }}
    >
      {/* Top bar — wraps below 1024px so the GUI/HUD toggle stays reachable (QA-F2) */}
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-800 bg-[#101114] px-4 py-1">
        <div className="flex items-center gap-2">
          <div className="grid h-6 w-6 place-items-center rounded bg-gradient-to-br from-amber-400 to-orange-600 text-[11px] font-black text-black">
            U
          </div>
          <span className="text-sm font-semibold tracking-wide text-zinc-100">
            UltimateUI <span className="text-zinc-500">Web Editor</span>
          </span>
        </div>
        <Separator orientation="vertical" className="h-6" />
        <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()}>
          Open files…
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".yml,.yaml,.png,.zip"
          multiple
          hidden
          onChange={onFileInput}
        />
        <Button size="sm" variant="outline" disabled={loadingSamples} onClick={loadSamples}>
          {loadingSamples ? "Loading…" : "Load sample UI"}
        </Button>
        {page && store.activePage && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                try {
                  downloadText(
                    `${store.activePage}.yml`,
                    serializePage(store.pages[store.activePage!]),
                  );
                } catch (err) {
                  setNotices((n) => [
                    ...n,
                    `Export failed: ${err instanceof Error ? err.message : String(err)}`,
                  ]);
                }
              }}
            >
              Export .yml
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  downloadBuffer("ultimateui-package.zip", await store.exportZip());
                } catch (err) {
                  setNotices((n) => [
                    ...n,
                    `Export failed: ${err instanceof Error ? err.message : String(err)}`,
                  ]);
                }
              }}
            >
              Export .zip
            </Button>
            <EffectsDialog />
            <PageSettingsDialog />
            <PlaceholdersDialog />
          </>
        )}
        <Separator orientation="vertical" className="h-6" />
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            title="Undo (Ctrl+Z)"
            disabled={!store.canUndo()}
            onClick={() => store.undo()}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            title="Redo (Ctrl+Y)"
            disabled={!store.canRedo()}
            onClick={() => store.redo()}
          >
            <Redo2 className="h-4 w-4" />
          </Button>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <Tabs value={store.mode} onValueChange={(v) => store.setMode(v as "gui" | "hud")}>
            <TabsList className="h-8">
              <TabsTrigger value="gui" className="px-3 text-xs">
                GUI (cursor)
              </TabsTrigger>
              <TabsTrigger value="hud" className="px-3 text-xs">
                HUD
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </header>

      {/* File open / import problems (QA-A4, QA-E8) */}
      {notices.length > 0 && (
        <div
          role="alert"
          data-testid="file-notices"
          className="flex shrink-0 items-start gap-3 border-b border-red-900/60 bg-red-950/40 px-4 py-2 text-xs text-red-200"
        >
          <div className="flex-1 space-y-0.5">
            {notices.map((n, i) => (
              <div key={i}>{n}</div>
            ))}
          </div>
          <button
            className="shrink-0 rounded px-2 py-0.5 text-red-300 hover:bg-red-900/40 hover:text-red-100"
            onClick={() => setNotices([])}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Page tabs */}
      {pageNames.length > 0 && (
        <div className="flex h-9 shrink-0 items-center gap-1 border-b border-zinc-800 bg-[#0d0e11] px-3">
          {pageNames.map((name) => (
            <button
              key={name}
              onClick={() => store.setActivePage(name)}
              className={`rounded-t px-3 py-1 text-xs transition-colors ${
                store.activePage === name
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {/* Workspace */}
      <div className="flex min-h-0 flex-1">
        {page && <Toolbar />}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {page ? (
            <>
              <div className="relative min-h-0 flex-1">
                <CanvasViewport
                  contentWidth={page.screen().width}
                  contentHeight={page.screen().height}
                  onBackgroundClick={() => store.clearSelection()}
                >
                  <EditorCanvas />
                </CanvasViewport>
                <AlignPanel />
              </div>
              {store.tool === "animation" && <TimelinePanel />}
            </>
          ) : (
            <div className="grid h-full place-items-center">
              <div className="max-w-md text-center">
                <h1 className="mb-2 text-xl font-semibold text-zinc-100">No page loaded</h1>
                <p className="mb-6 text-sm text-zinc-400">
                  {/* explicit spaces: the compiler strips the whitespace after
                      the inline <code> elements (QA-F4 ".pngimages") */}
                  Open UltimateUI <code className="text-zinc-300">.yml</code>
                  {" pages and "}
                  <code className="text-zinc-300">.png</code>
                  {" images, or "}
                  <code className="text-zinc-300">.zip</code>
                  {" packages (or drag & drop them anywhere) — or load the bundled sample UI."}
                </p>
                <div className="flex justify-center gap-3">
                  <Button onClick={() => fileInputRef.current?.click()}>Open files…</Button>
                  <Button variant="secondary" disabled={loadingSamples} onClick={loadSamples}>
                    {loadingSamples ? "Loading…" : "Load sample UI"}
                  </Button>
                </div>
              </div>
            </div>
          )}
          {dragOver && (
            <div className="pointer-events-none absolute inset-0 z-50 grid place-items-center border-2 border-dashed border-sky-400/70 bg-sky-500/10">
              <span className="rounded bg-black/70 px-4 py-2 text-sm text-sky-200">
                Drop .yml pages, .png images or .zip packages to open
              </span>
            </div>
          )}
        </main>
        {page && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-zinc-800 bg-[#0d0e11]">
            <Tabs
              value={store.sidebarTab}
              onValueChange={(v) => store.setSidebarTab(v as SidebarTab)}
              className="flex min-h-0 flex-1 flex-col"
            >
              <TabsList className="m-2 grid shrink-0 grid-cols-4">
                <TabsTrigger value="properties" className="text-xs">
                  Props
                </TabsTrigger>
                <TabsTrigger value="design" className="text-xs">
                  Design
                </TabsTrigger>
                <TabsTrigger value="actions" className="text-xs">
                  Actions
                </TabsTrigger>
                <TabsTrigger value="layers" className="text-xs">
                  Layers
                </TabsTrigger>
              </TabsList>
              <TabsContent value="properties" className="min-h-0 flex-1 overflow-y-auto">
                <PropertiesPanel />
              </TabsContent>
              <TabsContent value="design" className="min-h-0 flex-1 overflow-y-auto">
                <DesignPanel />
              </TabsContent>
              <TabsContent value="actions" className="min-h-0 flex-1 overflow-y-auto">
                <ActionsPanel />
              </TabsContent>
              <TabsContent value="layers" className="min-h-0 flex-1 overflow-y-auto">
                <LayersPanel />
              </TabsContent>
            </Tabs>
          </aside>
        )}
      </div>
    </div>
  );
}
