import { UMapEntry, USeq, findEntry, getChild, isMap, isSeq, uscalar } from "../uiyaml";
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

/**
 * Write the actions list the way the in-game editor does: one map per action
 * with type/value/name where name duplicates value. An empty list removes
 * the key entirely.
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
