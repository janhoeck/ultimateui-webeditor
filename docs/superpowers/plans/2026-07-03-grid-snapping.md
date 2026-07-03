# Grid Snapping (Rastersystem) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a toggleable snap-to-grid system (hard quantization, adjustable cell size, visible overlay) to the web editor's canvas so elements can be flush-aligned quickly.

**Architecture:** Pure grid math lives in a new `src/lib/render/grid.ts` (pattern of the existing `snap.ts`). The editor store gains `gridEnabled`/`gridSize` persisted as an editor preference in localStorage (own key, never written into page YAML). The Toolbar gets a toggle button + size dropdown + hotkey G. `EditorCanvas` applies grid quantization during move/resize drags (Shift keeps its existing meanings: edge snapping on move, proportional on resize — grid is inactive during a Shift drag) and renders a CSS-gradient overlay.

**Tech Stack:** Next.js / React 19, TypeScript, zustand, vitest + @testing-library/react (jsdom), Tailwind, lucide-react.

**Spec:** `docs/superpowers/specs/2026-07-03-grid-snapping-design.md`

## Global Constraints

- All commands run from `C:\Development\Projects\ultimate-ui-web-editor-fable\web-editor` (the Next.js app root). Tests: `npx vitest run <file>`; full suite: `npx vitest run`; lint: `npm run lint`.
- Never overwrite raw YAML coordinates — position/size writes always go through `offsetRawCoord(raw, evaluated, delta)` so expressions like `548.0-65` become `548.0-65+6` (QA-A7). The existing drag code already does this; grid snapping only changes the *delta*, never the write mechanism.
- Grid preferences are never written into page YAML or the workspace autosave payload (`uui-web-editor-workspace-v1`). They use their own localStorage key `uui-web-editor-grid-v1`.
- Arrow-key nudge behavior is unchanged (±1, Shift = ±10).
- Code style: 2-space indent, double quotes, existing comment idiom (comments state constraints, reference QA-IDs only where they exist).
- Grid cell sizes are exactly `5 | 10 | 20 | 40 | 60`, default `20`, in virtual-screen units (1920×1080 space).

---

### Task 1: Grid math module (`grid.ts`)

**Files:**
- Create: `src/lib/render/grid.ts`
- Modify: `src/lib/render/index.ts`
- Test: `test/render/grid.test.ts`

**Interfaces:**
- Consumes: nothing (pure math, no imports).
- Produces (used by Tasks 2–5):
  - `GRID_SIZES: readonly [5, 10, 20, 40, 60]`
  - `snapToGridLine(value: number, gridSize: number): number` — nearest grid line.
  - `snapMoveToGrid(rect: { left: number; top: number }, gridSize: number): { dx: number; dy: number }` — delta that puts the rect's top-left on the grid.
  - `snapLengthToGrid(length: number, gridSize: number): number` — positive grid multiple (rotated-resize fallback).
  - All re-exported from `@/lib/render` (barrel).

- [ ] **Step 1: Write the failing test**

Create `test/render/grid.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { GRID_SIZES, snapLengthToGrid, snapMoveToGrid, snapToGridLine } from "@/lib/render";

describe("GRID_SIZES", () => {
  it("offers the documented steps", () => {
    expect([...GRID_SIZES]).toEqual([5, 10, 20, 40, 60]);
  });
});

describe("snapToGridLine", () => {
  it("rounds to the nearest grid line", () => {
    expect(snapToGridLine(137, 20)).toBe(140);
    expect(snapToGridLine(152, 20)).toBe(160);
    expect(snapToGridLine(149, 20)).toBe(140);
  });

  it("keeps exact hits in place", () => {
    expect(snapToGridLine(140, 20)).toBe(140);
    expect(snapToGridLine(0, 20)).toBe(0);
  });

  it("handles negative coordinates", () => {
    expect(snapToGridLine(-137, 20)).toBe(-140);
    expect(snapToGridLine(-12, 20)).toBe(-20);
  });
});

describe("snapMoveToGrid", () => {
  it("returns the delta that puts the top-left corner on the grid", () => {
    expect(snapMoveToGrid({ left: 137, top: 152 }, 20)).toEqual({ dx: 3, dy: 8 });
  });

  it("returns zero delta when already on the grid", () => {
    expect(snapMoveToGrid({ left: 40, top: 0 }, 20)).toEqual({ dx: 0, dy: 0 });
  });

  it("pulls off-grid positions onto the grid on both axes", () => {
    expect(snapMoveToGrid({ left: 100, top: 113 }, 20)).toEqual({ dx: 0, dy: 7 });
  });
});

describe("snapLengthToGrid", () => {
  it("quantizes lengths to grid multiples", () => {
    expect(snapLengthToGrid(47, 20)).toBe(40);
    expect(snapLengthToGrid(51, 20)).toBe(60);
  });

  it("never collapses below one cell", () => {
    expect(snapLengthToGrid(8, 20)).toBe(20);
    expect(snapLengthToGrid(0.4, 5)).toBe(5);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/render/grid.test.ts`
