import { create } from "zustand";
import { UDocument, parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";

export type ViewMode = "gui" | "hud";

export interface EditorState {
  /** Parsed page documents by page name (filename without .yml). */
  pages: Record<string, UDocument>;
  /** Parsed effect documents by effect name. */
  effects: Record<string, UDocument>;
  /** Image name (filename without .png) -> displayable URL. */
  images: Record<string, string>;
  activePage: string | undefined;
  mode: ViewMode;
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
  touch(): void;
  closeAll(): void;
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

export const useEditorStore = create<EditorState>((set, get) => ({
  pages: {},
  effects: {},
  images: {},
  activePage: undefined,
  mode: "gui",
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
    if (get().pages[name]) set({ activePage: name });
  },

  setMode(mode) {
    set({ mode });
  },

  touch() {
    set((s) => ({ version: s.version + 1 }));
  },

  closeAll() {
    set({ pages: {}, effects: {}, images: {}, activePage: undefined, version: 0 });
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
  if (!state.activePage || !state.pages[state.activePage]) {
    const first = Object.keys(state.pages)[0];
    if (first) state.setActivePage(first);
  } else if (state.pages["profile"]) {
    state.setActivePage("profile");
  }
}
