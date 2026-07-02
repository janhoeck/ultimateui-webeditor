/**
 * Component template expansion (GuiTemplateResolver, decompiled C.1/C.2) —
 * used for RENDERING only; files keep the compact `component:` references.
 *
 * - Invocation forms: `component: name`, `include: name`, `type: component` +
 *   `name:`; the `params:` map plus non-reserved sibling keys form the scope.
 * - `{p}`, `${p}` and `{{p}}` are interchangeable substitution syntaxes.
 * - Control flow inside components: `loop:` with a `block:` template and
 *   `{val}` index, `case:` with true/false branches, `enabled:` flags.
 */

import {
  UMap,
  UNode,
  UScalarValue,
  classifyPlainScalar,
  cloneNode,
  getChild,
  isMap,
  isScalar,
  isSeq,
  keyText,
  parseUiDocument,
} from "../uiyaml";
import { BlockModel } from "./block";

type ParamScope = Record<string, UScalarValue>;

const RESERVED_KEYS = new Set([
  "component",
  "include",
  "type",
  "name",
  "params",
  "enabled",
  "case",
  "loop",
  "block",
]);

/** parseBooleanFlag (C.2): true/yes/on/enabled + non-zero numbers. */
function parseBooleanFlag(v: UScalarValue | undefined, fallback = true): boolean {
  if (v === undefined || v === null) return fallback;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const t = String(v).trim().toLowerCase();
  if (["true", "yes", "on", "enabled", "1"].includes(t)) return true;
  if (["false", "no", "off", "disabled", "none", "null", "0"].includes(t)) return false;
  return fallback;
}

function substituteText(text: string, scope: ParamScope): string {
  return text.replace(
    /\$\{([A-Za-z0-9_.-]+)\}|\{\{([A-Za-z0-9_.-]+)\}\}|\{([A-Za-z0-9_.-]+)\}/g,
    (match, a, b, c) => {
      const name = a ?? b ?? c;
      const value = scope[name];
      return value === undefined ? match : String(value);
    },
  );
}

