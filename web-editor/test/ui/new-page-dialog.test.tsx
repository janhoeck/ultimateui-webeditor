// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NewPageDialog, normalizePageName } from "@/components/editor/NewPageDialog";
import { useEditorStore } from "@/store/editor";

describe("normalizePageName", () => {
  it("trims, replaces spaces, and strips unsafe chars", () => {
    expect(normalizePageName("  My Menu!  ")).toBe("My_Menu");
    expect(normalizePageName("a/b\\c")).toBe("abc");
    expect(normalizePageName("keep-_1")).toBe("keep-_1");
  });
});

describe("NewPageDialog", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.getState().closeAll();
  });

  it("disables Create until a valid name is entered", () => {
    render(<NewPageDialog open onOpenChange={() => {}} />);
    expect(screen.getByTestId("new-page-create")).toBeDisabled();
    fireEvent.change(screen.getByTestId("new-page-name"), { target: { value: "menu" } });
    expect(screen.getByTestId("new-page-create")).not.toBeDisabled();
  });

  it("creates the page, activates it, and closes on Create", () => {
    const onOpenChange = vi.fn();
    render(<NewPageDialog open onOpenChange={onOpenChange} />);
    fireEvent.change(screen.getByTestId("new-page-name"), { target: { value: "menu" } });
    fireEvent.click(screen.getByTestId("new-page-create"));
    expect(useEditorStore.getState().pages["menu"]).toBeDefined();
    expect(useEditorStore.getState().activePage).toBe("menu");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows an error and blocks Create for a duplicate (case-insensitive)", () => {
    useEditorStore.getState().createBlankPage("Profile");
    render(<NewPageDialog open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByTestId("new-page-name"), { target: { value: "profile" } });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByTestId("new-page-create")).toBeDisabled();
  });

  it("Cancel clears the typed name", () => {
    render(<NewPageDialog open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByTestId("new-page-name"), { target: { value: "draft" } });
    expect(screen.getByTestId("new-page-name")).toHaveValue("draft");
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByTestId("new-page-name")).toHaveValue("");
    expect(screen.getByTestId("new-page-create")).toBeDisabled();
  });
});
