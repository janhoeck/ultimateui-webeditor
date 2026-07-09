// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PageTabs } from "@/components/editor/PageTabs";
import { useEditorStore } from "@/store/editor";

function seed() {
  const s = useEditorStore.getState();
  s.closeAll();
  s.createBlankPage("alpha");
  s.createBlankPage("beta"); // active = beta
}

describe("PageTabs", () => {
  beforeEach(() => {
    localStorage.clear();
    seed();
  });

  it("switches the active page on tab click", () => {
    render(<PageTabs onNewPage={() => {}} />);
    fireEvent.click(screen.getByTestId("page-tab-alpha"));
    expect(useEditorStore.getState().activePage).toBe("alpha");
  });

  it("the + button invokes onNewPage", () => {
    const onNewPage = vi.fn();
    render(<PageTabs onNewPage={onNewPage} />);
    fireEvent.click(screen.getByTestId("page-tab-new"));
    expect(onNewPage).toHaveBeenCalledTimes(1);
  });

  it("× asks for confirmation, then removes on confirm", () => {
    render(<PageTabs onNewPage={() => {}} />);
    fireEvent.click(screen.getByTestId("page-tab-remove-alpha"));
    fireEvent.click(screen.getByTestId("page-remove-confirm"));
    expect(useEditorStore.getState().pages["alpha"]).toBeUndefined();
  });

  it("Cancel in the confirm dialog keeps the page", () => {
    render(<PageTabs onNewPage={() => {}} />);
    fireEvent.click(screen.getByTestId("page-tab-remove-beta"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(useEditorStore.getState().pages["beta"]).toBeDefined();
  });
});
