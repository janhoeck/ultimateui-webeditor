// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TimelinePanel } from "@/components/editor/TimelinePanel";
import { PageModel, readAnimation, setAnimationDelay } from "@/lib/model";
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

  it("QA-E1: '+' with delay > 0 lands the keyframe at the playhead", () => {
    const name = setup();
    const store = useEditorStore.getState();
    // give the animation a 10-tick delay
    store.beginEdit(name);
    const block = new PageModel(store.pages[name]).blocks()[0];
    setAnimationDelay(block, 10);
    store.commitEdit();

    render(<TimelinePanel />);
    act(() => useEditorStore.getState().setAnimTick(30)); // absolute playhead
    fireEvent.click(screen.getByTitle("Add rotation keyframe"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    const anim = readAnimation(page.blocks()[0])!;
    // keyframe key is delay-relative: absolute 30 - delay 10 = tick 20
    expect(anim.tracks.rotation.map((k) => k.tick)).toEqual([20]);
  });

  it("QA-E1: re-adding at an existing tick keeps its interpolation", () => {
    const name = setup();
    render(<TimelinePanel />);
    act(() => useEditorStore.getState().setAnimTick(45));
    fireEvent.click(screen.getByTitle("Add position keyframe"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    const anim = readAnimation(page.blocks()[0])!;
    const kf = anim.tracks.position.find((k) => k.tick === 45)!;
    expect(kf.interpolation).toBe("smooth"); // not reset to linear
  });

  it("QA-E1: delay input commits once on blur, not per keystroke", () => {
    const name = setup();
    render(<TimelinePanel />);
    const delay = screen.getByLabelText("Delay (ticks)") as HTMLInputElement;
    fireEvent.change(delay, { target: { value: "1" } });
    fireEvent.change(delay, { target: { value: "12" } });
    // nothing committed yet
    expect(useEditorStore.getState().canUndo()).toBe(false);
    fireEvent.blur(delay);
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(readAnimation(page.blocks()[0])!.delay).toBe(12);
    // exactly one history entry
    const s = useEditorStore.getState();
    expect(s.canUndo()).toBe(true);
    s.undo();
    expect(s.canUndo()).toBe(false);
  });

  it("QA-E1: switching elements clears the keyframe selection", () => {
    setup();
    render(<TimelinePanel />);
    fireEvent.click(screen.getByTestId("kf-position-45"));
    expect(screen.getByText("Delete keyframe")).toBeInTheDocument();
    act(() => useEditorStore.getState().setSelection(["1"]));
    expect(screen.queryByText("Delete keyframe")).toBeNull();
  });
});