Expected: FAIL — `@/lib/render` has no export `GRID_SIZES` / `snapToGridLine` (module resolution or export error).

- [ ] **Step 3: Write the implementation**

Create `src/lib/render/grid.ts`:

```ts
/**
 * Grid snapping (toolbar grid toggle). Unlike shift-drag edge snapping
 * (snap.ts) this is a HARD quantizer: when the grid is on, the dragged
 * corner/edge always lands on a grid line — no threshold. Pure math so it
 * is unit-testable independent of the DOM.
 */

/** Selectable grid cell sizes in virtual-screen units. */
export const GRID_SIZES = [5, 10, 20, 40, 60] as const;

export interface GridDelta {
  dx: number;
  dy: number;
}

/** Nearest grid line to a coordinate (negative coordinates included). */
export function snapToGridLine(value: number, gridSize: number): number {
  return Math.round(value / gridSize) * gridSize;
}

/** Delta that puts the rect's top-left corner on the nearest grid point. */
export function snapMoveToGrid(
  rect: { left: number; top: number },
  gridSize: number,
): GridDelta {
  return {
    dx: snapToGridLine(rect.left, gridSize) - rect.left,
    dy: snapToGridLine(rect.top, gridSize) - rect.top,
  };
}

/**
 * Quantize a length to a grid multiple, but never below one cell — a
 * resize must not collapse the element to zero. Fallback for rotated
 * elements, where world grid lines are undefined for a tilted edge.
 */
export function snapLengthToGrid(length: number, gridSize: number): number {
  const snapped = snapToGridLine(length, gridSize);
  return snapped >= 1 ? snapped : gridSize;
}
```

Modify `src/lib/render/index.ts` — add the export line:

```ts
export * from "./matrix";
export * from "./layout";
export * from "./snap";
export * from "./grid";
export * from "./easing";
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/render/grid.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/render/grid.ts src/lib/render/index.ts test/render/grid.test.ts
git commit -m "Add pure grid-snapping math (snapToGridLine, snapMoveToGrid, snapLengthToGrid)"
```

---

### Task 2: Store state + localStorage preference

**Files:**
- Modify: `src/store/editor.ts`
- Test: `test/store/grid-prefs.test.ts`

**Interfaces:**
- Consumes: `GRID_SIZES` from `@/lib/render` (Task 1).
- Produces (used by Tasks 3–6):
  - Store state: `gridEnabled: boolean` (initial `false`), `gridSize: number` (initial `20`).
  - Store actions: `toggleGrid(): void`, `setGridSize(size: number): void`, `restoreGridPrefs(): void`.
  - Module export: `loadGridPrefs(): { enabled: boolean; size: number }` (validated read; defaults `{ enabled: false, size: 20 }`).
- Grid prefs deliberately survive `closeAll()` — they are an editor preference, not workspace content.

- [ ] **Step 1: Write the failing test**

Create `test/store/grid-prefs.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { loadGridPrefs, useEditorStore } from "@/store/editor";

const KEY = "uui-web-editor-grid-v1";

describe("grid preferences", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.setState({ gridEnabled: false, gridSize: 20 });
  });

  it("defaults to disabled, size 20", () => {
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
  });

  it("toggleGrid flips the flag and persists it", () => {
    useEditorStore.getState().toggleGrid();
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(loadGridPrefs()).toEqual({ enabled: true, size: 20 });
    useEditorStore.getState().toggleGrid();
    expect(useEditorStore.getState().gridEnabled).toBe(false);
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
  });

  it("setGridSize updates and persists the size", () => {
    useEditorStore.getState().setGridSize(40);
    expect(useEditorStore.getState().gridSize).toBe(40);
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 40 });
  });

  it("restoreGridPrefs applies persisted values to the store", () => {
    localStorage.setItem(KEY, JSON.stringify({ enabled: true, size: 10 }));
    useEditorStore.getState().restoreGridPrefs();
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(useEditorStore.getState().gridSize).toBe(10);
  });

  it("rejects corrupt or out-of-range payloads", () => {
    localStorage.setItem(KEY, '{"enabled":"yes","size":7}');
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
    localStorage.setItem(KEY, "not json");
    expect(loadGridPrefs()).toEqual({ enabled: false, size: 20 });
  });

  it("closeAll keeps grid preferences (editor pref, not workspace content)", () => {
    useEditorStore.getState().toggleGrid();
    useEditorStore.getState().setGridSize(40);
    useEditorStore.getState().closeAll();
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(useEditorStore.getState().gridSize).toBe(40);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/store/grid-prefs.test.ts`
Expected: FAIL — `loadGridPrefs` is not exported / `toggleGrid` is not a function.

