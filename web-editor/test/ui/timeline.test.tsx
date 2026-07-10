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

  it("selecting a keyframe offers delete but no easing control", () => {
    const name = setup();
    render(<TimelinePanel />);
    fireEvent.click(screen.getByTestId("kf-position-45"));
    expect(screen.getByText("Delete keyframe")).toBeInTheDocument();
    // easing is a segment property now — never shown for a bare keyframe
    expect(screen.queryByLabelText("Interpolation")).toBeNull();
    fireEvent.click(screen.getByText("Delete keyframe"));
    const page = new PageModel(useEditorStore.getState().pages[name]);
    expect(readAnimation(page.blocks()[0])!.tracks.position.length).toBe(1);
  });

  it("interpolation is edited on the segment between two keyframes", () => {
    setup();
    render(<TimelinePanel />);
    // segments are keyed by their END keyframe; the first keyframe has none
    expect(screen.queryByTestId("seg-position-0")).toBeNull();
    fireEvent.click(screen.getByTestId("seg-position-45"));
    // the segment's easing is the one stored on its end keyframe (45 -> smooth)
    expect(screen.getByLabelText("Interpolation")).toHaveTextContent("smooth");
  });

  it("shows a REC indicator only while the playhead is active", () => {
    setup();
    render(<TimelinePanel />);
    expect(screen.queryByTestId("rec-indicator")).toBeNull();
    act(() => useEditorStore.getState().setAnimTick(0));
    expect(screen.getByTestId("rec-indicator")).toBeInTheDocument();
  });

  it("the rotation track control records a rotation keyframe (seeds start from base)", () => {
    const name = setup();
    render(<TimelinePanel />);
    act(() => useEditorStore.getState().setAnimTick(20));
    const rot = screen.getByTestId("ctl-rotation") as HTMLInputElement;
    fireEvent.change(rot, { target: { value: "90" } });
    fireEvent.keyDown(rot, { key: "Enter" });
    const anim = readAnimation(new PageModel(useEditorStore.getState().pages[name]).blocks()[0])!;
    expect(anim.tracks.rotation.find((k) => k.tick === 20)!.value).toBe(90);
    // seeded start keyframe from the block's base rotation (-45)
    expect(anim.tracks.rotation.find((k) => k.tick === 0)!.value).toBe(-45);
  });

  it("the scale track controls record a scale keyframe", () => {
    const name = setup();
    render(<TimelinePanel />);
    act(() => useEditorStore.getState().setAnimTick(20));
    const w = screen.getByTestId("ctl-scale-width") as HTMLInputElement;
    fireEvent.change(w, { target: { value: "1000" } });
    fireEvent.keyDown(w, { key: "Enter" });
    const anim = readAnimation(new PageModel(useEditorStore.getState().pages[name]).blocks()[0])!;
    const kf = anim.tracks.scale.find((k) => k.tick === 20)!.value as { width: number };
    expect(kf.width).toBe(1000);
  });

  it("the opacity slider records an opacity keyframe", () => {
    const name = setup();
    render(<TimelinePanel />);
    act(() => useEditorStore.getState().setAnimTick(20));
    const op = screen.getByTestId("ctl-opacity") as HTMLInputElement;
    fireEvent.change(op, { target: { value: "50" } });
    const anim = readAnimation(new PageModel(useEditorStore.getState().pages[name]).blocks()[0])!;
    // 50 on the 0-100 UI scale == 128 on the 0-255 file scale
    expect(anim.tracks.opacity.find((k) => k.tick === 20)!.value).toBe(128);
  });

  it("track controls edit the base pose when the playhead is off", () => {
    const name = setup();
    render(<TimelinePanel />);
    // no animTick set -> not recording
    const rot = screen.getByTestId("ctl-rotation") as HTMLInputElement;
    fireEvent.change(rot, { target: { value: "12" } });
    fireEvent.keyDown(rot, { key: "Enter" });
    const block = new PageModel(useEditorStore.getState().pages[name]).blocks()[0];
    expect(block.rotation()).toBe(12);
    expect(readAnimation(block)!.tracks.rotation).toEqual([]); // no rotation keyframe created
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
