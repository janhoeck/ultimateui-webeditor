import { create } from "zustand";
import { UDocument, parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";
import {
  WorkspaceFiles,
  exportWorkspaceZip,
  importWorkspaceZip,
} from "@/lib/workspace";
import { GRID_SIZES } from "@/lib/render";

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

export type SidebarTab = "properties" | "design" | "actions" | "layers";

export interface EditorState {
  /** Parsed page documents by page name (filename without .yml). */
  pages: Record<string, UDocument>;
  /** Parsed effect documents by effect name. */
  effects: Record<string, UDocument>;
  /** Component templates by name (kept as raw text until M6 expansion). */
  components: Record<string, string>;
  /** Image name (filename without .png) -> displayable URL. */
  images: Record<string, string>;
  /** Raw image bytes (for zip export / persistence) where known. */
  imageData: Record<string, ArrayBuffer>;
  activePage: string | undefined;
  mode: ViewMode;
  tool: EditorTool;
  sidebarTab: SidebarTab;
  /** Selected block path keys ("3", "0.children.1"). */
  selection: string[];
  /** Current color (Fill tool / new blocks), 6-hex. */
  activeColor: string;
  viewport: ViewportState;
  /** Animation preview playhead in ticks; null = no preview. */
  animTick: number | null;
  animPlaying: boolean;
  /** Sample values substituted for %placeholders% in the canvas preview. */
  placeholderValues: Record<string, string>;
  /** Grid snapping on/off (editor preference — persisted in its own localStorage key). */
  gridEnabled: boolean;
  /** Grid cell size in virtual-screen units (one of GRID_SIZES). */
  gridSize: number;
  /**
   * HUD reference overlay (editor aid): a faint Minecraft screenshot rendered
   * behind the blocks so the user can place UI around the real hotbar.
   * Editor preference — persisted in its own localStorage key, never in the YAML.
   */
  referenceEnabled: boolean;
  /** Reference overlay opacity, 0–1. */
  referenceOpacity: number;
  /**
   * Bumped after every in-place document mutation so React re-renders;
   * the documents themselves are mutated (never replaced) to keep the
   * lossless byte-preserving tree intact.
   */
  version: number;

  openYamlFile(fileName: string, text: string, hint?: "page" | "effect" | "component"): string;
  openImageFile(fileName: string, url: string, data?: ArrayBuffer): string;
  /** Imports what it can; returns per-entry error messages (empty = clean). */
  importZip(data: ArrayBuffer): Promise<string[]>;
  exportZip(): Promise<ArrayBuffer>;
  setActivePage(name: string): void;
  setMode(mode: ViewMode): void;
  setTool(tool: EditorTool): void;
  setSidebarTab(tab: SidebarTab): void;
  setSelection(keys: string[]): void;
  toggleSelected(key: string): void;
  clearSelection(): void;
  setActiveColor(hex: string): void;
  setViewport(v: Partial<ViewportState>): void;
  setAnimTick(tick: number | null): void;
  setAnimPlaying(playing: boolean): void;
  setPlaceholderValue(name: string, value: string | undefined): void;
  toggleGrid(): void;
  setGridSize(size: number): void;
  /** Re-read persisted grid prefs (called once on editor mount, post-hydration). */
  restoreGridPrefs(): void;
  toggleReference(): void;
  setReferenceOpacity(opacity: number): void;
  /** Re-read persisted reference prefs (called once on editor mount). */
  restoreReferencePrefs(): void;
  touch(): void;
  closeAll(): void;
  /** Create a new empty page (blank 1920×1080 canvas) and make it active. Returns false on empty/duplicate name. */
  createBlankPage(name: string): boolean;
  /** Remove a single page from the workspace. */
  removePage(name: string): void;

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

function pushHistory(entry: HistoryEntry): void {
  history = history.slice(0, historyIndex);
  history.push(entry);
  if (history.length > UNDO_LIMIT) history = history.slice(history.length - UNDO_LIMIT);
  historyIndex = history.length;
}

// Grid prefs live in their own key: they are an editor preference, not
// workspace content — they must never end up in the page YAML or the
// workspace autosave payload.
const GRID_STORAGE_KEY = "uui-web-editor-grid-v1";

export interface GridPrefs {
  enabled: boolean;
  size: number;
}

export function loadGridPrefs(): GridPrefs {
  try {
    const raw = localStorage.getItem(GRID_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (
        typeof p?.enabled === "boolean" &&
        (GRID_SIZES as readonly number[]).includes(p?.size)
      ) {
        return { enabled: p.enabled, size: p.size };
      }
    }
  } catch {
    // no localStorage (SSR) or corrupt payload — fall through to defaults
  }
  return { enabled: false, size: 20 };
}

function saveGridPrefs(enabled: boolean, size: number): void {
  try {
    localStorage.setItem(GRID_STORAGE_KEY, JSON.stringify({ enabled, size }));
  } catch {
    // quota exceeded / SSR — the preference just won't persist
  }
}

// Reference-overlay prefs live in their own key: like the grid, they are an
// editor preference, not workspace content — they must never end up in the
// page YAML or the workspace autosave payload.
const REFERENCE_STORAGE_KEY = "uui-web-editor-reference-v1";

export interface ReferencePrefs {
  enabled: boolean;
  opacity: number;
}

/** Clamp opacity to [0,1]; a corrupt/NaN value falls back to the default. */
function clampOpacity(o: number): number {
  return Number.isFinite(o) ? Math.min(1, Math.max(0, o)) : 0.3;
}

export function loadReferencePrefs(): ReferencePrefs {
  try {
    const raw = localStorage.getItem(REFERENCE_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (typeof p?.enabled === "boolean" && typeof p?.opacity === "number") {
        return { enabled: p.enabled, opacity: clampOpacity(p.opacity) };
      }
    }
  } catch {
    // no localStorage (SSR) or corrupt payload — fall through to defaults
  }
  return { enabled: true, opacity: 0.3 };
}

function saveReferencePrefs(enabled: boolean, opacity: number): void {
  try {
    localStorage.setItem(REFERENCE_STORAGE_KEY, JSON.stringify({ enabled, opacity }));
  } catch {
    // quota exceeded / SSR — the preference just won't persist
  }
}

export const useEditorStore = create<EditorState>((set, get) => ({
  pages: {},
  effects: {},
  components: {},
  images: {},
  imageData: {},
  activePage: undefined,
  mode: "gui",
  tool: "move",
  sidebarTab: "properties",
  selection: [],
  activeColor: "8f8f8f",
  viewport: { zoom: 0.4, panX: 40, panY: 40 },
  animTick: null,
  animPlaying: false,
  placeholderValues: {
    player: "Steve",
    player_name: "Steve",
    server_online: "42",
  },
  // Defaults here; real prefs are restored post-mount (restoreGridPrefs) so
  // SSR markup and the first client render agree (no hydration mismatch).
  gridEnabled: false,
  gridSize: 20,
  // Reference overlay defaults ON so the hotbar guide is visible immediately;
  // like the grid, real prefs are restored post-mount (restoreReferencePrefs)
  // so SSR markup and the first client render agree (no hydration mismatch).
  referenceEnabled: true,
  referenceOpacity: 0.3,
  version: 0,

  openYamlFile(fileName, text, hint) {
    const name = baseName(fileName);
    const path = fileName.replace(/\\/g, "/").toLowerCase();
    const isComponent = hint === "component" || (hint === undefined && path.includes("components/"));
    if (isComponent) {
      set((s) => ({
        components: { ...s.components, [name]: text },
        version: s.version + 1,
      }));
      return name;
    }
    const doc = parseUiDocument(text);
    const isEffect =
      hint === "effect" ||
      (hint === undefined && (path.includes("effects/") || looksLikeEffect(doc)));
    if (!isEffect) {
      // Overwriting an open page must be undoable (QA-A9/QA-A11): record the
      // replacement as a history entry so Ctrl+Z restores in-memory edits and
      // stale earlier entries can never clobber the fresh import.
      const existing = get().pages[name];
      if (existing) {
        if (pending?.pageName === name) pending = null;
        const before = serializeUiDocument(existing);
        const after = serializeUiDocument(doc);
        if (after !== before) pushHistory({ pageName: name, before, after });
      }
    }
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

  openImageFile(fileName, url, data) {
    const name = baseName(fileName);
    // Replacing an image frees the previous object URL (QA-F5).
    const previous = get().images[name];
    if (previous && previous !== url && previous.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(previous);
      } catch {
        // already revoked
      }
    }
    set((s) => ({
      images: { ...s.images, [name]: url },
      imageData: data ? { ...s.imageData, [name]: data } : s.imageData,
      version: s.version + 1,
    }));
    if (!data && typeof fetch === "function") {
      // Fetch the bytes in the background so URL-only images (bundled
      // samples) survive localStorage persistence and zip export (QA-A5).
      // Dropped files and zip imports always pass `data` directly.
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((buf) => {
          set((s) =>
            s.images[name] === url
              ? { imageData: { ...s.imageData, [name]: buf }, version: s.version + 1 }
              : s,
          );
        })
        .catch(() => {
          // unreachable image: stays preview-only
        });
    }
    return name;
  },

  async importZip(data) {
    const ws = await importWorkspaceZip(data);
    const state = get();
    // One bad file must not abort the rest of the package (QA-A4/QA-G5).
    const errors = [...ws.errors];
    const attempt = (label: string, fn: () => void) => {
      try {
        fn();
      } catch (err) {
        errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    for (const [name, text] of Object.entries(ws.pages))
      attempt(`${name}.yml`, () => state.openYamlFile(`pages/${name}.yml`, text, "page"));
    for (const [name, text] of Object.entries(ws.effects))
      attempt(`${name}.yml`, () => state.openYamlFile(`effects/${name}.yml`, text, "effect"));
    for (const [name, text] of Object.entries(ws.components))
      attempt(`${name}.yml`, () =>
        state.openYamlFile(`components/${name}.yml`, text, "component"),
      );
    for (const [name, buf] of Object.entries(ws.images)) {
      attempt(`${name}.png`, () => {
        const url = URL.createObjectURL(new Blob([buf], { type: "image/png" }));
        state.openImageFile(`${name}.png`, url, buf);
      });
    }
    return errors;
  },

  async exportZip() {
    const s = get();
    const images: Record<string, ArrayBuffer> = { ...s.imageData };
    // Fetch bytes for images we only know by URL (e.g. bundled samples).
    await Promise.all(
      Object.entries(s.images)
        .filter(([name]) => !images[name])
        .map(async ([name, url]) => {
          try {
            images[name] = await fetch(url).then((r) => r.arrayBuffer());
          } catch {
            // skip unfetchable image
          }
        }),
    );
    const ws: WorkspaceFiles = {
      pages: Object.fromEntries(
        Object.entries(s.pages).map(([n, d]) => [n, serializeUiDocument(d)]),
      ),
      effects: Object.fromEntries(
        Object.entries(s.effects).map(([n, d]) => [n, serializeUiDocument(d)]),
      ),
      components: { ...s.components },
      images,
    };
    return exportWorkspaceZip(ws);
  },

  setActivePage(name) {
    if (get().pages[name]) set({ activePage: name, selection: [] });
  },

  setMode(mode) {
    set({ mode });
  },

  setTool(tool) {
    set({ tool });
    if (tool === "action") set({ sidebarTab: "actions" });
  },

  setSidebarTab(tab) {
    set({ sidebarTab: tab });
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

  setAnimTick(tick) {
    set({ animTick: tick });
  },

  setAnimPlaying(playing) {
    set({ animPlaying: playing });
  },

  setPlaceholderValue(name, value) {
    set((s) => {
      const next = { ...s.placeholderValues };
      if (value === undefined || value === "") delete next[name];
      else next[name] = value;
      return { placeholderValues: next, version: s.version + 1 };
    });
  },

  toggleGrid() {
    set((s) => {
      const gridEnabled = !s.gridEnabled;
      saveGridPrefs(gridEnabled, s.gridSize);
      return { gridEnabled };
    });
  },

  setGridSize(size) {
    set((s) => {
      saveGridPrefs(s.gridEnabled, size);
      return { gridSize: size };
    });
  },

  restoreGridPrefs() {
    const p = loadGridPrefs();
    set({ gridEnabled: p.enabled, gridSize: p.size });
  },

  toggleReference() {
    set((s) => {
      const referenceEnabled = !s.referenceEnabled;
      saveReferencePrefs(referenceEnabled, s.referenceOpacity);
      return { referenceEnabled };
    });
  },

  setReferenceOpacity(opacity) {
    set((s) => {
      const referenceOpacity = clampOpacity(opacity);
      saveReferencePrefs(s.referenceEnabled, referenceOpacity);
      return { referenceOpacity };
    });
  },

  restoreReferencePrefs() {
    const p = loadReferencePrefs();
    set({ referenceEnabled: p.enabled, referenceOpacity: p.opacity });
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
      components: {},
      images: {},
      imageData: {},
      activePage: undefined,
      selection: [],
      tool: "move",
      sidebarTab: "properties",
      animTick: null,
      animPlaying: false,
      version: 0,
    });
  },

  createBlankPage(name) {
    const key = baseName(name).trim();
    if (!key) return false;
    const lower = key.toLowerCase();
    if (Object.keys(get().pages).some((k) => k.toLowerCase() === lower)) return false;
    // Minimal well-formed page; name-first ordering. setName re-encodes the
    // value as a string so odd names (e.g. "123") stay strings.
    const doc = parseUiDocument("name: page\nblocks: []\n");
    new PageModel(doc).setName(key);
    set((state) => ({
      pages: { ...state.pages, [key]: doc },
      activePage: key,
      selection: [],
      version: state.version + 1,
    }));
    return true;
  },

  removePage(name) {
    const state = get();
    if (!state.pages[name]) return;
    // Purge this page's undo entries and keep the undo/redo boundary correct:
    // entries removed from before the cursor shift the cursor back by that many.
    const removedBeforeCursor = history
      .slice(0, historyIndex)
      .filter((h) => h.pageName === name).length;
    history = history.filter((h) => h.pageName !== name);
    historyIndex -= removedBeforeCursor;
    if (pending?.pageName === name) pending = null;

    const nextPages = { ...state.pages };
    delete nextPages[name];
    const remaining = Object.keys(nextPages);
    const activePage = state.activePage === name ? remaining[0] : state.activePage;
    set({ pages: nextPages, activePage, selection: [], version: state.version + 1 });
  },

  beginEdit(pageName) {
    const name = pageName ?? get().activePage;
    if (!name || !get().pages[name]) return;
    // No nesting (QA-A10): an edit beginning while another transaction is
    // open commits the open one first so neither change is lost.
    if (pending) get().commitEdit();
    pending = { pageName: name, before: serializeUiDocument(get().pages[name]) };
  },

  commitEdit() {
    if (!pending) return;
    const doc = get().pages[pending.pageName];
    const after = doc ? serializeUiDocument(doc) : pending.before;
    if (after !== pending.before) {
      pushHistory({ pageName: pending.pageName, before: pending.before, after });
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
    // Never rewrite the document under an open transaction (QA-A10) — the
    // commit would otherwise record an inverted diff.
    if (pending) return;
    if (historyIndex <= 0) return;
    historyIndex--;
    const entry = history[historyIndex];
    set((s) => ({
      pages: { ...s.pages, [entry.pageName]: parseUiDocument(entry.before) },
      version: s.version + 1,
    }));
  },

  redo() {
    if (pending) return; // see undo()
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

// ---------------------------------------------------------------------------
// Workspace persistence (localStorage autosave/restore)

const STORAGE_KEY = "uui-web-editor-workspace-v1";

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function base64ToBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

interface PersistedWorkspace {
  pages: Record<string, string>;
  effects: Record<string, string>;
  components: Record<string, string>;
  images: Record<string, string>;
  activePage?: string;
}

export function persistWorkspace(): void {
  const s = useEditorStore.getState();
  if (Object.keys(s.pages).length + Object.keys(s.effects).length === 0) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  const data: PersistedWorkspace = {
    pages: Object.fromEntries(
      Object.entries(s.pages).map(([n, d]) => [n, serializeUiDocument(d)]),
    ),
    effects: Object.fromEntries(
      Object.entries(s.effects).map(([n, d]) => [n, serializeUiDocument(d)]),
    ),
    components: s.components,
    images: Object.fromEntries(
      Object.entries(s.imageData).map(([n, buf]) => [n, bufferToBase64(buf)]),
    ),
    activePage: s.activePage,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    // quota exceeded — autosave skipped; the next launch restores an older
    // session (QA-A5). Surface it at least in the console.
    console.warn("Workspace autosave failed (localStorage quota?):", err);
  }
}

/** Object.entries limited to string values (corrupt payloads may hold anything). */
function stringEntries(value: unknown): [string, string][] {
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).filter(
    (e): e is [string, string] => typeof e[1] === "string",
  );
}

export function restoreWorkspace(): boolean {
  let data: PersistedWorkspace;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    data = JSON.parse(raw);
  } catch {
    return false;
  }
  // A null/garbage payload must never crash the editor on startup (QA-A1) —
  // one corrupt entry is skipped rather than aborting the whole restore.
  if (data === null || typeof data !== "object") return false;
  const store = useEditorStore.getState();
  const attempt = (label: string, fn: () => void): boolean => {
    try {
      fn();
      return true;
    } catch (err) {
      console.warn(`Skipping corrupt workspace entry "${label}":`, err);
      return false;
    }
  };
  let restoredPages = 0;
  for (const [name, text] of stringEntries(data.pages)) {
    if (attempt(name, () => store.openYamlFile(`pages/${name}.yml`, text, "page")))
      restoredPages++;
  }
  for (const [name, text] of stringEntries(data.effects))
    attempt(name, () => store.openYamlFile(`effects/${name}.yml`, text, "effect"));
  for (const [name, text] of stringEntries(data.components))
    attempt(name, () => store.openYamlFile(`components/${name}.yml`, text, "component"));
  for (const [name, b64] of stringEntries(data.images)) {
    attempt(name, () => {
      const buf = base64ToBuffer(b64);
      const url = URL.createObjectURL(new Blob([buf], { type: "image/png" }));
      store.openImageFile(`${name}.png`, url, buf);
    });
  }
  if (typeof data.activePage === "string") store.setActivePage(data.activePage);
  return restoredPages > 0;
}

/** Debounced autosave on every mutation. Returns an unsubscribe function. */
export function enableWorkspaceAutosave(delayMs = 1000): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsub = useEditorStore.subscribe((state, prev) => {
    if (state.version === prev.version && state.activePage === prev.activePage) return;
    clearTimeout(timer);
    timer = setTimeout(persistWorkspace, delayMs);
  });
  return () => {
    clearTimeout(timer);
    unsub();
  };
}

export function clearPersistedWorkspace(): void {
  localStorage.removeItem(STORAGE_KEY);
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