- [ ] **Step 3: Write the implementation**

In `src/store/editor.ts`:

3a. Add the import (top of file, after the existing imports):

```ts
import { GRID_SIZES } from "@/lib/render";
```

3b. Add to the `EditorState` interface, after `placeholderValues: Record<string, string>;` (before the `version` field):

```ts
  /** Grid snapping on/off (editor preference — persisted in its own localStorage key). */
  gridEnabled: boolean;
  /** Grid cell size in virtual-screen units (one of GRID_SIZES). */
  gridSize: number;
```

and to the actions section of the interface, after `setPlaceholderValue(...)`:

```ts
  toggleGrid(): void;
  setGridSize(size: number): void;
  /** Re-read persisted grid prefs (called once on editor mount, post-hydration). */
  restoreGridPrefs(): void;
```

3c. Add the persistence helpers at module level, directly above `export const useEditorStore = create...`:

```ts
// Grid prefs live in their own key: they are an editor preference, not
// workspace content — they must never end up in the page YAML or the
// workspace autosave payload.
const GRID_STORAGE_KEY = "uui-web-editor-grid-v1";

export interface GridPrefs {
  enabled: boolean;
  size: number;
}

export function loadGridPrefs(): GridPrefs {
  try {
    const raw = localStorage.getItem(GRID_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (
        typeof p?.enabled === "boolean" &&
        (GRID_SIZES as readonly number[]).includes(p?.size)
      ) {
        return { enabled: p.enabled, size: p.size };
      }
    }
  } catch {
    // no localStorage (SSR) or corrupt payload — fall through to defaults
  }
  return { enabled: false, size: 20 };
}

function saveGridPrefs(enabled: boolean, size: number): void {
  try {
    localStorage.setItem(GRID_STORAGE_KEY, JSON.stringify({ enabled, size }));
  } catch {
    // quota exceeded / SSR — the preference just won't persist
  }
}
```

3d. Add the initial state inside `create<EditorState>((set, get) => ({ ... }))`, after `placeholderValues: {...},`:

```ts
  // Defaults here; real prefs are restored post-mount (restoreGridPrefs) so
  // SSR markup and the first client render agree (no hydration mismatch).
  gridEnabled: false,
  gridSize: 20,
```

3e. Add the actions, after `setPlaceholderValue(...) {...},`:

```ts
  toggleGrid() {
    set((s) => {
      const gridEnabled = !s.gridEnabled;
      saveGridPrefs(gridEnabled, s.gridSize);
      return { gridEnabled };
    });
  },

  setGridSize(size) {
    set((s) => {
      saveGridPrefs(s.gridEnabled, size);
      return { gridSize: size };
    });
  },

  restoreGridPrefs() {
    const p = loadGridPrefs();
    set({ gridEnabled: p.enabled, gridSize: p.size });
  },
```

Do NOT touch `closeAll()` — grid prefs surviving it is intended.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/store/grid-prefs.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Run the existing store tests to catch regressions**

Run: `npx vitest run test/store`
Expected: PASS (all files).

- [ ] **Step 6: Commit**

```powershell
git add src/store/editor.ts test/store/grid-prefs.test.ts
git commit -m "Store: grid on/off + cell size, persisted as editor pref in localStorage"
```

---

### Task 3: Toolbar toggle, size dropdown, hotkey G

**Files:**
- Modify: `src/components/editor/Toolbar.tsx`
- Test: `test/ui/grid-toolbar.test.tsx`

