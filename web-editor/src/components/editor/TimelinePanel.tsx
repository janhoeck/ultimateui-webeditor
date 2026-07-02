"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Diamond, Pause, Play, Plus, Square, Trash2 } from "lucide-react";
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
  BlockAnimation,
  INTERPOLATIONS,
  Interpolation,
  Keyframe,
  KeyframeValue,
  TrackName,
  animationEndTick,
  readAnimation,
  removeAnimationKeyframe,
  sampleAnimation,
  setAnimationDelay,
  setAnimationKeyframe,
} from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

const TICKS_PER_SECOND = 20;

function currentTrackValue(
  track: TrackName,
  block: NonNullable<ReturnType<NonNullable<ReturnType<typeof useActivePage>>["blockByKey"]>>,
  anim: BlockAnimation | undefined,
  tick: number,
): KeyframeValue {
  const sample = anim ? sampleAnimation(anim, tick) : undefined;
  switch (track) {
    case "position":
      return { x: sample?.x ?? block.x(), y: sample?.y ?? block.y() };
    case "scale":
      return {
        offsetX: sample?.offsetX ?? 0,
        offsetY: sample?.offsetY ?? 0,
        width: sample?.width ?? Math.abs(block.width()),
        height: sample?.height ?? Math.abs(block.height()),
      };
    case "rotation":
      return sample?.rotation ?? block.rotation();
    case "opacity":
      return sample?.opacity ?? Math.max(5, block.opacity());
  }
}

export function TimelinePanel() {
  const page = useActivePage();
  const store = useEditorStore();
  const key = store.selection.length === 1 ? store.selection[0] : undefined;
  const block = key && page ? page.blockByKey(key) : undefined;
  const [selectedKf, setSelectedKf] = useState<{ track: TrackName; tick: number } | null>(null);
  const [loop, setLoop] = useState(true);
  const rafRef = useRef<number | null>(null);

  // A selected keyframe belongs to ONE element — switching the selection must
  // not leave "Delete keyframe" pointed at the previous block (QA-E1).
  const prevKeyRef = useRef(key);
  if (prevKeyRef.current !== key) {
    prevKeyRef.current = key;
    if (selectedKf) setSelectedKf(null);
  }

  const anim = useMemo(
    () => (block ? readAnimation(block) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [block?.node, store.version],
  );

  const tick = store.animTick ?? 0;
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

  const selectedKeyframe: Keyframe | undefined = selectedKf
    ? anim?.tracks[selectedKf.track].find((k) => k.tick === selectedKf.tick)
    : undefined;

  /**
   * Add/refresh a keyframe at an ABSOLUTE timeline tick (defaults to the
   * playhead). Keyframe map keys are delay-relative, so the delay is
   * subtracted; adding on top of an existing keyframe keeps its interpolation
   * and (for position) its addx/addy extras (QA-E1).
   */
  const addKeyframe = (track: TrackName, atTick: number = tick) => {
    const delay = anim?.delay ?? 0;
    const kfTick = Math.max(0, Math.round(atTick) - delay);
    const existing = anim?.tracks[track].find((k) => k.tick === kfTick);
    let value = currentTrackValue(track, block, anim, atTick);
    if (track === "position" && existing && typeof existing.value === "object") {
      const prev = existing.value as { addx?: number; addy?: number };
      if (prev.addx !== undefined || prev.addy !== undefined) {
        value = { ...(value as object), addx: prev.addx, addy: prev.addy } as KeyframeValue;
      }
    }
    store.beginEdit();
    setAnimationKeyframe(block, track, kfTick, value, existing?.interpolation ?? "linear");
    store.commitEdit();
    setSelectedKf({ track, tick: kfTick });
  };

  const setInterpolation = (mode: Interpolation) => {
    if (!selectedKf || !selectedKeyframe) return;
    store.beginEdit();
    setAnimationKeyframe(block, selectedKf.track, selectedKf.tick, selectedKeyframe.value, mode);
    store.commitEdit();
  };

  const deleteKeyframe = () => {
    if (!selectedKf) return;
    store.beginEdit();
    removeAnimationKeyframe(block, selectedKf.track, selectedKf.tick);
    store.commitEdit();
    setSelectedKf(null);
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
                {keyframes.map((kf) => {
                  const selected = selectedKf?.track === track && selectedKf.tick === kf.tick;
                  return (
                    <button
                      key={kf.tick}
                      data-testid={`kf-${track}-${kf.tick}`}
                      title={`${track} @ ${kf.tick}t (${kf.interpolation ?? "linear"})`}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${((kf.tick + (anim?.delay ?? 0)) / viewTicks) * 100}%` }}
                      onClick={() => {
                        setSelectedKf({ track, tick: kf.tick });
                        store.setAnimTick(kf.tick + (anim?.delay ?? 0));
                      }}
                    >
                      <Diamond
                        className={`h-3 w-3 ${
                          selected ? "fill-sky-400 text-sky-300" : "fill-zinc-500 text-zinc-400"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* keyframe inspector */}
      {selectedKeyframe && selectedKf && (
        <div className="flex items-center gap-3 px-3 py-1.5">
          <span className="text-[11px] text-zinc-400">
            {selectedKf.track} @ {selectedKf.tick}t
          </span>
          <Select
            value={selectedKeyframe.interpolation ?? "linear"}
            onValueChange={(v) => setInterpolation(v as Interpolation)}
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
    </div>
  );
}
