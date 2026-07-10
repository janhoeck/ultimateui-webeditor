// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { PropertiesPanel } from "@/components/editor/PropertiesPanel";
import { LayersPanel } from "@/components/editor/LayersPanel";
import { serializeUiDocument } from "@/lib/uiyaml";
import { PageModel, readAnimation } from "@/lib/model";
import { useEditorStore } from "@/store/editor";
import { readFixture } from "../fixtures";

function setup(fixture = "examples/Profile/pages/profile.yml"): string {
  useEditorStore.getState().closeAll();
  const name = useEditorStore.getState().openYamlFile("pages/test.yml", readFixture(fixture));
  useEditorStore.getState().setActivePage(name);
  return name;
}

describe("PropertiesPanel", () => {
  beforeEach(() => setup());

  it("shows the selected block's raw values", () => {
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    expect((screen.getByLabelText("X") as HTMLInputElement).value).toBe("94.0");
    expect((screen.getByLabelText("Y") as HTMLInputElement).value).toBe("209.0");
    expect((screen.getByLabelText("Width") as HTMLInputElement).value).toBe("463.0");
    expect((screen.getByLabelText("Opacity (0-100)") as HTMLInputElement).value).toBe("42");
  });

  it("commits a numeric edit on Enter (undoable)", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const x = screen.getByLabelText("X") as HTMLInputElement;
    fireEvent.change(x, { target: { value: "150" } });
    fireEvent.keyDown(x, { key: "Enter" });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(150);
    expect(useEditorStore.getState().canUndo()).toBe(true);
  });

  it("preserves expressions typed into numeric fields", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const x = screen.getByLabelText("X") as HTMLInputElement;
    fireEvent.change(x, { target: { value: "1920/2" } });
    fireEvent.keyDown(x, { key: "Enter" });
    const out = serializeUiDocument(useEditorStore.getState().pages[name]);
    expect(out).toContain("    x: 1920/2");
  });

  it("edits opacity through the 0-100 UI scale", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const opacity = screen.getByLabelText("Opacity (0-100)") as HTMLInputElement;
    fireEvent.change(opacity, { target: { value: "50" } });
    fireEvent.keyDown(opacity, { key: "Enter" });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].opacity()).toBe(128);
  });

  it("QA-A2: rejects garbage in numeric fields and flags the input", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const before = serializeUiDocument(useEditorStore.getState().pages[name]);
    const x = screen.getByLabelText("X") as HTMLInputElement;
    fireEvent.change(x, { target: { value: "abc" } });
    fireEvent.keyDown(x, { key: "Enter" });
    // nothing written to the document
    expect(serializeUiDocument(useEditorStore.getState().pages[name])).toBe(before);
    expect(useEditorStore.getState().canUndo()).toBe(false);
    // field is visibly flagged, text preserved for correction
    expect(x).toHaveAttribute("aria-invalid", "true");
    expect(x.value).toBe("abc");
    // Escape reverts to the model value and clears the flag
    fireEvent.keyDown(x, { key: "Escape" });
    expect(x.value).toBe("94.0");
    expect(x).not.toHaveAttribute("aria-invalid");
  });

  it("QA-A2: rejects '-', '1.2.3' and empty; keeps expressions and placeholders", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const before = serializeUiDocument(useEditorStore.getState().pages[name]);
    const y = screen.getByLabelText("Y") as HTMLInputElement;
    for (const bad of ["-", "1.2.3", " ", "5/0"]) {
      fireEvent.change(y, { target: { value: bad } });
      fireEvent.keyDown(y, { key: "Enter" });
      expect(serializeUiDocument(useEditorStore.getState().pages[name])).toBe(before);
      fireEvent.keyDown(y, { key: "Escape" });
    }
    const w = screen.getByLabelText("Width") as HTMLInputElement;
    fireEvent.change(w, { target: { value: "%server_online% MIN=1,MAX=20,DEFAULT=20%" } });
    fireEvent.keyDown(w, { key: "Enter" });
    expect(serializeUiDocument(useEditorStore.getState().pages[name])).toContain(
      "%server_online% MIN=1,MAX=20,DEFAULT=20%",
    );
  });

  it("QA-E5: opacity rejects '50abc' instead of committing 50", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const before = serializeUiDocument(useEditorStore.getState().pages[name]);
    const opacity = screen.getByLabelText("Opacity (0-100)") as HTMLInputElement;
    fireEvent.change(opacity, { target: { value: "50abc" } });
    fireEvent.keyDown(opacity, { key: "Enter" });
    expect(serializeUiDocument(useEditorStore.getState().pages[name])).toBe(before);
    expect(opacity).toHaveAttribute("aria-invalid", "true");
  });

  it("QA-E2: a color-picker drag is a single undo transaction", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const picker = screen.getByLabelText("Color picker") as HTMLInputElement;
    // native pickers fire change per pixel of drag
    fireEvent.change(picker, { target: { value: "#ff0000" } });
    fireEvent.change(picker, { target: { value: "#ff5500" } });
    fireEvent.change(picker, { target: { value: "#ff8800" } });
    fireEvent.blur(picker);
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].colorHex()).toBe("ff8800");
    const s = useEditorStore.getState();
    expect(s.canUndo()).toBe(true);
    s.undo();
    // ONE undo restores the original color — the drag was one entry
    expect(new PageModel(useEditorStore.getState().pages[name]).blocks()[0].colorHex()).toBe(
      "000000",
    );
    expect(useEditorStore.getState().canUndo()).toBe(false);
  });

  it("edits the color and keeps rounded corners in sync", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    render(<PropertiesPanel />);
    const color = screen.getByLabelText("Color hex") as HTMLInputElement;
    fireEvent.change(color, { target: { value: "ff8800" } });
    fireEvent.keyDown(color, { key: "Enter" });
    const out = serializeUiDocument(useEditorStore.getState().pages[name]);
    expect(out).toContain("  color: ff8800");
    expect(out).toContain("    tl: <#ff8800>");
  });
});

