// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PropertiesPanel } from "@/components/editor/PropertiesPanel";
import { LayersPanel } from "@/components/editor/LayersPanel";
import { serializeUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";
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
    expect((screen.getByLabelText("Opacity") as HTMLInputElement).value).toBe("42");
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
    const opacity = screen.getByLabelText("Opacity") as HTMLInputElement;
    fireEvent.change(opacity, { target: { value: "50" } });
    fireEvent.keyDown(opacity, { key: "Enter" });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].opacity()).toBe(128);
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

  it("toggles visibility", () => {
    const name = setup();
    render(<LayersPanel />);
    const row = screen.getByTestId("layer-row-0");
    fireEvent.click(within(row).getByTitle("Toggle visibility"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].visible()).toBe(false);
  });
});
