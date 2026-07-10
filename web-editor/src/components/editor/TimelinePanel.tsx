"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Circle, Diamond, Pause, Play, Plus, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  ANIMATION_TRACKS,
  INTERPOLATIONS,
  Interpolation,
  Keyframe,
  KeyframeValue,
  PositionKeyValue,
  ScaleKeyValue,
  TrackName,
  animationEndTick,
  fileOpacityToUi,
  readAnimation,
  recordKeyframeEdit,
  removeAnimationKeyframe,
  sampleTrackValue,
  setAnimationDelay,
  setAnimationKeyframe,
  setBaseTrackValue,
  uiOpacityToFile,
} from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

const TICKS_PER_SECOND = 20;

/**
 * Timeline selection: either a keyframe (for delete) or a segment between two
 * keyframes. Easing is a property of the segment (the transition INTO the end
 * keyframe), so it is only editable on segments — never on the first keyframe.
 */
type Selected =
  | { type: "kf"; track: TrackName; tick: number }
  | { type: "seg"; track: TrackName; toTick: number };

/** Compact integer field (commits on Enter/blur) for a track's value control. */
function NumBox({
  value,
  onCommit,
  title,
  testId,
}: {
  value: number;
  onCommit: (n: number) => void;
  title: string;
  testId: string;
}) {
  const rounded = Math.round(value);
  const [text, setText] = useState(String(rounded));
  const [prev, setPrev] = useState(rounded);
  if (prev !== rounded) {
    // reflect a new underlying value (e.g. the playhead moved) into the field
    setPrev(rounded);
    setText(String(rounded));
  }
  const commit = () => {
    const n = Number(text.trim());
    if (text.trim() !== "" && Number.isFinite(n) && n !== rounded) onCommit(n);
    else setText(String(rounded));
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      data-testid={testId}
      aria-label={title}
      title={title}
      value={text}
      className="h-6 w-12 rounded border border-zinc-800 bg-[#101114] px-1 text-center text-[11px] text-zinc-200 focus:border-sky-500 focus:outline-none"
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit();
          (e.target as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          setText(String(rounded));
        }
        e.stopPropagation();
      }}
      onBlur={commit}
    />
  );
}

