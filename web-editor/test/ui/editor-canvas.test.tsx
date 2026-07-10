// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorCanvas } from "@/components/editor/EditorCanvas";
import { serializeUiDocument } from "@/lib/uiyaml";
import { PageModel, readAnimation } from "@/lib/model";
import { useEditorStore } from "@/store/editor";
import { readFixture } from "../fixtures";

function setup(fixture = "examples/Profile/pages/profile.yml"): string {
  useEditorStore.getState().closeAll();
  const name = useEditorStore.getState().openYamlFile("pages/test.yml", readFixture(fixture));
  useEditorStore.getState().setActivePage(name);
  useEditorStore.getState().setViewport({ zoom: 1, panX: 0, panY: 0 });
  return name;
}

function renderCanvas() {
  return render(<EditorCanvas />);
}

describe("EditorCanvas selection", () => {
  beforeEach(() => setup());

  it("selects a block on click (move tool)", () => {
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 100, clientY: 300 });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().selection).toEqual(["0"]);
    expect(screen.getByTestId("selection-box-0")).toBeInTheDocument();
  });

  it("shift-click adds to the selection", () => {
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(screen.getByTestId("el-2"), { button: 0, shiftKey: true });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().selection).toEqual(["0", "2"]);
  });

  it("QA-D6: shift-click on a selected element deselects it", () => {
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(screen.getByTestId("el-2"), { button: 0, shiftKey: true });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, shiftKey: true });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().selection).toEqual(["2"]);
  });

  it("clears selection when clicking the empty canvas", () => {
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(screen.getByTestId("editor-canvas"), { button: 0 });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().selection).toEqual([]);
  });
});

describe("EditorCanvas move tool", () => {
  beforeEach(() => setup());

  it("dragging a block writes new position and is undoable", () => {
    const name = setup();
    renderCanvas();
    const el = screen.getByTestId("el-0"); // rounded at x94 y209
    fireEvent.pointerDown(el, { button: 0, clientX: 200, clientY: 400 });
    fireEvent.pointerMove(window, { clientX: 260, clientY: 430 });
    fireEvent.pointerUp(window);

    const store = useEditorStore.getState();
    const page = new PageModel(store.pages[name]);
    expect(page.blocks()[0].x()).toBe(154); // 94 + 60
    expect(page.blocks()[0].y()).toBe(239); // 209 + 30
    expect(store.canUndo()).toBe(true);
    store.undo();
    const restored = new PageModel(useEditorStore.getState().pages[name]);
    expect(restored.blocks()[0].x()).toBe(94);
  });

  it("QA-A7: dragging a block with expression coords offsets the expression", () => {
    useEditorStore.getState().closeAll();
    const name = useEditorStore
      .getState()
      .openYamlFile(
        "pages/expr.yml",
        "name: expr\nblocks:\n- type: block\n  id: a\n  x: 548.0-65\n  y: 100.0\n  width: 50.0\n  height: 50.0\n",
      );
    useEditorStore.getState().setActivePage(name);
    useEditorStore.getState().setViewport({ zoom: 1, panX: 0, panY: 0 });
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 0 });
    fireEvent.pointerUp(window);
    const out = serializeUiDocument(useEditorStore.getState().pages[name]);
    expect(out).toContain("  x: 548.0-65+60\n");
    // y untouched — horizontal drag must not rewrite it
    expect(out).toContain("  y: 100.0\n");
  });

  it("QA-A7: arrow-key nudge offsets expression coords and leaves the other axis alone", () => {
    useEditorStore.getState().closeAll();
    const name = useEditorStore
      .getState()
      .openYamlFile(
        "pages/expr.yml",
        "name: expr\nblocks:\n- type: block\n  id: a\n  x: 548.0-65\n  y: 100\n  width: 50.0\n  height: 50.0\n",
      );
    useEditorStore.getState().setActivePage(name);
    useEditorStore.getState().setViewport({ zoom: 1, panX: 0, panY: 0 });
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    const out = serializeUiDocument(useEditorStore.getState().pages[name]);
    expect(out).toContain("  x: 548.0-65-1\n");
    // y keeps its original int form untouched
    expect(out).toContain("  y: 100\n");
  });

  it("escape during drag cancels the edit", () => {
    const name = setup();
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 500, clientY: 500 });
    fireEvent.keyDown(window, { key: "Escape" });

    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(94);
    expect(useEditorStore.getState().canUndo()).toBe(false);
  });
});

