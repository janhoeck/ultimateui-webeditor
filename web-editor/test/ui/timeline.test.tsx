// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TimelinePanel } from "@/components/editor/TimelinePanel";
import { PageModel, readAnimation } from "@/lib/model";
import { useEditorStore } from "@/store/editor";
import { readFixture } from "../fixtures";

function setup(): string {
  useEditorStore.getState().closeAll();
  const name = useEditorStore
    .getState()
    .openYamlFile("pages/test.yml", readFixture("examples/transition.yml"));
  useEditorStore.getState().setActivePage(name);
  useEditorStore.getState().setSelection(["0"]);
  return name;
}

describe("TimelinePanel", () => {
  beforeEach(() => setup());

  it("shows the selected block's keyframes", () => {
    render(<TimelinePanel />);
    expect(screen.getByTestId("kf-position-0")).toBeInTheDocument();
    expect(screen.getByTestId("kf-position-45")).toBeInTheDocument();
  });

  it("adds a keyframe at the playhead capturing current values", () => {
    const name = setup();
    render(<TimelinePanel />);
    act(() => useEditorStore.getState().setAnimTick(10));
    fireEvent.click(screen.getByTitle("Add rotation keyframe"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    const anim = readAnimation(page.blocks()[0])!;
    expect(anim.tracks.rotation).toEqual([{ tick: 10, value: -45 }]);
    expect(useEditorStore.getState().canUndo()).toBe(true);
  });

  it("selecting a keyframe shows the interpolation and deletes it", () => {
    const name = setup();
    render(<TimelinePanel />);
    fireEvent.click(screen.getByTestId("kf-position-45"));
    expect(screen.getByLabelText("Interpolation")).toHaveTextContent("smooth");
    fireEvent.click(screen.getByText("Delete keyframe"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(readAnimation(page.blocks()[0])!.tracks.position.length).toBe(1);
  });

  it("scrubbing the playhead moves the canvas preview state", () => {
    render(<TimelinePanel />);
    const playhead = screen.getByLabelText("Playhead") as HTMLInputElement;
    fireEvent.change(playhead, { target: { value: "45" } });
    expect(useEditorStore.getState().animTick).toBe(45);
  });
});
