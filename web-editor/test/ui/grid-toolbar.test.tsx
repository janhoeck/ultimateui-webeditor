// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Toolbar } from "@/components/editor/Toolbar";
import { useEditorStore } from "@/store/editor";

const KEY = "uui-web-editor-grid-v1";

describe("Toolbar grid controls", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.setState({ gridEnabled: false, gridSize: 20 });
  });

  it("toggle button flips gridEnabled and reflects it via aria-pressed", () => {
    render(<Toolbar />);
    expect(screen.getByTestId("grid-toggle")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByTestId("grid-toggle"));
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(screen.getByTestId("grid-toggle")).toHaveAttribute("aria-pressed", "true");
  });

  it("hotkey G toggles the grid", () => {
    render(<Toolbar />);
    fireEvent.keyDown(window, { key: "g" });
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    fireEvent.keyDown(window, { key: "g" });
    expect(useEditorStore.getState().gridEnabled).toBe(false);
  });

  it("hotkey G is ignored with modifiers (Ctrl+G must not toggle)", () => {
    render(<Toolbar />);
    fireEvent.keyDown(window, { key: "g", ctrlKey: true });
    expect(useEditorStore.getState().gridEnabled).toBe(false);
  });

  it("size dropdown sets gridSize", () => {
    render(<Toolbar />);
    fireEvent.change(screen.getByTestId("grid-size"), { target: { value: "40" } });
    expect(useEditorStore.getState().gridSize).toBe(40);
  });

  it("restores persisted prefs on mount", () => {
    localStorage.setItem(KEY, JSON.stringify({ enabled: true, size: 10 }));
    render(<Toolbar />);
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(useEditorStore.getState().gridSize).toBe(10);
  });

  it("size dropdown offers exactly the documented steps", () => {
    render(<Toolbar />);
    const select = screen.getByTestId("grid-size") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "5",
      "10",
      "20",
      "40",
      "60",
    ]);
  });

  it("hotkey G is ignored while typing in an editable target", () => {
    render(
      <>
        <input data-testid="txt" />
        <Toolbar />
      </>,
    );
    fireEvent.keyDown(screen.getByTestId("txt"), { key: "g" });
    expect(useEditorStore.getState().gridEnabled).toBe(false);
  });
});
