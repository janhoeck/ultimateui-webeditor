import {
  UMap,
  UMapEntry,
  USeq,
  findEntry,
  getChild,
  isMap,
  isScalar,
  isSeq,
  uscalar,
} from "../uiyaml";
import { BlockModel } from "./block";

/** The 9 canonical action types (executeRuntimeTargetActions, EA:2965-3040). */
export const ACTION_TYPES = [
  "command",
  "console",
  "message",
  "redirect",
  "teleport",
  "sound",
  "delay",
  "close",
  "animation",
] as const;

export type ActionType = (typeof ACTION_TYPES)[number];

export interface UiAction {
  type: ActionType;
  value: string;
}

/**
 * normalizeActionType (ActionListManager:439-448): playsound→sound,
 * tp→teleport, server/console_command/server_command→console,
 * anything unknown → command.
 */
export function normalizeActionType(raw: string): ActionType {
  const t = raw.trim().toLowerCase();
  if (t === "playsound") return "sound";
  if (t === "tp") return "teleport";
  if (t === "server" || t === "console_command" || t === "server_command") return "console";
  return (ACTION_TYPES as readonly string[]).includes(t) ? (t as ActionType) : "command";
}

/** Read a block's actions (value fallback chain value→name→data). */
export function readActions(block: BlockModel): UiAction[] {
  const node = getChild(block.node, "actions");
  if (!isSeq(node)) return [];
  const actions: UiAction[] = [];
  for (const item of node.items) {
    if (!isMap(item)) continue;
    const get = (key: string): string | undefined => {
      const entry = findEntry(item, key);
      return entry && entry.value.t === "scalar" && entry.value.value != null
        ? String(entry.value.value)
        : undefined;
    };
    actions.push({
      type: normalizeActionType(get("type") ?? ""),
      value: get("value") ?? get("name") ?? get("data") ?? "",
    });
  }
  return actions;
}

// ---------------------------------------------------------------------------
// In-place mutation (QA-B2): a single edit must touch only the edited action —
// unknown per-action keys (`data:`, custom fields) and alias type spellings
// on untouched actions round-trip byte-identically.

function actionsSeq(block: BlockModel): USeq | undefined {
  const node = getChild(block.node, "actions");
  return isSeq(node) ? node : undefined;
}

/** Raw seq index of the i-th MAP item (readActions skips non-map items). */
function rawActionIndex(seq: USeq, index: number): number {
  let count = -1;
  for (let i = 0; i < seq.items.length; i++) {
    if (isMap(seq.items[i])) {
      count++;
      if (count === index) return i;
    }
  }
  return -1;
}

function actionItem(block: BlockModel, index: number): UMap | undefined {
  const seq = actionsSeq(block);
  if (!seq) return undefined;
  const raw = rawActionIndex(seq, index);
  return raw >= 0 ? (seq.items[raw] as UMap) : undefined;
}

function actionTriple(action: UiAction): UMap {
  return {
    t: "map",
    entries: [
      { key: uscalar("type", "str"), value: uscalar(action.type, "str") },
      { key: uscalar("value", "str"), value: uscalar(action.value, "str") },
      { key: uscalar("name", "str"), value: uscalar(action.value, "str") },
    ],
  };
}

/** Append one action (in-game editor triple format). */
export function addAction(block: BlockModel, action: UiAction): void {
  const existing = actionsSeq(block);
  if (existing) {
    existing.items.push(actionTriple(action));
    return;
  }
  const seq: USeq = { t: "seq", items: [actionTriple(action)] };
  const entry = findEntry(block.node, "actions");
  if (entry) entry.value = seq;
  else block.node.entries.push({ key: uscalar("actions", "str"), value: seq });
}

/**
 * Change one action's type. Alias spellings (`playsound`, `tp`, `server`) are
 * left untouched when they already normalize to the requested type.
 */
export function updateActionType(block: BlockModel, index: number, type: ActionType): void {
  const item = actionItem(block, index);
  if (!item) return;
  const entry = findEntry(item, "type");
  if (
    entry &&
    isScalar(entry.value) &&
    normalizeActionType(String(entry.value.value ?? "")) === type
  ) {
    return;
  }
  if (entry) entry.value = uscalar(type, "str");
  else item.entries.unshift({ key: uscalar("type", "str"), value: uscalar(type, "str") });
}

/**
 * Change one action's value. Writes to the key the file actually uses
 * (value → name → data fallback, matching readActions); `name` is kept in
 * sync with `value` only when the two were already duplicates.
 */
export function updateActionValue(block: BlockModel, index: number, value: string): void {
  const item = actionItem(block, index);
  if (!item) return;
  const valueEntry = findEntry(item, "value");
  const nameEntry = findEntry(item, "name");
  const dataEntry = findEntry(item, "data");
  const holder = valueEntry ?? nameEntry ?? dataEntry;
  if (!holder) {
    item.entries.push({ key: uscalar("value", "str"), value: uscalar(value, "str") });
    return;
  }
  const prev = isScalar(holder.value) ? String(holder.value.value ?? "") : undefined;
  holder.value = uscalar(value, "str");
  if (
    holder === valueEntry &&
    nameEntry &&
    isScalar(nameEntry.value) &&
    String(nameEntry.value.value ?? "") === prev
  ) {
    nameEntry.value = uscalar(value, "str");
  }
}

/** Remove one action (splices the original node); empty list removes the key. */
export function removeAction(block: BlockModel, index: number): void {
  const seq = actionsSeq(block);
  if (!seq) return;
  const raw = rawActionIndex(seq, index);
  if (raw < 0) return;
  seq.items.splice(raw, 1);
  if (seq.items.length === 0) {
    const idx = block.node.entries.findIndex((e) => String(e.key.value) === "actions");
    if (idx >= 0) block.node.entries.splice(idx, 1);
  }
}

/** Reorder actions by splicing the original nodes (no rebuild). */
export function moveAction(block: BlockModel, from: number, to: number): void {
  const seq = actionsSeq(block);
  if (!seq) return;
  const rawFrom = rawActionIndex(seq, from);
  const rawTo = rawActionIndex(seq, to);
  if (rawFrom < 0 || rawTo < 0 || rawFrom === rawTo) return;
  const [item] = seq.items.splice(rawFrom, 1);
  seq.items.splice(rawTo, 0, item);
}

/**
 * Write the actions list the way the in-game editor does: one map per action
 * with type/value/name where name duplicates value. An empty list removes
 * the key entirely. NOTE: rebuilds every action — use the in-place helpers
 * above for edits to existing lists (QA-B2).
 */
export function writeActions(block: BlockModel, actions: UiAction[]): void {
  const map = block.node;
  const existingIdx = map.entries.findIndex((e) => String(e.key.value) === "actions");
  if (actions.length === 0) {
    if (existingIdx >= 0) map.entries.splice(existingIdx, 1);
    return;
  }
  const seq: USeq = {
    t: "seq",
    items: actions.map((a) => ({
      t: "map" as const,
      entries: [
        { key: uscalar("type", "str"), value: uscalar(a.type, "str") },
        { key: uscalar("value", "str"), value: uscalar(a.value, "str") },
        { key: uscalar("name", "str"), value: uscalar(a.value, "str") },
      ],
    })),
  };
  if (existingIdx >= 0) {
    map.entries[existingIdx].value = seq;
  } else {
    const entry: UMapEntry = { key: uscalar("actions", "str"), value: seq };
    map.entries.push(entry);
  }
}
