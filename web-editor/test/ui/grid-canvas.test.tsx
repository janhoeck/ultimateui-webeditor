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

  it("multi-select: the primary element snaps, followers move by the same delta", () => {
    const name = setup(`name: grid
blocks:
- type: block
  id: a
  x: 100.0
  y: 100.0
  width: 50.0
  height: 50.0
- type: block
  id: b
  x: 205.0
  y: 100.0
  width: 50.0
  height: 50.0
`);
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(screen.getByTestId("el-1"), { button: 0, shiftKey: true });
    fireEvent.pointerUp(window);
    dragBlock(37, 13);
    // primary lands on the grid (140/120, delta +40/+20); the follower keeps
    // its off-grid offset and moves by the same delta
    expect(blockAt(name, 0).x()).toBe(140);
    expect(blockAt(name, 0).y()).toBe(120);
    expect(blockAt(name, 1).x()).toBe(245);
    expect(blockAt(name, 1).y()).toBe(120);
  });
});

const ROTATED_PAGE = `name: grid
blocks:
- type: block
  id: a
  x: 100.0
  y: 100.0
  width: 50.0
  height: 50.0
  rotation: 45.0
`;

function selectBlock() {
  fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
  fireEvent.pointerUp(window);
}

function dragHandle(id: string, dx: number, dy: number, opts: { shiftKey?: boolean } = {}) {
  fireEvent.pointerDown(screen.getByTestId(`scale-handle-${id}`), {
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  fireEvent.pointerMove(window, { clientX: dx, clientY: dy, ...opts });
  fireEvent.pointerUp(window);
}

describe("EditorCanvas grid resize snapping", () => {
  it("grid off: resize stays free", () => {
    const name = setup();
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("e", 17, 0);
    expect(blockAt(name).width()).toBe(67);
  });

  it("grid on: e-handle snaps the right edge to a grid line", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("e", 17, 0);
    // right edge 150+17=167 -> 160 => width 60; origin untouched
    expect(blockAt(name).width()).toBe(60);
    expect(blockAt(name).x()).toBe(100);
  });

  it("grid on: w-handle snaps the left edge and offsets x", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("w", -13, 0);
    // left edge 100-13=87 -> 80 => x 80, width 70
    expect(blockAt(name).x()).toBe(80);
    expect(blockAt(name).width()).toBe(70);
  });

  it("grid on + shift on a corner keeps proportional resize (no grid)", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("se", 17, 3, { shiftKey: true });
    // proportional (ratio 1): both follow the dominant axis, unquantized
    expect(blockAt(name).width()).toBe(67);
    expect(blockAt(name).height()).toBe(67);
  });

  it("grid on: rotated elements quantize width to grid multiples", () => {
    const name = setup(ROTATED_PAGE);
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("e", 17, 0);
    // local dx = 17*cos45 ~= 12.02 -> 62.02 -> nearest multiple 60
    expect(blockAt(name).width()).toBe(60);
  });

  it("grid on: a sub-half-cell element grows to one cell instead of collapsing", () => {
    const name = setup(`name: grid
blocks:
- type: block
  id: a
  x: 100.0
  y: 100.0
  width: 8.0
  height: 50.0
`);
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("e", 1, 0);
    // right edge 108+1 snaps back to 100 (would collapse) -> bump one cell
    // outward: right edge 120 => width 20, origin untouched
    expect(blockAt(name).width()).toBe(20);
    expect(blockAt(name).x()).toBe(100);
  });
});

describe("EditorCanvas grid overlay", () => {
  it("hidden while the grid is off", () => {
    setup();
    render(<EditorCanvas />);
    expect(screen.queryByTestId("grid-overlay")).toBeNull();
  });

  it("visible when the grid is on, sized to the grid cells", () => {
    setup();
    useEditorStore.setState({ gridEnabled: true, gridSize: 40 });
    render(<EditorCanvas />);
    const overlay = screen.getByTestId("grid-overlay");
    expect(overlay.style.backgroundSize).toBe("40px 40px");
    expect(overlay.style.pointerEvents).toBe("none");
  });

  it("hidden when cells fall below ~4 screen px (zoomed far out)", () => {
    setup();
    useEditorStore.setState({ gridEnabled: true, gridSize: 20 });
    useEditorStore.getState().setViewport({ zoom: 0.1 }); // 20 * 0.1 = 2px
    render(<EditorCanvas />);
    expect(screen.queryByTestId("grid-overlay")).toBeNull();
  });
});
