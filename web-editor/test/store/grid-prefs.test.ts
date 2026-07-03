// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { loadGridPrefs, useEditorStore } from "@/store/editor";

const KEY = "uui-web-editor-grid-v1";

describe("grid preferences", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.setState({ gridEnabled: false, gridSize: 20 });
  });

  it("defaults to disabled, size 20", () => {
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
  });

  it("toggleGrid flips the flag and persists it", () => {
    useEditorStore.getState().toggleGrid();
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(loadGridPrefs()).toEqual({ enabled: true, size: 20 });
    useEditorStore.getState().toggleGrid();
    expect(useEditorStore.getState().gridEnabled).toBe(false);
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
  });

  it("setGridSize updates and persists the size", () => {
    useEditorStore.getState().setGridSize(40);
    expect(useEditorStore.getState().gridSize).toBe(40);
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 40 });
  });

  it("restoreGridPrefs applies persisted values to the store", () => {
    localStorage.setItem(KEY, JSON.stringify({ enabled: true, size: 10 }));
    useEditorStore.getState().restoreGridPrefs();
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(useEditorStore.getState().gridSize).toBe(10);
  });

  it("rejects corrupt or out-of-range payloads", () => {
    localStorage.setItem(KEY, '{"enabled":"yes","size":7}');
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
    localStorage.setItem(KEY, "not json");
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
  });

  it("closeAll keeps grid preferences (editor pref, not workspace content)", () => {
    useEditorStore.getState().toggleGrid();
    useEditorStore.getState().setGridSize(40);
    useEditorStore.getState().closeAll();
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(useEditorStore.getState().gridSize).toBe(40);
  });
});
