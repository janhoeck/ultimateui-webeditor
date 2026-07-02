"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ACTION_TYPES,
  ActionType,
  BlockModel,
  UiAction,
  addAction,
  moveAction,
  readActions,
  removeAction,
  updateActionType,
  updateActionValue,
} from "@/lib/model";
import { useActivePage, useEditorStore } from "@/store/editor";

const VALUE_PLACEHOLDERS: Record<ActionType, string> = {
  command: "spawn (run as player)",
  console: "give %player% diamond 1",
  message: "<#55ff55>Hello %player%!",
  redirect: "page name",
  teleport: "world 0 64 0",
  sound: "entity.player.levelup 1,2",
  delay: "500 (ms) / 10t / 2s",
  close: "(no value needed)",
  animation: "effect id",
};

function ValueInput({
  action,
  onCommit,
}: {
  action: UiAction;
  onCommit: (value: string) => void;
}) {
  const [text, setText] = useState(action.value);
  const [prev, setPrev] = useState(action.value);
  if (prev !== action.value) {
    setPrev(action.value);
    setText(action.value);
  }
  return (
    <Input
      aria-label="Action value"
      value={text}
      placeholder={VALUE_PLACEHOLDERS[action.type]}
      // `close` takes no value — typing here would end up in the file (QA-E9)
      disabled={action.type === "close"}
      className="h-7 px-2 font-mono text-xs"
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          if (text !== action.value) onCommit(text);
          (e.target as HTMLInputElement).blur();
        }
        e.stopPropagation();
      }}
      onBlur={() => {
        if (text !== action.value) onCommit(text);
      }}
    />
  );
}

export function ActionsPanel() {
  const page = useActivePage();
  const store = useEditorStore();
  const key = store.selection.length === 1 ? store.selection[0] : undefined;
  const block = key && page ? page.blockByKey(key) : undefined;

  if (!page || !block) {
    return (
      <div className="p-3 text-xs text-zinc-500">
        Select a single element to edit its click actions.
      </div>
    );
  }

  const actions = readActions(block);

  // Every edit mutates only the touched action in place (QA-B2): unknown
  // per-action keys and alias type spellings on other actions round-trip.
  const edit = (fn: (b: BlockModel) => void) => {
    store.beginEdit();
    fn(block);
    store.commitEdit();
  };

  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-200">
          Actions <span className="text-zinc-500">({actions.length})</span>
        </span>
        <Button
          size="sm"
          variant="secondary"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => edit((b) => addAction(b, { type: "command", value: "" }))}
        >
          <Plus className="h-3 w-3" /> Add
        </Button>
      </div>
      <p className="text-[11px] leading-4 text-zinc-500">
        Actions run top to bottom on click (left or right). Use a{" "}
        <code className="text-zinc-400">delay</code> action to pause the sequence.
      </p>
      {actions.map((action, i) => (
        <div
          key={i}
          data-testid={`action-row-${i}`}
          className="flex flex-col gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/40 p-2"
        >
          <div className="flex items-center gap-1">
            <Select
              value={action.type}
              onValueChange={(v) => edit((b) => updateActionType(b, i, v as ActionType))}
            >
              <SelectTrigger size="sm" aria-label="Action type" className="h-7 flex-1 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTION_TYPES.map((t) => (
                  <SelectItem key={t} value={t} className="text-xs">
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="Move action up"
              disabled={i === 0}
              onClick={() => edit((b) => moveAction(b, i, i - 1))}
            >
              <ArrowUp className="h-3 w-3" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="Move action down"
              disabled={i === actions.length - 1}
              onClick={() => edit((b) => moveAction(b, i, i + 1))}
            >
              <ArrowDown className="h-3 w-3" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-red-400 hover:text-red-300"
              title="Delete action"
              onClick={() => edit((b) => removeAction(b, i))}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
          <ValueInput
            action={action}
            onCommit={(value) => edit((b) => updateActionValue(b, i, value))}
          />
        </div>
      ))}
      {actions.length === 0 && (
        <div className="rounded-md border border-dashed border-zinc-800 p-3 text-center text-[11px] text-zinc-600">
          No actions yet — this element does nothing when clicked.
        </div>
      )}
    </div>
  );
}
