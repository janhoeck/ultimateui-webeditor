// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useEditorStore, persistWorkspace, restoreWorkspace } from "@/store/editor";
import { readFixture } from "../fixtures";

const STORAGE_KEY = "uui-web-editor-workspace-v1";

function reset(): void {
  useEditorStore.getState().closeAll();
  localStorage.clear();
}

describe("QA-A1: restoreWorkspace never crashes on corrupt persisted data", () => {
  beforeEach(reset);

  it("survives a null payload", () => {
    localStorage.setItem(STORAGE_KEY, "null");
    expect(() => restoreWorkspace()).not.toThrow();
    expect(restoreWorkspace()).toBe(false);
  });

  it("survives a non-object payload", () => {
    localStorage.setItem(STORAGE_KEY, '"hello"');
    expect(() => restoreWorkspace()).not.toThrow();
    expect(restoreWorkspace()).toBe(false);
  });

  it("survives corrupt YAML in a persisted page and keeps the valid ones", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        pages: {
          broken: "foo: [unclosed",
          good: readFixture("examples/Profile/pages/profile.yml"),
        },
        effects: {},
        components: {},
        images: {},
      }),
    );
    expect(() => restoreWorkspace()).not.toThrow();
    const s = useEditorStore.getState();
    expect(s.pages["good"]).toBeDefined();
    expect(s.pages["broken"]).toBeUndefined();
  });

  it("survives invalid base64 image data", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        pages: { good: readFixture("examples/Profile/pages/profile.yml") },
        effects: {},
        components: {},
        images: { bad: "@@not-base64@@" },
      }),
    );
    expect(() => restoreWorkspace()).not.toThrow();
    expect(useEditorStore.getState().pages["good"]).toBeDefined();
    expect(useEditorStore.getState().images["bad"]).toBeUndefined();
  });

  it("survives corrupt effects/components without dropping pages", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        pages: { good: readFixture("examples/Profile/pages/profile.yml") },
        effects: { broken: "x: [oops" },
        components: 42,
        images: {},
      }),
    );
    expect(() => restoreWorkspace()).not.toThrow();
    expect(useEditorStore.getState().pages["good"]).toBeDefined();
  });

  it("QA-A4: importZip keeps the valid files when one page is corrupt", async () => {
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    zip.file("pages/broken.yml", "foo: [unclosed");
    zip.file("pages/good.yml", readFixture("examples/Profile/pages/profile.yml"));
    const buf = await zip.generateAsync({ type: "arraybuffer" });
    const errors = await useEditorStore.getState().importZip(buf);
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain("broken.yml");
    const s = useEditorStore.getState();
    expect(s.pages["good"]).toBeDefined();
    expect(s.pages["broken"]).toBeUndefined();
  });

  it("round-trips a healthy workspace", () => {
    const store = useEditorStore.getState();
    store.openYamlFile(
      "pages/profile.yml",
      readFixture("examples/Profile/pages/profile.yml"),
    );
    persistWorkspace();
    useEditorStore.getState().closeAll();
    expect(restoreWorkspace()).toBe(true);
    expect(useEditorStore.getState().pages["profile"]).toBeDefined();
  });

  it("QA-A5: URL-only images are fetched and survive persist/restore", async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).buffer;
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(bytes),
    });
    vi.stubGlobal("fetch", fetchMock);
    // jsdom has no URL.createObjectURL; restore uses it for the blob preview
    if (typeof URL.createObjectURL !== "function") {
      (URL as unknown as { createObjectURL: () => string }).createObjectURL = () =>
        "blob:mock";
    }
    try {
      const store = useEditorStore.getState();
      store.openYamlFile(
        "pages/profile.yml",
        readFixture("examples/Profile/pages/profile.yml"),
      );
      // sample-style image: URL only, no bytes
      store.openImageFile("crafting.png", "/samples/images/crafting.png");
      await vi.waitFor(() => {
        expect(useEditorStore.getState().imageData["crafting"]).toBeDefined();
      });
      persistWorkspace();
      useEditorStore.getState().closeAll();
      expect(restoreWorkspace()).toBe(true);
      const s = useEditorStore.getState();
      expect(s.images["crafting"]).toBeDefined();
      expect(new Uint8Array(s.imageData["crafting"])).toEqual(new Uint8Array(bytes));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
