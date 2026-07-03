// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorCanvas } from "@/components/editor/EditorCanvas";
import { PageModel } from "@/lib/model";
import { useEditorStore } from "@/store/editor";

const PAGE = `name: grid
blocks:
- type: block
  id: a
  x: 100.0
  y: 100.0
  width: 50.0
  height: 50.0
`;

function setup(pageText = PAGE): string {
  useEditorStore.getState().closeAll();
  const name = useEditorStore.getState().openYamlFile("pages/grid.yml", pageText);
  useEditorStore.getState().setActivePage(name);
  useEditorStore.getState().setViewport({ zoom: 1, panX: 0, panY: 0 });
  useEditorStore.setState({ gridEnabled: false, gridSize: 20 });
  return name;
}

function blockAt(name: string, index = 0) {
  return new PageModel(useEditorStore.getState().pages[name]).blocks()[index];
}

function dragBlock(dx: number, dy: number, opts: { shiftKey?: boolean } = {}) {
  fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(window, { clientX: dx, clientY: dy, ...opts });
  fireEvent.pointerUp(window);
}

describe("EditorCanvas grid move snapping", () => {
  it("grid off: drag stays free", () => {
    const name = setup();
    render(<EditorCanvas />);
    dragBlock(37, 13);
    expect(blockAt(name).x()).toBe(137);
    expect(blockAt(name).y()).toBe(113);
  });

  it("grid on: the dragged corner lands on grid multiples", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 13);
    expect(blockAt(name).x()).toBe(140); // 137 -> 140
    expect(blockAt(name).y()).toBe(120); // 113 -> 120
  });

  it("grid on: an off-grid element is pulled onto the grid on both axes", () => {
    // horizontal-only drag still quantizes y — flush alignment by design
    const name = setup(PAGE.replace("y: 100.0", "y: 113.0"));
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 0);
    expect(blockAt(name).x()).toBe(140);
    expect(blockAt(name).y()).toBe(120); // 113 -> 120 despite dy=0
  });

  it("shift-drag uses edge snapping and ignores the grid", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    // no edge candidates near (137, 113) on an otherwise empty page ->
    // position stays free instead of grid-quantized
    dragBlock(37, 13, { shiftKey: true });
    expect(blockAt(name).x()).toBe(137);
    expect(blockAt(name).y()).toBe(113);
  });

  it("grid move is undoable in one step", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 13);
    useEditorStore.getState().undo();
    expect(blockAt(name).x()).toBe(100);
    expect(blockAt(name).y()).toBe(100);
  });

  it("grid on: the item CONTENT rect drives the snap, not the YAML box (WYSIWYG)", () => {
    // 40x40 item box -> content is 22x22, offset (+9, +18) inside the box
    // (ITEM_CONTENT_RATIO 0.55, centered, bottom-anchored).
    const name = setup(`name: grid
blocks:
- type: block
  id: item
  item: DIAMOND
  x: 100.0
  y: 100.0
  width: 40.0
  height: 40.0
`);
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 13);
    // content top-left starts at (109, 118); dragged to (146, 131); snaps to
    // (140, 140) => box lands at (131, 122). Raw-box snapping would give
    // (140, 120) instead — this test tells the two apart.
    expect(blockAt(name).x()).toBe(131);
    expect(blockAt(name).y()).toBe(122);
  });
});