export function TimelinePanel() {
  const page = useActivePage();
  const store = useEditorStore();
  const key = store.selection.length === 1 ? store.selection[0] : undefined;
  const block = key && page ? page.blockByKey(key) : undefined;
  const [selected, setSelected] = useState<Selected | null>(null);
  const [loop, setLoop] = useState(true);
  const rafRef = useRef<number | null>(null);
  // One undo transaction per opacity-slider drag (opened on first change).
  const opacityTx = useRef(false);

  // A selection belongs to ONE element — switching the selected element must
  // not leave the inspector pointed at the previous block (QA-E1).
  const prevKeyRef = useRef(key);
  if (prevKeyRef.current !== key) {
    prevKeyRef.current = key;
    if (selected) setSelected(null);
  }

  const anim = useMemo(
    () => (block ? readAnimation(block) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [block?.node, store.version],
  );

  const tick = store.animTick ?? 0;
  const recording = store.animTick != null;
  const endTick = anim ? Math.max(animationEndTick(anim), 20) : 60;
  // No 400 cap here: endTick includes the delay, and the scrubber must be
  // able to reach every rendered keyframe (QA-E1).
  const viewTicks = Math.max(60, Math.ceil((endTick + 15) / 20) * 20);

  // Playback loop
  useEffect(() => {
    if (!store.animPlaying) {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      return;
    }
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const state = useEditorStore.getState();
      let next = (state.animTick ?? 0) + dt * TICKS_PER_SECOND;
      if (next > endTick) {
        if (loop) {
          next = 0;
        } else {
          state.setAnimPlaying(false);
          next = endTick;
        }
      }
      state.setAnimTick(next);
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [store.animPlaying, endTick, loop]);

  // Stop preview entirely when the panel unmounts.
  useEffect(
    () => () => {
      useEditorStore.getState().setAnimPlaying(false);
      useEditorStore.getState().setAnimTick(null);
    },
    [],
  );

  if (!page || !block || !key) {
    return (
      <div className="border-t border-zinc-800 bg-[#0d0e11] p-3 text-xs text-zinc-500">
        Select a single element to edit its keyframe animation.
      </div>
    );
  }

  const delay = anim?.delay ?? 0;

  // Per-track value controls read the effective value at the playhead (sampled
  // when the track has keyframes, else the base pose) and, on edit, record a
  // keyframe there (recording) or write the base pose (playhead off).
  const effPos = sampleTrackValue("position", block, tick) as PositionKeyValue;
  const effScale = sampleTrackValue("scale", block, tick) as ScaleKeyValue;
  const effRot = sampleTrackValue("rotation", block, tick) as number;
  const effOpacity = sampleTrackValue("opacity", block, tick) as number;

  const applyTrackEdit = (track: TrackName, value: KeyframeValue) => {
    store.beginEdit();
    if (recording) recordKeyframeEdit(block, track, tick, value);
    else setBaseTrackValue(track, block, value);
    store.commitEdit();
  };

  const selectedKeyframe: Keyframe | undefined =
    selected?.type === "kf"
      ? anim?.tracks[selected.track].find((k) => k.tick === selected.tick)
      : undefined;

  // Segment inspector data: the end keyframe carries the easing, and the
  // previous keyframe gives the segment's start tick.
  const segTrack = selected?.type === "seg" ? anim?.tracks[selected.track] ?? [] : [];
  const segEndKeyframe =
    selected?.type === "seg" ? segTrack.find((k) => k.tick === selected.toTick) : undefined;
  const segEndIndex =
    selected?.type === "seg" ? segTrack.findIndex((k) => k.tick === selected.toTick) : -1;
  const segFromTick = segEndIndex > 0 ? segTrack[segEndIndex - 1].tick : undefined;

  /**
   * Add/refresh a keyframe at an ABSOLUTE timeline tick (defaults to the
   * playhead) capturing the element's currently-displayed value. Keyframe map
   * keys are delay-relative, so the delay is subtracted; adding on top of an
   * existing keyframe keeps its interpolation and (for position) its addx/addy
   * extras (QA-E1).
   */
  const addKeyframe = (track: TrackName, atTick: number = tick) => {
    const kfTick = Math.max(0, Math.round(atTick) - delay);
    const existing = anim?.tracks[track].find((k) => k.tick === kfTick);
    let value = sampleTrackValue(track, block, atTick);
    if (track === "position" && existing && typeof existing.value === "object") {
      const prev = existing.value as { addx?: number; addy?: number };
      if (prev.addx !== undefined || prev.addy !== undefined) {
        value = { ...(value as object), addx: prev.addx, addy: prev.addy } as KeyframeValue;
      }
    }
    store.beginEdit();
    setAnimationKeyframe(block, track, kfTick, value, existing?.interpolation ?? "linear");
    store.commitEdit();
    setSelected({ type: "kf", track, tick: kfTick });
  };

  // Easing edits target the segment's END keyframe (the transition into it).
  const setSegmentInterpolation = (mode: Interpolation) => {
    if (!selected || selected.type !== "seg" || !segEndKeyframe) return;
    store.beginEdit();
    setAnimationKeyframe(block, selected.track, selected.toTick, segEndKeyframe.value, mode);
    store.commitEdit();
  };

  const deleteKeyframe = () => {
    if (!selected || selected.type !== "kf") return;
    store.beginEdit();
    removeAnimationKeyframe(block, selected.track, selected.tick);
    store.commitEdit();
    setSelected(null);
  };

  return (
    <div data-testid="timeline-panel" className="border-t border-zinc-800 bg-[#0d0e11]">
      {/* transport bar */}
      <div className="flex items-center gap-2 border-b border-zinc-900 px-3 py-1.5">
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          title={store.animPlaying ? "Pause" : "Play"}
          onClick={() => {
            if (!store.animPlaying && store.animTick === null) store.setAnimTick(0);
            store.setAnimPlaying(!store.animPlaying);
          }}
        >
          {store.animPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7"
          title="Stop preview"
          onClick={() => {
            store.setAnimPlaying(false);
            store.setAnimTick(null);
          }}
        >
          <Square className="h-3.5 w-3.5" />
        </Button>
        <span className="w-24 font-mono text-[11px] text-zinc-400">
          {tick.toFixed(1)}t / {(tick / TICKS_PER_SECOND).toFixed(2)}s
        </span>
        {/* Record indicator: while the playhead is on a tick, editing the
            element (drag on canvas, or Properties fields) writes a keyframe
            here instead of the resting pose. */}
        {recording && (
          <span
            data-testid="rec-indicator"
            title="Recording — element edits write a keyframe at the playhead. Press Stop to edit the resting pose."
            className="flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-red-400"
          >
            <Circle className="h-2 w-2 fill-red-500 text-red-500" /> REC
          </span>
        )}
        <input
          type="range"
          aria-label="Playhead"
          min={0}
          max={viewTicks}
          step={0.5}
          value={tick}
          className="h-1 flex-1 accent-sky-400"
          onChange={(e) => store.setAnimTick(parseFloat(e.target.value))}
        />
        <div className="flex items-center gap-1.5">
          <Switch id="tl-loop" checked={loop} onCheckedChange={setLoop} />
          <Label htmlFor="tl-loop" className="text-[11px] text-zinc-400">
            Loop
          </Label>
        </div>
        <div className="flex items-center gap-1.5">
          <Label htmlFor="tl-delay" className="text-[11px] text-zinc-400">
            Delay (ticks)
          </Label>
          <Input
            id="tl-delay"
            type="number"
            min={0}
            className="h-6 w-16 px-1 text-xs"
            // commit on blur/Enter, not per keystroke — a keystroke-commit
            // floods undo with partial values and blocks clearing (QA-E1)
            key={`tl-delay-${anim?.delay ?? 0}`}
            defaultValue={anim?.delay ?? 0}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              e.stopPropagation();
            }}
            onBlur={(e) => {
              if (!anim) return;
              const v = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
              if (!Number.isFinite(v) || v === anim.delay) return;
              store.beginEdit();
              setAnimationDelay(block, v);
              store.commitEdit();
            }}
          />
        </div>
      </div>

      {/* tracks */}
      <div className="flex flex-col">
        {ANIMATION_TRACKS.map((track) => {
          const keyframes = anim?.tracks[track] ?? [];
          return (
            <div key={track} className="flex h-8 items-center border-b border-zinc-900/60">
              <div className="flex w-28 shrink-0 items-center justify-between px-3">
                <span className="text-[11px] capitalize text-zinc-400">{track}</span>
                <button
                  title={`Add ${track} keyframe`}
                  className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                  onClick={() => addKeyframe(track)}
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <div
                className="relative h-full flex-1 cursor-crosshair"
                data-testid={`track-${track}`}
                onDoubleClick={(e) => {
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  const t = Math.round(((e.clientX - rect.left) / rect.width) * viewTicks);
                  store.setAnimTick(t);
                  // pass the tick explicitly — `tick` in this render is stale (QA-E1)
                  addKeyframe(track, t);
                }}
              >
                {/* playhead */}
                <div
                  className="pointer-events-none absolute top-0 h-full w-px bg-sky-400/70"
                  style={{ left: `${(tick / viewTicks) * 100}%` }}
                />
                {/* segments carry the easing (transition into the end keyframe) */}
                {keyframes.map((kf, i) => {
                  if (i === 0) return null;
                  const prev = keyframes[i - 1];
                  const left = ((prev.tick + delay) / viewTicks) * 100;
                  const width = ((kf.tick - prev.tick) / viewTicks) * 100;
                  const isSel =
                    selected?.type === "seg" &&
                    selected.track === track &&
                    selected.toTick === kf.tick;
                  return (
                    <button
                      key={`seg-${kf.tick}`}
                      data-testid={`seg-${track}-${kf.tick}`}
                      title={`Segment ${prev.tick}t → ${kf.tick}t — easing: ${
                        kf.interpolation ?? "linear"
                      }`}
                      className={`absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full ${
                        isSel ? "bg-sky-400" : "bg-zinc-700 hover:bg-zinc-500"
                      }`}
                      style={{ left: `${left}%`, width: `${width}%` }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected({ type: "seg", track, toTick: kf.tick });
                      }}
                    />
                  );
                })}
                {keyframes.map((kf) => {
                  const isSel =
                    selected?.type === "kf" && selected.track === track && selected.tick === kf.tick;
                  return (
                    <button
                      key={kf.tick}
                      data-testid={`kf-${track}-${kf.tick}`}
                      title={`${track} @ ${kf.tick}t`}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${((kf.tick + delay) / viewTicks) * 100}%` }}
                      onClick={() => {
                        setSelected({ type: "kf", track, tick: kf.tick });
                        store.setAnimTick(kf.tick + delay);
                      }}
                    >
                      <Diamond
                        className={`h-3 w-3 ${
                          isSel ? "fill-sky-400 text-sky-300" : "fill-zinc-500 text-zinc-400"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              {/* per-track value controls — set or animate the track directly */}
              <div className="flex w-44 shrink-0 items-center justify-end gap-1 px-2">
                {track === "position" && (
                  <>
                    <NumBox
                      testId="ctl-position-x"
                      title="X"
                      value={effPos.x}
                      onCommit={(n) => applyTrackEdit("position", { x: n, y: effPos.y })}
                    />
                    <NumBox
                      testId="ctl-position-y"
                      title="Y"
                      value={effPos.y}
                      onCommit={(n) => applyTrackEdit("position", { x: effPos.x, y: n })}
                    />
                  </>
                )}
                {track === "scale" && (
                  <>
                    <NumBox
                      testId="ctl-scale-width"
                      title="Width"
                      value={effScale.width}
                      onCommit={(n) => applyTrackEdit("scale", { ...effScale, width: n })}
                    />
                    <span className="text-[10px] text-zinc-600">×</span>
                    <NumBox
                      testId="ctl-scale-height"
                      title="Height"
                      value={effScale.height}
                      onCommit={(n) => applyTrackEdit("scale", { ...effScale, height: n })}
                    />
                  </>
                )}
                {track === "rotation" && (
                  <>
                    <NumBox
                      testId="ctl-rotation"
                      title="Rotation (degrees)"
                      value={effRot}
                      onCommit={(n) => applyTrackEdit("rotation", n)}
                    />
                    <span className="text-[10px] text-zinc-500">°</span>
                  </>
                )}
                {track === "opacity" && (
                  <>
                    <input
                      type="range"
                      data-testid="ctl-opacity"
                      aria-label="Opacity"
                      min={0}
                      max={100}
                      value={Math.round(fileOpacityToUi(effOpacity))}
                      className="h-1 w-20 cursor-pointer accent-sky-400"
                      onChange={(e) => {
                        if (!opacityTx.current) {
                          store.beginEdit();
                          opacityTx.current = true;
                        }
                        const val = uiOpacityToFile(Number(e.target.value));
                        if (recording) recordKeyframeEdit(block, "opacity", tick, val);
                        else setBaseTrackValue("opacity", block, val);
                        store.touch();
                      }}
                      onBlur={() => {
                        if (opacityTx.current) {
                          opacityTx.current = false;
                          store.commitEdit();
                        }
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    />
                    <span className="w-8 text-right text-[10px] tabular-nums text-zinc-400">
                      {Math.round(fileOpacityToUi(effOpacity))}%
                    </span>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* inspector */}
      {selected?.type === "kf" && selectedKeyframe && (
        <div className="flex items-center gap-3 px-3 py-1.5">
          <span className="text-[11px] text-zinc-400">
            {selected.track} @ {selected.tick}t
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-2 text-xs text-red-400 hover:text-red-300"
            onClick={deleteKeyframe}
          >
            <Trash2 className="h-3 w-3" /> Delete keyframe
          </Button>
        </div>
      )}
      {selected?.type === "seg" && segEndKeyframe && (
        <div className="flex items-center gap-3 px-3 py-1.5">
          <span className="text-[11px] text-zinc-400">
            {selected.track} segment {segFromTick ?? 0}t → {selected.toTick}t
          </span>
          <Label className="text-[11px] text-zinc-500">Easing</Label>
          <Select
            value={segEndKeyframe.interpolation ?? "linear"}
            onValueChange={(v) => setSegmentInterpolation(v as Interpolation)}
          >
            <SelectTrigger size="sm" aria-label="Interpolation" className="h-6 w-32 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INTERPOLATIONS.map((mode) => (
                <SelectItem key={mode} value={mode} className="text-xs">
                  {mode}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
