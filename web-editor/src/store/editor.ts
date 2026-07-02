import { create } from "zustand";
import { UDocument, parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";

export type ViewMode = "gui" | "hud";

export type EditorTool =
  | "move"
  | "scale"
  | "align"
  | "fill"
  | "picker"
  | "zoom"
  | "text"
  | "action"
  | "animation";

/** Matches the plugin's editor.history.undo-limit default. */
export const UNDO_LIMIT = 50;

interface HistoryEntry {
  pageName: string;
  before: string;
  after: string;
}

export interface ViewportState {
  zoom: number;
  panX: number;
  panY: number;
}

export interface EditorState {
  /** Parsed page documents by page name (filename without .yml). */
  pages: Record<string, UDocument>;
  /** Parsed effect documents by effect name. */
  effects: Record<string, UDocument>;
  /** Image name (filename without .png) -> displayable URL. */
  images: Record<string, string>;
  activePage: string | undefined;
  mode: ViewMode;
  tool: EditorTool;
  /** Selected block path keys ("3", "0.children.1"). */
  selection: string[];
  /** Current color (Fill tool / new blocks), 6-hex. */
  activeColor: string;
  viewport: ViewportState;
  /**
   * Bumped after every in-place document mutation so React re-renders;
   * the documents themselves are mutated (never replaced) to keep the
   * lossless byte-preserving tree intact.
   */
  version: number;

  openYamlFile(fileName: string, text: string, hint?: "page" | "effect"): string;
  openImageFile(fileName: string, url: string): string;
  setActivePage(name: string): void;
  setMode(mode: ViewMode): void;
  setTool(tool: EditorTool): void;
  setSelection(keys: string[]): void;
  toggleSelected(key: string): void;
  clearSelection(): void;
  setActiveColor(hex: string): void;
  setViewport(v: Partial<ViewportState>): void;
  touch(): void;
  closeAll(): void;

  // -- undo/redo (text-snapshot transactions) --------------------------------
  beginEdit(pageName?: string): void;
  commitEdit(): void;
  cancelEdit(): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
}

function baseName(fileName: string): string {
  const slash = fileName.replace(/\\/g, "/").split("/").pop() ?? fileName;
  return slash.replace(/\.(yml|yaml|png)$/i, "");
}

/** An effect file has id/type/duration-ms and no blocks list. */
function looksLikeEffect(doc: UDocument): boolean {
  if (doc.root?.t !== "map") return false;
  const keys = new Set(doc.root.entries.map((e) => String(e.key.value)));
  return !keys.has("blocks") && keys.has("id") && (keys.has("duration-ms") || keys.has("type"));
}

interface PendingEdit {
  pageName: string;
  before: string;
}

let history: HistoryEntry[] = [];
let historyIndex = 0; // number of applied entries
let pending: PendingEdit | null = null;

export const useEditorStore = create<EditorState>((set, get) => ({
  pages: {},
  effects: {},
  images: {},
  activePage: undefined,
  mode: "gui",
  tool: "move",
  selection: [],
  activeColor: "8f8f8f",
  viewport: { zoom: 0.4, panX: 40, panY: 40 },
  version: 0,

  openYamlFile(fileName, text, hint) {
    const name = baseName(fileName);
    const doc = parseUiDocument(text);
    const isEffect =
      hint === "effect" ||
      (hint === undefined &&
        (fileName.replace(/\\/g, "/").includes("effects/") || looksLikeEffect(doc)));
    set((s) =>
      isEffect
        ? { effects: { ...s.effects, [name]: doc }, version: s.version + 1 }
        : {
            pages: { ...s.pages, [name]: doc },
            activePage: s.activePage ?? name,
            version: s.version + 1,
          },
    );
    return name;
  },

  openImageFile(fileName, url) {
    const name = baseName(fileName);
    set((s) => ({ images: { ...s.images, [name]: url }, version: s.version + 1 }));
    return name;
  },

  setActivePage(name) {
    if (get().pages[name]) set({ activePage: name, selection: [] });
  },

  setMode(mode) {
    set({ mode });
  },

  setTool(tool) {
    set({ tool });
  },

  setSelection(keys) {
    set({ selection: keys });
  },

  toggleSelected(key) {
    set((s) => ({
      selection: s.selection.includes(key)
        ? s.selection.filter((k) => k !== key)
        : [...s.selection, key],
    }));
  },

  clearSelection() {
    set({ selection: [] });
  },

  setActiveColor(hex) {
    set({ activeColor: hex });
  },

  setViewport(v) {
    set((s) => ({ viewport: { ...s.viewport, ...v } }));
  },

  touch() {
    set((s) => ({ version: s.version + 1 }));
  },

  closeAll() {
    history = [];
    historyIndex = 0;
    pending = null;
    set({
      pages: {},
      effects: {},
      images: {},
      activePage: undefined,
      selection: [],
      tool: "move",
      version: 0,
    });
  },

  beginEdit(pageName) {
    const name = pageName ?? get().activePage;
    if (!name || !get().pages[name]) return;
    pending = { pageName: name, before: serializeUiDocument(get().pages[name]) };
  },

  commitEdit() {
    if (!pending) return;
    const doc = get().pages[pending.pageName];
    const after = doc ? serializeUiDocument(doc) : pending.before;
    if (after !== pending.before) {
      history = history.slice(0, historyIndex);
      history.push({ pageName: pending.pageName, before: pending.before, after });
      if (history.length > UNDO_LIMIT) history = history.slice(history.length - UNDO_LIMIT);
      historyIndex = history.length;
      set((s) => ({ version: s.version + 1 }));
    }
    pending = null;
  },

  cancelEdit() {
    if (!pending) return;
    const doc = parseUiDocument(pending.before);
    set((s) => ({
      pages: { ...s.pages, [pending!.pageName]: doc },
      version: s.version + 1,
    }));
    pending = null;
  },

  undo() {
    if (historyIndex <= 0) return;
    historyIndex--;
    const entry = history[historyIndex];
    set((s) => ({
      pages: { ...s.pages, [entry.pageName]: parseUiDocument(entry.before) },
      version: s.version + 1,
    }));
  },

  redo() {
    if (historyIndex >= history.length) return;
    const entry = history[historyIndex];
    historyIndex++;
    set((s) => ({
      pages: { ...s.pages, [entry.pageName]: parseUiDocument(entry.after) },
      version: s.version + 1,
    }));
  },

  canUndo() {
    return historyIndex > 0;
  },

  canRedo() {
    return historyIndex < history.length;
  },
}));

/** The active page as a model, or undefined. Depends on `version` for updates. */
export function useActivePage(): PageModel | undefined {
  const doc = useEditorStore((s) => (s.activePage ? s.pages[s.activePage] : undefined));
  useEditorStore((s) => s.version); // subscribe to mutations
  return doc ? new PageModel(doc) : undefined;
}

/** Serialize a page for download. */
export function serializePage(doc: UDocument): string {
  return serializeUiDocument(doc);
}

interface ManifestEntry {
  name: string;
  path: string;
}
interface SampleManifest {
  pages: ManifestEntry[];
  effects: ManifestEntry[];
  images: ManifestEntry[];
}

/** Load the bundled sample workspace (public/samples). */
export async function loadSampleWorkspace(): Promise<void> {
  const store = useEditorStore.getState();
  const manifest: SampleManifest = await fetch("/samples/manifest.json").then((r) =>
    r.json(),
  );
  await Promise.all([
    ...manifest.pages.map(async (p) => {
      const text = await fetch(p.path).then((r) => r.text());
      store.openYamlFile(`pages/${p.name}.yml`, text, "page");
    }),
    ...manifest.effects.map(async (p) => {
      const text = await fetch(p.path).then((r) => r.text());
      store.openYamlFile(`effects/${p.name}.yml`, text, "effect");
    }),
    ...manifest.images.map(async (p) => {
      store.openImageFile(`${p.name}.png`, p.path);
    }),
  ]);
  const state = useEditorStore.getState();
  if (state.pages["profile"]) {
    state.setActivePage("profile");
  } else if (!state.activePage || !state.pages[state.activePage]) {
    const first = Object.keys(state.pages)[0];
    if (first) state.setActivePage(first);
  }
}
