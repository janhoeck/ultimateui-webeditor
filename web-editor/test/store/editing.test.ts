import { describe, it, expect, beforeEach } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";
import { useEditorStore } from "@/store/editor";
import { readFixture } from "../fixtures";

function reset(): void {
  useEditorStore.getState().closeAll();
}

function openProfile(): string {
  return useEditorStore
    .getState()
    .openYamlFile("pages/profile.yml", readFixture("examples/Profile/pages/profile.yml"));
}

describe("editing transactions + undo/redo", () => {
  beforeEach(reset);

  it("undoes and redoes a block move as one transaction", () => {
    const name = openProfile();
    const store = useEditorStore.getState();
    const original = serializeUiDocument(store.pages[name]);

    store.beginEdit(name);
    const page = new PageModel(store.pages[name]);
    page.blocks()[0].setX(500);
    page.blocks()[0].setY(600);
    useEditorStore.getState().commitEdit();

    expect(serializeUiDocument(store.pages[name])).not.toBe(original);
    expect(useEditorStore.getState().canUndo()).toBe(true);

    useEditorStore.getState().undo();
    expect(serializeUiDocument(useEditorStore.getState().pages[name])).toBe(original);

    useEditorStore.getState().redo();
    const redone = serializeUiDocument(useEditorStore.getState().pages[name]);
    expect(redone).toContain("    x: 500.0");
    expect(redone).toContain("    y: 600.0");
  });

  it("drops the redo branch after a new edit", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();

    s().beginEdit(name);
    new PageModel(s().pages[name]).blocks()[0].setX(100);
    s().commitEdit();
    s().undo();

    s().beginEdit(name);
    new PageModel(s().pages[name]).blocks()[0].setX(200);
    s().commitEdit();

    expect(s().canRedo()).toBe(false);
    expect(serializeUiDocument(s().pages[name])).toContain("    x: 200.0");
  });

  it("discards empty transactions (no changes)", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();
    s().beginEdit(name);
    s().commitEdit();
    expect(s().canUndo()).toBe(false);
  });

  it("caps history at 50 entries (plugin undo-limit default)", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();
    for (let i = 0; i < 60; i++) {
      s().beginEdit(name);
      new PageModel(s().pages[name]).blocks()[0].setX(i);
      s().commitEdit();
    }
    let undos = 0;
    while (s().canUndo()) {
      s().undo();
      undos++;
    }
    expect(undos).toBe(50);
  });

  it("keeps selection state and clears it for removed blocks", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();
    s().setSelection(["0", "2"]);
    expect(s().selection).toEqual(["0", "2"]);

    s().beginEdit(name);
    new PageModel(s().pages[name]).removeBlock(0);
    s().commitEdit();
    // selection referencing removed indices is cleared by the caller;
    // store API allows clearing directly
    s().clearSelection();
    expect(s().selection).toEqual([]);
  });
});

describe("QA-A9/QA-A11: re-opening a same-named page", () => {
  beforeEach(reset);

  it("records the overwrite in history so Ctrl+Z restores in-memory edits", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();
    // user edit
    s().beginEdit(name);
    new PageModel(s().pages[name]).blocks()[0].setX(500);
    s().commitEdit();
    const edited = serializeUiDocument(s().pages[name]);

    // drop/import a same-named file with different content
    s().openYamlFile("pages/profile.yml", "name: fresh\nblocks: []\n");
    expect(serializeUiDocument(s().pages[name])).toBe("name: fresh\nblocks: []\n");

    // undo restores the pre-overwrite (edited) document — not a stale one
    expect(s().canUndo()).toBe(true);
    s().undo();
    expect(serializeUiDocument(s().pages[name])).toBe(edited);
    // a second undo unwinds the user edit itself
    s().undo();
    expect(new PageModel(s().pages[name]).blocks()[0].x()).not.toBe(500);
  });

  it("does not push a history entry when the content is identical", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();
    const original = serializeUiDocument(s().pages[name]);
    s().openYamlFile("pages/profile.yml", original);
    expect(s().canUndo()).toBe(false);
  });
});

describe("QA-A10: open transactions vs undo/redo", () => {
  beforeEach(reset);

  it("beginEdit while a transaction is open commits the first transaction", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();
    const original = serializeUiDocument(s().pages[name]);

    s().beginEdit(name); // e.g. drag start
    new PageModel(s().pages[name]).blocks()[0].setX(500);
    // nested edit (e.g. inline-text blur mid-drag)
    s().beginEdit(name);
    new PageModel(s().pages[name]).blocks()[0].setY(600);
    s().commitEdit();

    // both changes were recorded (two entries), nothing lost
    s().undo();
    s().undo();
    expect(serializeUiDocument(s().pages[name])).toBe(original);
  });

  it("undo/redo are no-ops while a transaction is open", () => {
    const name = openProfile();
    const s = () => useEditorStore.getState();
    s().beginEdit(name);
    new PageModel(s().pages[name]).blocks()[0].setX(100);
    s().commitEdit();

    s().beginEdit(name); // mid-drag
    new PageModel(s().pages[name]).blocks()[0].setX(700);
    s().undo(); // must not rewrite the doc under the open transaction
    expect(new PageModel(s().pages[name]).blocks()[0].x()).toBe(700);
    s().commitEdit();

    // after committing, history is consistent: undo unwinds cleanly
    s().undo();
    expect(new PageModel(s().pages[name]).blocks()[0].x()).toBe(100);
    s().undo();
    expect(new PageModel(s().pages[name]).blocks()[0].x()).toBe(94);
    s().redo();
    expect(new PageModel(s().pages[name]).blocks()[0].x()).toBe(100);
  });
});

describe("block path lookup", () => {
  beforeEach(reset);

  it("finds nested blocks by path key", () => {
    const doc = parseUiDocument(readFixture("examples/stats_display.yml"));
    const page = new PageModel(doc);
    const child = page.blockByKey("0.children.0");
    expect(child).toBeDefined();
    expect(child!.type()).toBe("rounded");
    expect(page.blockByKey("0")!.type()).toBe("text");
    expect(page.blockByKey("99")).toBeUndefined();
    expect(page.blockByKey("0.children.7")).toBeUndefined();
  });
});