**Interfaces:**
- Consumes: `toggleGrid()`, `setGridSize(size)`, `restoreGridPrefs()`, `gridEnabled`, `gridSize` (Task 2); `GRID_SIZES` (Task 1).
- Produces: test ids `grid-toggle` (button, `aria-pressed`) and `grid-size` (native `<select>`); global hotkey `g` (no modifiers, not from editable targets) toggles the grid; `restoreGridPrefs()` runs once on Toolbar mount.

- [ ] **Step 1: Write the failing test**

Create `test/ui/grid-toolbar.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Toolbar } from "@/components/editor/Toolbar";
import { useEditorStore } from "@/store/editor";

const KEY = "uui-web-editor-grid-v1";

describe("Toolbar grid controls", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.setState({ gridEnabled: false, gridSize: 20 });
  });

  it("toggle button flips gridEnabled and reflects it via aria-pressed", () => {
    render(<Toolbar />);
    expect(screen.getByTestId("grid-toggle")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByTestId("grid-toggle"));
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(screen.getByTestId("grid-toggle")).toHaveAttribute("aria-pressed", "true");
  });

  it("hotkey G toggles the grid", () => {
    render(<Toolbar />);
    fireEvent.keyDown(window, { key: "g" });
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    fireEvent.keyDown(window, { key: "g" });
    expect(useEditorStore.getState().gridEnabled).toBe(false);
  });

  it("hotkey G is ignored with modifiers (Ctrl+G must not toggle)", () => {
    render(<Toolbar />);
    fireEvent.keyDown(window, { key: "g", ctrlKey: true });
    expect(useEditorStore.getState().gridEnabled).toBe(false);
  });

  it("size dropdown sets gridSize", () => {
    render(<Toolbar />);
    fireEvent.change(screen.getByTestId("grid-size"), { target: { value: "40" } });
    expect(useEditorStore.getState().gridSize).toBe(40);
  });

  it("restores persisted prefs on mount", () => {
    localStorage.setItem(KEY, JSON.stringify({ enabled: true, size: 10 }));
    render(<Toolbar />);
    expect(useEditorStore.getState().gridEnabled).toBe(true);
    expect(useEditorStore.getState().gridSize).toBe(10);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/ui/grid-toolbar.test.tsx`
Expected: FAIL — `Unable to find an element by: [data-testid="grid-toggle"]`.

- [ ] **Step 3: Write the implementation**

In `src/components/editor/Toolbar.tsx`:

3a. Extend the lucide import with `Grid3x3`:

```ts
import {
  AlignCenterHorizontal,
  Clapperboard,
  Grid3x3,
  MousePointer2,
  MousePointerClick,
  PaintBucket,
  Pipette,
  Scaling,
  Type,
  ZoomIn,
} from "lucide-react";
```

3b. Extend the store import line to also get `GRID_SIZES`:

```ts
import { GRID_SIZES } from "@/lib/render";
import { EditorTool, useEditorStore } from "@/store/editor";
```

3c. Replace the existing `useEffect` body so it restores prefs on mount and handles the `g` hotkey (full replacement of the current effect):

```ts
  useEffect(() => {
    useEditorStore.getState().restoreGridPrefs();
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableEventTarget(e.target)) return;
      if (e.key.toLowerCase() === "g") {
        useEditorStore.getState().toggleGrid();
        return;
      }
      const tool = TOOLS.find((t) => !t.disabled && t.hotkey === e.key.toLowerCase());
      if (tool) useEditorStore.getState().setTool(tool.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
```

3d. Insert the grid controls between the `{TOOLS.map(...)}` block and the existing `<div className="mt-auto ...">` color block:

```tsx
        <div className="mt-1 flex flex-col items-center gap-1 border-t border-zinc-800 pt-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                data-testid="grid-toggle"
                aria-label="Grid (G) — snap moving/scaling to a fixed grid"
                aria-pressed={store.gridEnabled}
                className={`grid h-8 w-8 place-items-center rounded-md transition-colors ${
                  store.gridEnabled
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                }`}
                onClick={() => store.toggleGrid()}
              >
                <Grid3x3 className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Grid (G) — snap moving/scaling to a fixed grid
            </TooltipContent>
          </Tooltip>
          <select
            data-testid="grid-size"
            aria-label="Grid size"
            className="w-9 rounded border border-zinc-800 bg-[#101114] px-0.5 py-0.5 text-center text-[10px] text-zinc-400"
            value={store.gridSize}
            onChange={(e) => store.setGridSize(Number(e.target.value))}
          >
            {GRID_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/ui/grid-toolbar.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```powershell
