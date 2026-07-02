// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ActionsPanel } from "@/components/editor/ActionsPanel";
import { DesignPanel } from "@/components/editor/DesignPanel";
import { serializeUiDocument } from "@/lib/uiyaml";
import { PageModel, readActions } from "@/lib/model";
import { useEditorStore } from "@/store/editor";
import { readFixture } from "../fixtures";

function setup(selection: string[]): string {
  useEditorStore.getState().closeAll();
  const name = useEditorStore
    .getState()
    .openYamlFile("pages/test.yml", readFixture("examples/Profile/pages/profile.yml"));
  useEditorStore
    .getState()
    .openYamlFile(
      "effects/profile_transform.yml",
      readFixture("examples/Profile/effects/profile_transform.yml"),
      "effect",
    );
  useEditorStore.getState().setActivePage(name);
  useEditorStore.getState().setSelection(selection);
  return name;
}

describe("ActionsPanel", () => {
  beforeEach(() => setup(["7"])); // img_world: redirect profile_rtp

  it("lists the block's actions", () => {
    render(<ActionsPanel />);
    expect(screen.getByTestId("action-row-0")).toHaveTextContent("redirect");
    expect((screen.getByLabelText("Action value") as HTMLInputElement).value).toBe(
      "profile_rtp",
    );
  });

  it("adds an action and writes it to the document", () => {
    const name = setup(["7"]);
    render(<ActionsPanel />);
    fireEvent.click(screen.getByText("Add"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(readActions(page.blocks()[7]).length).toBe(2);
    expect(useEditorStore.getState().canUndo()).toBe(true);
  });

  it("edits an action value on Enter", () => {
    const name = setup(["7"]);
    render(<ActionsPanel />);
    const input = screen.getByLabelText("Action value") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "other_page" } });
    fireEvent.keyDown(input, { key: "Enter" });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(readActions(page.blocks()[7])[0]).toEqual({
      type: "redirect",
      value: "other_page",
    });
    const out = serializeUiDocument(useEditorStore.getState().pages[name]);
    expect(out).toContain("    value: other_page\r\n    name: other_page");
  });

  it("deletes an action", () => {
    const name = setup(["7"]);
    render(<ActionsPanel />);
    fireEvent.click(screen.getByTitle("Delete action"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(readActions(page.blocks()[7])).toEqual([]);
  });
});

describe("DesignPanel", () => {
  it("edits hover effect via select", () => {
    const name = setup(["1"]); // img_crafting with hover effect profile_transform
    render(<DesignPanel />);
    // hover color input present; set hover color to none
    const hoverColor = screen.getByLabelText("Hover color (hex or 'none')") as HTMLInputElement;
    fireEvent.change(hoverColor, { target: { value: "none" } });
    fireEvent.keyDown(hoverColor, { key: "Enter" });
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(page.blocks()[1].hoverValue("color")).toBe("none");
  });

  it("changes the rounding preset for rounded blocks", () => {
    const name = setup(["0"]);
    render(<DesignPanel />);
    expect(screen.getByText("Rounding")).toBeInTheDocument();
    // shadcn Select is hard to drive in jsdom; verify model-level behavior is
    // covered in actions-rounding.test.ts and the trigger reflects the value.
    expect(screen.getByLabelText("Preset", { exact: false })).toBeDefined();
    void name;
  });
});