/** Deep-substitute params in a cloned subtree. */
function substituteNode(node: UNode, scope: ParamScope): void {
  switch (node.t) {
    case "scalar": {
      if (typeof node.value === "string" && /[{$]/.test(node.value)) {
        const replaced = substituteText(node.value, scope);
        if (replaced !== node.value) {
          const classified = classifyPlainScalar(replaced);
          node.value = classified.value;
          node.kind = classified.kind;
          delete node.source;
        }
      }
      break;
    }
    case "map":
      for (const entry of node.entries) substituteNode(entry.value, scope);
      break;
    case "seq":
      for (const item of node.items) substituteNode(item, scope);
      break;
  }
}

function scalarValue(node: UNode | undefined): UScalarValue | undefined {
  return node && isScalar(node) ? node.value : undefined;
}

interface ComponentDef {
  defaults: ParamScope;
  blocks: UNode[];
}

function parseComponentDef(text: string): ComponentDef | undefined {
  try {
    const doc = parseUiDocument(text);
    if (!isMap(doc.root)) return undefined;
    const defaults: ParamScope = {};
    const params = getChild(doc.root, "params");
    if (isMap(params)) {
      for (const e of params.entries) {
        if (isScalar(e.value)) defaults[keyText(e.key)] = e.value.value;
      }
    }
    const blocks = getChild(doc.root, "blocks");
    return { defaults, blocks: isSeq(blocks) ? blocks.items : [] };
  } catch {
    return undefined;
  }
}

function componentName(map: UMap): string | undefined {
  const component = scalarValue(getChild(map, "component"));
  if (component != null) return String(component);
  const include = scalarValue(getChild(map, "include"));
  if (include != null) return String(include);
  const type = scalarValue(getChild(map, "type"));
  if (type != null && String(type).toLowerCase() === "component") {
    const name = scalarValue(getChild(map, "name"));
    if (name != null) return String(name);
  }
  return undefined;
}

/** Expand control-flow nodes (loop/case/enabled) within a component body. */
function expandBody(nodes: UNode[], scope: ParamScope, out: UMap[]): void {
  for (const node of nodes) {
    if (!isMap(node)) continue;
    // `enabled: "{param}"` must be substituted BEFORE evaluation (QA-C7).
    const enabledRaw = scalarValue(getChild(node, "enabled"));
    const enabled =
      typeof enabledRaw === "string" ? substituteText(enabledRaw, scope) : enabledRaw;
    if (!parseBooleanFlag(enabled, true)) continue;

    const loopRaw = scalarValue(getChild(node, "loop"));
    if (loopRaw !== undefined) {
      const countText = substituteText(String(loopRaw), scope);
      const count = Math.max(0, Math.min(500, Math.round(parseFloat(countText) || 0)));
      const template = getChild(node, "block");
      if (template && isMap(template)) {
        for (let i = 0; i < count; i++) {
          const clone = cloneNode(template);
          substituteNode(clone, { ...scope, val: i });
          out.push(clone);
        }
      }
      continue;
    }

    const caseRaw = scalarValue(getChild(node, "case"));
    if (caseRaw !== undefined) {
      const matched = substituteText(String(caseRaw), scope).trim();
      const value = matched.toLowerCase();
      const branchKey = parseBooleanFlag(value, false) ? "true" : "false";
      // The matched value's own branch wins over the boolean fallback, and
      // the original casing is tried first (QA-C7).
      const branch =
        getChild(node, matched) ?? getChild(node, value) ?? getChild(node, branchKey);
      if (branch && isSeq(branch)) {
        const items = branch.items.map(cloneNode);
        for (const item of items) substituteNode(item, scope);
        expandBody(items, scope, out);
      }
      continue;
    }

    const clone = cloneNode(node);
    substituteNode(clone, scope);
    out.push(clone);
  }
}

/**
 * Expand a page's block list for rendering: component references become their
 * template blocks (with params substituted); plain blocks pass through.
 * Unknown components expand to nothing. `enabled: false` blocks are dropped.
 */
export function expandComponents(
  blocks: BlockModel[],
  componentLib: Record<string, string>,
  defCache?: Map<string, ComponentDef | undefined>,
): BlockModel[] {
  const cache = defCache ?? new Map<string, ComponentDef | undefined>();
  const out: BlockModel[] = [];
  for (const block of blocks) {
    const map = block.node;
    if (!parseBooleanFlag(scalarValue(getChild(map, "enabled")), true)) continue;
    const name = componentName(map);
    if (name === undefined) {
      out.push(block);
      continue;
    }
    if (!cache.has(name)) {
      const text = componentLib[name];
      cache.set(name, text === undefined ? undefined : parseComponentDef(text));
    }
    const def = cache.get(name);
    if (!def) continue;

    // Build the param scope: defaults <- params map <- non-reserved siblings.
    const scope: ParamScope = { ...def.defaults };
    const params = getChild(map, "params");
    if (isMap(params)) {
      for (const e of params.entries) {
        if (isScalar(e.value)) scope[keyText(e.key)] = e.value.value;
      }
    }
    for (const e of map.entries) {
      const k = keyText(e.key);
      if (!RESERVED_KEYS.has(k) && isScalar(e.value)) scope[k] = e.value.value;
    }

    const expanded: UMap[] = [];
    expandBody(def.blocks, scope, expanded);
    // Component-level offset: an invocation may carry its own position that
    // shifts the fragment; model as synthetic parent offsets when present.
    const offsetX = scope["x"];
    const offsetY = scope["y"];
    for (const node of expanded) {
      if (typeof offsetX === "number" || typeof offsetY === "number") {
        const wrapper = new BlockModel(node);
        if (typeof offsetX === "number") wrapper.setX(wrapper.x() + offsetX);
        if (typeof offsetY === "number") wrapper.setY(wrapper.y() + offsetY);
      }
      out.push(new BlockModel(node));
    }
  }
  return out;
}

/** Detect %placeholder% tokens used across a document (for the preview panel). */
export function collectPlaceholders(node: UNode | null | undefined, out = new Set<string>()): Set<string> {
  if (!node) return out;
  if (isScalar(node)) {
    if (typeof node.value === "string") {
      for (const m of node.value.matchAll(/%([A-Za-z0-9_:,.=\- ]+?)%/g)) {
        // strip MIN/MAX/DEFAULT constraint suffixes
        out.add(m[1].split(/[,;]/)[0].trim());
      }
    }
    return out;
  }
  if (isMap(node)) {
    for (const e of node.entries) collectPlaceholders(e.value, out);
  } else if (isSeq(node)) {
    for (const item of node.items) collectPlaceholders(item, out);
  }
  return out;
}