describe("PropertiesPanel record mode", () => {
  beforeEach(() => setup());

  function armRecording(name: string, tick: number) {
    const store = useEditorStore.getState();
    store.setSelection(["0"]);
    store.setTool("animation");
    store.setAnimTick(tick);
    return name;
  }

  it("editing X at a playhead tick > 0 records a position keyframe, base untouched", () => {
    const name = armRecording(setup(), 20);
    render(<PropertiesPanel />);
    const x = screen.getByLabelText("X") as HTMLInputElement;
    fireEvent.change(x, { target: { value: "500" } });
    fireEvent.keyDown(x, { key: "Enter" });
    const block = new PageModel(useEditorStore.getState().pages[name]).blocks()[0];
    const anim = readAnimation(block)!;
    expect((anim.tracks.position.find((k) => k.tick === 20)!.value as { x: number }).x).toBe(500);
    expect(block.x()).toBe(94); // recording at tick > 0 leaves the base pose alone
  });

  it("editing rotation at tick 0 records a keyframe and syncs the base", () => {
    const name = armRecording(setup(), 0);
    render(<PropertiesPanel />);
    const rot = screen.getByLabelText("Rotation") as HTMLInputElement;
    fireEvent.change(rot, { target: { value: "30" } });
    fireEvent.keyDown(rot, { key: "Enter" });
    const block = new PageModel(useEditorStore.getState().pages[name]).blocks()[0];
    expect(readAnimation(block)!.tracks.rotation.find((k) => k.tick === 0)!.value).toBe(30);
    expect(block.rotation()).toBe(30); // tick-0 edit keeps rest == start
  });

  it("with the animation tool off, editing X still writes the base (no keyframe)", () => {
    const name = setup();
    useEditorStore.getState().setSelection(["0"]);
    useEditorStore.getState().setTool("move");
    render(<PropertiesPanel />);
    const x = screen.getByLabelText("X") as HTMLInputElement;
    fireEvent.change(x, { target: { value: "150" } });
    fireEvent.keyDown(x, { key: "Enter" });
    const block = new PageModel(useEditorStore.getState().pages[name]).blocks()[0];
    expect(block.x()).toBe(150);
    expect(readAnimation(block)).toBeUndefined();
  });
});

describe("LayersPanel", () => {
  beforeEach(() => setup());

  it("lists top-level blocks front-most first and selects on click", () => {
    render(<LayersPanel />);
    const rows = screen.getAllByTestId(/layer-row-/);
    expect(rows.length).toBe(28);
    // front-most = highest layer = img_close (layer 7)
    expect(rows[0]).toHaveTextContent("close");
    fireEvent.click(rows[0]);
    expect(useEditorStore.getState().selection).toEqual(["27"]);
  });

  it("moves a block up in z-order by bumping its layer", () => {
    const name = setup();
    render(<LayersPanel />);
    const row = screen.getByTestId("layer-row-26"); // text '100/500' layer 6
    fireEvent.click(within(row).getByTitle("Move up"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[26].layer()).toBeGreaterThan(7);
    expect(useEditorStore.getState().canUndo()).toBe(true);
  });

  it("QA-E3: reordering same-layer blocks works via document order", () => {
    useEditorStore.getState().closeAll();
    const name = useEditorStore
      .getState()
      .openYamlFile(
        "pages/z.yml",
        "blocks:\n- type: block\n  id: a\n- type: block\n  id: b\n- type: block\n  id: c\n",
      );
    useEditorStore.getState().setActivePage(name);
    render(<LayersPanel />);
    // rows are top-first; all layers 0 → document order c, b, a
    let rows = screen.getAllByTestId(/layer-row-/);
    expect(rows.map((r) => r.textContent)).toEqual(["c0", "b0", "a0"]);
    // move the bottom-most (a) up over b
    fireEvent.click(within(rows[2]).getByTitle("Move up"));
    rows = screen.getAllByTestId(/layer-row-/);
    expect(rows.map((r) => r.textContent)).toEqual(["c0", "a0", "b0"]);
    expect(useEditorStore.getState().canUndo()).toBe(true);
    // undo restores the original order
    act(() => useEditorStore.getState().undo());
    rows = screen.getAllByTestId(/layer-row-/);
    expect(rows.map((r) => r.textContent)).toEqual(["c0", "b0", "a0"]);
  });

  it("toggles visibility", () => {
    const name = setup();
    render(<LayersPanel />);
    const row = screen.getByTestId("layer-row-0");
    fireEvent.click(within(row).getByTitle("Toggle visibility"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].visible()).toBe(false);
  });
});