describe("EditorCanvas animation record mode", () => {
  beforeEach(() => setup());

  it("dragging the selected element records a position keyframe at the playhead", () => {
    const name = setup();
    useEditorStore.getState().setTool("animation");
    useEditorStore.getState().setSelection(["0"]);
    useEditorStore.getState().setAnimTick(30);
    renderCanvas();
    // el-0 is the rounded block at x94 y209
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 200, clientY: 400 });
    fireEvent.pointerMove(window, { clientX: 260, clientY: 430 }); // +60,+30
    fireEvent.pointerUp(window);

    const page = new PageModel(useEditorStore.getState().pages[name]);
    const anim = readAnimation(page.blocks()[0])!;
    // records the new pose at the playhead (30) and seeds a start keyframe at 0
    expect(anim.tracks.position.map((k) => k.tick)).toEqual([0, 30]);
    expect(anim.tracks.position.find((k) => k.tick === 30)!.value).toEqual({ x: 154, y: 239 });
    expect(anim.tracks.position.find((k) => k.tick === 0)!.value).toEqual({ x: 94, y: 209 });
    // recording at a tick > 0 must not disturb the resting (base) pose
    expect(page.blocks()[0].x()).toBe(94);
    expect(useEditorStore.getState().canUndo()).toBe(true);
  });

  it("with the playhead off (animTick null) it moves the base, not a keyframe", () => {
    const name = setup();
    useEditorStore.getState().setTool("animation");
    useEditorStore.getState().setSelection(["0"]);
    useEditorStore.getState().setAnimTick(null);
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 200, clientY: 400 });
    fireEvent.pointerMove(window, { clientX: 260, clientY: 430 });
    fireEvent.pointerUp(window);

    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(154); // base moved like the move tool
    expect(readAnimation(page.blocks()[0])).toBeUndefined();
  });
});

describe("EditorCanvas locked elements", () => {
  beforeEach(() => setup());

  function lockBlock(name: string, index: number): void {
    const store = useEditorStore.getState();
    store.beginEdit(name);
    new PageModel(store.pages[name]).blocks()[index].setLocked(true);
    store.commitEdit();
  }

  it("locked elements stay selectable so they can be unlocked", () => {
    const name = setup();
    lockBlock(name, 0);
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().selection).toEqual(["0"]);
    expect(screen.getByTestId("selection-box-0")).toBeInTheDocument();
  });

  it("locked elements cannot be dragged", () => {
    const name = setup();
    lockBlock(name, 0);
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 100, clientY: 100 });
    fireEvent.pointerUp(window);
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(94);
    expect(page.blocks()[0].y()).toBe(209);
  });

  it("locked elements show no scale handles", () => {
    const name = setup();
    lockBlock(name, 0);
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    expect(screen.queryByTestId("scale-handle-se")).toBeNull();
  });

  it("fill and Delete leave locked elements untouched", () => {
    const name = setup();
    lockBlock(name, 0);
    renderCanvas();
    useEditorStore.getState().setTool("fill");
    useEditorStore.getState().setActiveColor("ff0000");
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    let page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].colorHex()).toBe("000000");

    useEditorStore.getState().setTool("move");
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "Delete" });
    page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks().length).toBe(28);
  });

  it("unlocking via the model makes the element draggable again", () => {
    const name = setup();
    lockBlock(name, 0);
    renderCanvas();
    // unlock (as the Properties panel switch would)
    const store = useEditorStore.getState();
    store.beginEdit(name);
    new PageModel(store.pages[name]).blocks()[0].setLocked(false);
    store.commitEdit();

    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientX: 50, clientY: 0 });
    fireEvent.pointerUp(window);
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(144);
  });
});

describe("EditorCanvas fill & picker tools", () => {
  beforeEach(() => setup());

  it("fill applies the active color to the clicked block (incl. rounded corners)", () => {
    const name = setup();
    useEditorStore.getState().setTool("fill");
    useEditorStore.getState().setActiveColor("ff8800");
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);

    const out = serializeUiDocument(useEditorStore.getState().pages[name]);
    expect(out).toContain("  color: ff8800");
    expect(out).toContain("    tl: <#ff8800>");
    expect(useEditorStore.getState().canUndo()).toBe(true);
  });

  it("picker copies the clicked block's color into the active color", () => {
    setup();
    useEditorStore.getState().setTool("picker");
    renderCanvas();
    const blue = screen.getByTestId("el-25"); // 2794ff progress bar
    fireEvent.pointerDown(blue, { button: 0 });
    fireEvent.pointerUp(window);
    expect(useEditorStore.getState().activeColor).toBe("2794ff");
  });
});

describe("EditorCanvas keyboard", () => {
  beforeEach(() => setup());

  it("nudges the selection with arrow keys (shift = 10)", () => {
    const name = setup();
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowDown", shiftKey: true });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(95);
    expect(page.blocks()[0].y()).toBe(219);
  });

  it("deletes the selection with Delete", () => {
    const name = setup();
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "Delete" });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks().length).toBe(27);
    expect(useEditorStore.getState().selection).toEqual([]);
  });

  it("ctrl+z / ctrl+y undo and redo", () => {
    const name = setup();
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    let page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(94);
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[0].x()).toBe(95);
  });

  it("ctrl+d duplicates the selected block and selects the copy (QA-D6)", () => {
    const name = setup();
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks().length).toBe(29);
    // the selection moved to the appended copy, not the original
    expect(useEditorStore.getState().selection).toEqual(["28"]);
  });

  it("QA-D3: Delete on a focused ARIA switch never deletes the canvas selection", () => {
    const name = setup();
    renderCanvas();
    fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
    fireEvent.pointerUp(window);
    const sw = document.createElement("button");
    sw.setAttribute("role", "switch");
    document.body.appendChild(sw);
    try {
      fireEvent.keyDown(sw, { key: "Delete" });
      const page = new PageModel(useEditorStore.getState().pages[name]);
      expect(page.blocks().length).toBe(28);
    } finally {
      sw.remove();
    }
  });
});