git add src/components/editor/Toolbar.tsx test/ui/grid-toolbar.test.tsx
git commit -m "Toolbar: grid toggle (hotkey G) and grid-size dropdown"
```

---

### Task 4: Move-drag grid snapping in EditorCanvas

**Files:**
- Modify: `src/components/editor/EditorCanvas.tsx` (the `onMove` handler, `kind === "move"` branch, currently around lines 240–267)
- Test: `test/ui/grid-canvas.test.tsx` (new)

**Interfaces:**
- Consumes: `snapMoveToGrid` (Task 1); `gridEnabled`/`gridSize` from the store (Task 2); the existing `d.blocks[0].worldRect` (visual WYSIWYG rect — glyph block for text, item content rect for items).
- Produces: with grid on and Shift NOT held, a move drag hard-quantizes the primary element's visual top-left to grid multiples; all other selected blocks follow by the same delta. Shift-drag keeps the existing edge snapping and bypasses the grid entirely.

- [ ] **Step 1: Write the failing test**

Create `test/ui/grid-canvas.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorCanvas } from "@/components/editor/EditorCanvas";
import { PageModel } from "@/lib/model";
import { useEditorStore } from "@/store/editor";

const PAGE = `name: grid
blocks:
- type: block
  id: a
  x: 100.0
  y: 100.0
  width: 50.0
  height: 50.0
`;

function setup(pageText = PAGE): string {
  useEditorStore.getState().closeAll();
  const name = useEditorStore.getState().openYamlFile("pages/grid.yml", pageText);
  useEditorStore.getState().setActivePage(name);
  useEditorStore.getState().setViewport({ zoom: 1, panX: 0, panY: 0 });
  useEditorStore.setState({ gridEnabled: false, gridSize: 20 });
  return name;
}

function blockAt(name: string, index = 0) {
  return new PageModel(useEditorStore.getState().pages[name]).blocks()[index];
}

function dragBlock(dx: number, dy: number, opts: { shiftKey?: boolean } = {}) {
  fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(window, { clientX: dx, clientY: dy, ...opts });
  fireEvent.pointerUp(window);
}

