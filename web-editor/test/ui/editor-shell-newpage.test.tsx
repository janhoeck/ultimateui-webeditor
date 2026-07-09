// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorShell } from "@/components/editor/EditorShell";
import { useEditorStore } from "@/store/editor";

describe("EditorShell new-page entry points", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.getState().closeAll();
  });

  it("shows the empty state with a New blank page button", () => {
    render(<EditorShell />);
    expect(screen.getByText("No page loaded")).toBeInTheDocument();
    expect(screen.getByText("New blank page")).toBeInTheDocument();
  });

  it("the header New page button opens the dialog", () => {
    render(<EditorShell />);
    fireEvent.click(screen.getByRole("button", { name: "New page" }));
    expect(screen.getByTestId("new-page-name")).toBeInTheDocument();
  });

  it("the empty-state button opens the dialog too", () => {
    render(<EditorShell />);
    fireEvent.click(screen.getByText("New blank page"));
    expect(screen.getByTestId("new-page-name")).toBeInTheDocument();
  });
});