describe("EditorCanvas grid move snapping", () => {
  it("grid off: drag stays free", () => {
    const name = setup();
    render(<EditorCanvas />);
    dragBlock(37, 13);
    expect(blockAt(name).x()).toBe(137);
    expect(blockAt(name).y()).toBe(113);
  });

  it("grid on: the dragged corner lands on grid multiples", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 13);
    expect(blockAt(name).x()).toBe(140); // 137 -> 140
    expect(blockAt(name).y()).toBe(120); // 113 -> 120
  });

  it("grid on: an off-grid element is pulled onto the grid on both axes", () => {
    // horizontal-only drag still quantizes y — flush alignment by design
    const name = setup(PAGE.replace("y: 100.0", "y: 113.0"));
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 0);
    expect(blockAt(name).x()).toBe(140);
    expect(blockAt(name).y()).toBe(120); // 113 -> 120 despite dy=0
  });

  it("shift-drag uses edge snapping and ignores the grid", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    // no edge candidates near (137, 113) on an otherwise empty page ->
    // position stays free instead of grid-quantized
    dragBlock(37, 13, { shiftKey: true });
    expect(blockAt(name).x()).toBe(137);
    expect(blockAt(name).y()).toBe(113);
  });

  it("grid move is undoable in one step", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 13);
    useEditorStore.getState().undo();
    expect(blockAt(name).x()).toBe(100);
    expect(blockAt(name).y()).toBe(100);
  });

  it("grid on: the item CONTENT rect drives the snap, not the YAML box (WYSIWYG)", () => {
    // 40x40 item box -> content is 22x22, offset (+9, +18) inside the box
    // (ITEM_CONTENT_RATIO 0.55, centered, bottom-anchored).
    const name = setup(`name: grid
blocks:
- type: block
  id: item
  item: DIAMOND
  x: 100.0
  y: 100.0
  width: 40.0
  height: 40.0
`);
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    dragBlock(37, 13);
    // content top-left starts at (109, 118); dragged to (146, 131); snaps to
    // (140, 140) => box lands at (131, 122). Raw-box snapping would give
    // (140, 120) instead — this test tells the two apart.
    expect(blockAt(name).x()).toBe(131);
    expect(blockAt(name).y()).toBe(122);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/ui/grid-canvas.test.tsx`
Expected: the "grid on" tests FAIL with `expected 137 to be 140` (grid not applied yet); "grid off" and "shift-drag" tests already PASS.

- [ ] **Step 3: Write the implementation**

In `src/components/editor/EditorCanvas.tsx`:

3a. Extend the `@/lib/render` import with `snapMoveToGrid`:

```ts
import {
  RenderElement,
  SnapRect,
  applyMatrix,
  applyMatrixVector,
  computeSnap,
  flattenPage,
  invertMatrix,
  itemContentRect,
  snapMoveToGrid,
  toCssMatrix,
} from "@/lib/render";
```

3b. In the `onMove` handler, replace the `if (d.kind === "move") { ... }` snap section (everything from `let snapDx = 0;` through the `} else { setGuides({ x: [], y: [] }); }` that precedes `for (const b of d.blocks)`) with:

```ts
        let snapDx = 0;
        let snapDy = 0;
        const { gridEnabled, gridSize } = useEditorStore.getState();
        if (e.shiftKey && d.blocks.length > 0) {
          const primary = d.blocks[0];
          const movedRect: SnapRect = {
            left: primary.worldRect.left + dxScreen,
            top: primary.worldRect.top + dyScreen,
            width: primary.worldRect.width,
            height: primary.worldRect.height,
          };
          const selectedKeys = new Set(d.blocks.map((b) => b.key));
          const others = elements
            .filter((el) => !selectedKeys.has(el.key) && !el.editorHidden)
            .map((el) => worldRect(el, textRectsRef.current.get(el.key) ?? itemRectOf(el)));
          const screen = page.screen();
          // Snap threshold is in SCREEN pixels — divide by zoom so snapping
          // feels the same at every zoom level (QA-D5).
          const snap = computeSnap(movedRect, others, screen, SNAP_THRESHOLD / zoom);
          snapDx = snap.dx;
          snapDy = snap.dy;
          setGuides({
            x: snap.guidesX,
            y: snap.guidesY,
          });
        } else if (gridEnabled && d.blocks.length > 0) {
          // Hard grid quantization: the primary element's visual top-left
          // always lands on a grid point (both axes — off-grid elements get
          // pulled flush on their first move); the rest of the selection
          // follows by the same delta. Shift-drag above bypasses the grid.
          const primary = d.blocks[0];
          const g = snapMoveToGrid(
            {
              left: primary.worldRect.left + dxScreen,
              top: primary.worldRect.top + dyScreen,
            },
            gridSize,
          );
          snapDx = g.dx;
          snapDy = g.dy;
          setGuides({ x: [], y: [] });
        } else {
          setGuides({ x: [], y: [] });
        }
```

(The existing Shift branch is unchanged — only the `else if` is new. The write-back loop below it stays untouched; `offsetRawCoord` keeps expressions intact.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/ui/grid-canvas.test.tsx`
Expected: PASS (6 tests).

- [ ] **Step 5: Run the existing canvas tests to catch regressions**

Run: `npx vitest run test/ui/editor-canvas.test.tsx`
Expected: PASS (grid defaults to off, so existing drags are unaffected).

- [ ] **Step 6: Commit**

```powershell
git add src/components/editor/EditorCanvas.tsx test/ui/grid-canvas.test.tsx
git commit -m "Canvas: hard grid quantization for move drags (Shift keeps edge snapping)"
```

---

### Task 5: Resize grid snapping

**Files:**
- Modify: `src/components/editor/EditorCanvas.tsx` (the `ScaleDrag` interface, the scale-handle `onPointerDown`, and the scale branch of `onMove`)
- Test: `test/ui/grid-canvas.test.tsx` (append a describe block)

**Interfaces:**
- Consumes: `snapToGridLine`, `snapLengthToGrid` (Task 1); `gridEnabled`/`gridSize` (Task 2).
- Produces: with grid on and Shift NOT held, resize drags snap the dragged edge(s) onto grid lines for axis-aligned elements; rotated/mirrored elements quantize width/height to grid multiples instead. `ScaleDrag` gains `worldLeft: number`, `worldTop: number`, `axisAligned: boolean`.

- [ ] **Step 1: Write the failing test**

Append to `test/ui/grid-canvas.test.tsx`:

```tsx
const ROTATED_PAGE = `name: grid
blocks:
- type: block
  id: a
  x: 100.0
  y: 100.0
  width: 50.0
  height: 50.0
  rotation: 45.0
`;

function selectBlock() {
  fireEvent.pointerDown(screen.getByTestId("el-0"), { button: 0 });
  fireEvent.pointerUp(window);
}

function dragHandle(id: string, dx: number, dy: number, opts: { shiftKey?: boolean } = {}) {
  fireEvent.pointerDown(screen.getByTestId(`scale-handle-${id}`), {
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  fireEvent.pointerMove(window, { clientX: dx, clientY: dy, ...opts });
  fireEvent.pointerUp(window);
}

describe("EditorCanvas grid resize snapping", () => {
  it("grid off: resize stays free", () => {
    const name = setup();
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("e", 17, 0);
    expect(blockAt(name).width()).toBe(67);
  });

  it("grid on: e-handle snaps the right edge to a grid line", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("e", 17, 0);
    // right edge 150+17=167 -> 160 => width 60; origin untouched
    expect(blockAt(name).width()).toBe(60);
    expect(blockAt(name).x()).toBe(100);
  });

  it("grid on: w-handle snaps the left edge and offsets x", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("w", -13, 0);
    // left edge 100-13=87 -> 80 => x 80, width 70
    expect(blockAt(name).x()).toBe(80);
    expect(blockAt(name).width()).toBe(70);
  });

  it("grid on + shift on a corner keeps proportional resize (no grid)", () => {
    const name = setup();
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("se", 17, 3, { shiftKey: true });
    // proportional (ratio 1): both follow the dominant axis, unquantized
    expect(blockAt(name).width()).toBe(67);
    expect(blockAt(name).height()).toBe(67);
  });

  it("grid on: rotated elements quantize width to grid multiples", () => {
    const name = setup(ROTATED_PAGE);
    useEditorStore.setState({ gridEnabled: true });
    render(<EditorCanvas />);
    selectBlock();
    dragHandle("e", 17, 0);
    // local dx = 17*cos45 ~= 12.02 -> 62.02 -> nearest multiple 60
    expect(blockAt(name).width()).toBe(60);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/ui/grid-canvas.test.tsx`
Expected: the "grid on" resize tests FAIL (`expected 67 to be 60` etc.); "grid off" and "shift" tests PASS.

- [ ] **Step 3: Write the implementation**

In `src/components/editor/EditorCanvas.tsx`:

3a. Extend the `@/lib/render` import (already touched in Task 4) with the two resize helpers:

```ts
  snapLengthToGrid,
  snapMoveToGrid,
  snapToGridLine,
```

(keep alphabetical order within the braces).

3b. Extend the `ScaleDrag` interface — after `invMatrix: ReturnType<typeof invertMatrix>;` add:

```ts
  /** World-space box origin + axis-alignment at drag start (grid resize). */
  worldLeft: number;
  worldTop: number;
  axisAligned: boolean;
```

3c. In the scale-handle `onPointerDown` (inside the selection-overlay `HANDLES.map`), extend the `drag.current = { ... }` object — after `invMatrix: invertMatrix(el.matrix),` add:

```ts
                        worldLeft: el.matrix.e,
                        worldTop: el.matrix.f,
                        // pure translation: world edges stay axis-aligned, so
                        // they can land exactly on grid lines
                        axisAligned:
                          Math.abs(el.matrix.a - 1) < 1e-6 &&
                          Math.abs(el.matrix.d - 1) < 1e-6 &&
                          Math.abs(el.matrix.b) < 1e-6 &&
                          Math.abs(el.matrix.c) < 1e-6,
```

3d. In the `onMove` scale branch, directly after the proportional-Shift block (the `if (e.shiftKey && d.handle.length === 2) { ... }` closing brace) and before `const w = Math.max(1, Math.round(d.startW + dw));`, insert:

```ts
        if (gridEnabled && !e.shiftKey) {
          if (d.axisAligned) {
            // Snap the dragged edge(s) onto grid lines.
            if (d.handle.includes("e"))
              dw = snapToGridLine(d.worldLeft + d.startW + dw, gridSize) - d.worldLeft - d.startW;
            if (d.handle.includes("w"))
              dw = d.worldLeft - snapToGridLine(d.worldLeft - dw, gridSize);
            if (d.handle.includes("s"))
              dh = snapToGridLine(d.worldTop + d.startH + dh, gridSize) - d.worldTop - d.startH;
            if (d.handle.includes("n"))
              dh = d.worldTop - snapToGridLine(d.worldTop - dh, gridSize);
          } else {
            // Rotated/mirrored: grid lines are undefined for a tilted edge —
            // quantize the size to grid multiples instead (spec §1).
            if (d.handle.includes("e") || d.handle.includes("w"))
              dw = snapLengthToGrid(d.startW + dw, gridSize) - d.startW;
            if (d.handle.includes("n") || d.handle.includes("s"))
              dh = snapLengthToGrid(d.startH + dh, gridSize) - d.startH;
          }
        }
```

Note: `gridEnabled`/`gridSize` are already read at the top of `onMove` via `useEditorStore.getState()` in Task 4's move branch — **move that destructuring up** so it sits right after `const zoom = ...` and is visible to both branches:

```ts
      const zoom = useEditorStore.getState().viewport.zoom || 1;
      const { gridEnabled, gridSize } = useEditorStore.getState();
```

(and delete the duplicate line inside the move branch).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/ui/grid-canvas.test.tsx`
Expected: PASS (11 tests).

- [ ] **Step 5: Run the existing canvas tests to catch regressions**

Run: `npx vitest run test/ui/editor-canvas.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add src/components/editor/EditorCanvas.tsx test/ui/grid-canvas.test.tsx
git commit -m "Canvas: resize drags snap edges to grid (size quantization for rotated blocks)"
```

---

### Task 6: Grid overlay + full verification

**Files:**
- Modify: `src/components/editor/EditorCanvas.tsx` (render section, after `<PageCanvas ... />`)
- Test: `test/ui/grid-canvas.test.tsx` (append a describe block)

**Interfaces:**
- Consumes: `store.gridEnabled`, `store.gridSize`, `store.viewport.zoom` (reactive — `const store = useEditorStore()` already subscribes).
- Produces: test id `grid-overlay` — a pointer-events-none div with 1px grid lines via CSS gradients, `backgroundSize` = `${gridSize}px ${gridSize}px`, hidden when `gridSize * zoom < 4` (snapping stays active; only the drawing is suppressed).

- [ ] **Step 1: Write the failing test**

Append to `test/ui/grid-canvas.test.tsx`:

```tsx
describe("EditorCanvas grid overlay", () => {
  it("hidden while the grid is off", () => {
    setup();
    render(<EditorCanvas />);
    expect(screen.queryByTestId("grid-overlay")).toBeNull();
  });

  it("visible when the grid is on, sized to the grid cells", () => {
    setup();
    useEditorStore.setState({ gridEnabled: true, gridSize: 40 });
    render(<EditorCanvas />);
    const overlay = screen.getByTestId("grid-overlay");
    expect(overlay.style.backgroundSize).toBe("40px 40px");
    expect(overlay.style.pointerEvents).toBe("none");
  });

  it("hidden when cells fall below ~4 screen px (zoomed far out)", () => {
    setup();
    useEditorStore.setState({ gridEnabled: true, gridSize: 20 });
    useEditorStore.getState().setViewport({ zoom: 0.1 }); // 20 * 0.1 = 2px
    render(<EditorCanvas />);
    expect(screen.queryByTestId("grid-overlay")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/ui/grid-canvas.test.tsx`
Expected: FAIL — `Unable to find an element by: [data-testid="grid-overlay"]` in the "visible" test; the two "hidden" tests already pass.

- [ ] **Step 3: Write the implementation**

In `src/components/editor/EditorCanvas.tsx`, insert directly after the `<PageCanvas ... />` element (before the `{/* selection overlays */}` comment):

```tsx
      {/* grid overlay — drawing only; hidden when cells get too small on
          screen (moiré). Snapping itself stays active regardless. */}
      {store.gridEnabled && store.gridSize * store.viewport.zoom >= 4 && (
        <div
          data-testid="grid-overlay"
          className="absolute inset-0"
          style={{
            pointerEvents: "none",
            backgroundImage:
              "linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px)," +
              " linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)",
            backgroundSize: `${store.gridSize}px ${store.gridSize}px`,
          }}
        />
      )}
```

(`pointerEvents` goes in the inline style — the test asserts `overlay.style.pointerEvents`, and inline beats any class ambiguity for click pass-through.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/ui/grid-canvas.test.tsx`
Expected: PASS (14 tests).

- [ ] **Step 5: Full suite + lint**

Run: `npx vitest run`
Expected: all test files PASS (200+ tests, no regressions).

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 6: Commit**

```powershell
git add src/components/editor/EditorCanvas.tsx test/ui/grid-canvas.test.tsx
git commit -m "Canvas: grid overlay (CSS gradient lines, hidden below 4px screen cells)"
```
