# New Blank Page (create / remove) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the ability to create a brand-new empty 1920×1080 canvas from scratch (name-first dialog) and to remove a single page, in the UltimateUI web editor.

**Architecture:** Two new store actions (`createBlankPage`, `removePage`) carry all logic; two small focused components (`NewPageDialog`, `PageTabs`) provide the UI; `EditorShell` owns the shared open-state and wires three create entry points. No YAML-core code is touched — the blank page is a normal parsed document (`blocks: []`), so the lossless byte-preserving guarantees are unaffected.

**Tech Stack:** Next.js 16, React 19, Zustand 5, Radix UI (shadcn "nova" preset), Tailwind v4, Vitest 4 + Testing Library, lucide-react icons.

## Global Constraints

- **All commands run from the `web-editor/` directory** (that is where `package.json` lives).
- **`npm test` does NOT typecheck; only `npm run build` runs `tsc`.** After the last code task, run `npm run build` — a passing test suite can still hide a TypeScript error (documented pitfall in this repo).
- **Do not touch the YAML core** (`src/lib/uiyaml/*`) or the failsafe-schema parser. New pages are created via the existing `parseUiDocument` / `PageModel` path only.
- **Test files live under `web-editor/test/`** mirroring the source tree (`test/store/`, `test/ui/`).
- **Store tests reset with `useEditorStore.getState().closeAll()`** (it also clears undo history + pending edits) and clear `localStorage` in `beforeEach`.
- **UI tests start with** `// @vitest-environment jsdom` and use `@testing-library/react` (`render`, `screen`, `fireEvent`).
- **End every commit message** with:
  `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`

---

## File Structure

- **Modify** `src/store/editor.ts` — add `createBlankPage(name): boolean` and `removePage(name): void` to the `EditorState` interface and the store implementation.
- **Create** `src/components/editor/NewPageDialog.tsx` — controlled name-input dialog. Exports `NewPageDialog` and the pure helper `normalizePageName`.
- **Create** `src/components/editor/PageTabs.tsx` — the page-tab strip: tabs, per-tab remove ×, remove-confirmation dialog, and a "+" button that calls back to open the new-page dialog.
- **Modify** `src/components/editor/EditorShell.tsx` — own `newPageOpen` state; add the header "New page" button, the empty-state "New blank page" button; replace the inline tab strip with `<PageTabs>`; render `<NewPageDialog>`.
- **Create** `test/store/page-crud.test.ts` — store logic tests.
- **Create** `test/ui/new-page-dialog.test.tsx` — dialog tests.
- **Create** `test/ui/page-tabs.test.tsx` — tab-strip + remove-flow tests.
- **Create** `test/ui/editor-shell-newpage.test.tsx` — entry-point wiring tests.

---

### Task 1: Store action `createBlankPage`

**Files:**
- Modify: `src/store/editor.ts` (interface near the other action signatures ~line 110; implementation near `closeAll` ~line 491)
- Test: `test/store/page-crud.test.ts` (create)

**Interfaces:**
- Consumes: existing `parseUiDocument` (imported), `PageModel` (imported line 3), module-private `baseName` (line 123), `set`/`get`.
- Produces: `createBlankPage(name: string): boolean` — normalizes `name` to a file base name, refuses a case-insensitive duplicate (returns `false`), otherwise creates a minimal `blocks: []` page with its `name:` set, makes it the active page, clears selection, and returns `true`.

- [ ] **Step 1: Write the failing test**

Create `test/store/page-crud.test.ts`:

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { serializeUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";
import { useEditorStore } from "@/store/editor";

const s = () => useEditorStore.getState();

describe("createBlankPage", () => {
  beforeEach(() => {
    localStorage.clear();
    s().closeAll();
  });

  it("creates a blank active page with no blocks", () => {
    const ok = s().createBlankPage("my_menu");
    expect(ok).toBe(true);
    expect(s().pages["my_menu"]).toBeDefined();
    expect(s().activePage).toBe("my_menu");
    expect(new PageModel(s().pages["my_menu"]).blocks()).toHaveLength(0);
  });

  it("rejects a duplicate name case-insensitively without touching the original", () => {
    s().createBlankPage("Profile");
    const before = serializeUiDocument(s().pages["Profile"]);
    const ok = s().createBlankPage("profile");
    expect(ok).toBe(false);
    expect(s().pages["profile"]).toBeUndefined();
    expect(serializeUiDocument(s().pages["Profile"])).toBe(before);
  });

  it("rejects an empty / whitespace-only name", () => {
    expect(s().createBlankPage("   ")).toBe(false);
    expect(Object.keys(s().pages)).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/store/page-crud.test.ts`
Expected: FAIL — `s().createBlankPage is not a function`.

- [ ] **Step 3: Add the interface signature**

In `src/store/editor.ts`, in the `EditorState` interface, right after the `closeAll(): void;` line, add:

```ts
  /** Create a new empty page (blank 1920×1080 canvas) and make it active. Returns false on empty/duplicate name. */
  createBlankPage(name: string): boolean;
```

(Task 2 adds the `removePage` signature; keeping each task's interface addition with its implementation avoids a placeholder stub.)

- [ ] **Step 4: Implement `createBlankPage`**

In `src/store/editor.ts`, inside the `create<EditorState>((set, get) => ({ ... }))` object, immediately after the `closeAll()` method, add:

```ts
  createBlankPage(name) {
    const key = baseName(name).trim();
    if (!key) return false;
    const lower = key.toLowerCase();
    if (Object.keys(get().pages).some((k) => k.toLowerCase() === lower)) return false;
    // Minimal well-formed page; name-first ordering. setName re-encodes the
    // value as a string so odd names (e.g. "123") stay strings.
    const doc = parseUiDocument("name: page\nblocks: []\n");
    new PageModel(doc).setName(key);
    set((state) => ({
      pages: { ...state.pages, [key]: doc },
      activePage: key,
      selection: [],
      version: state.version + 1,
    }));
    return true;
  },
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- test/store/page-crud.test.ts`
Expected: PASS (3 passing).

- [ ] **Step 6: Commit**

```bash
git add src/store/editor.ts test/store/page-crud.test.ts
git commit -m "$(cat <<'EOF'
Add createBlankPage store action

Creates a new empty 1920x1080 page (blocks: []), rejects empty and
case-insensitive duplicate names, makes the new page active.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Store action `removePage`

**Files:**
- Modify: `src/store/editor.ts` (add `removePage` to the `EditorState` interface and the store implementation)
- Test: `test/store/page-crud.test.ts` (extend)

**Interfaces:**
- Consumes: module-private `history` array, `historyIndex`, `pending` (all at ~lines 140-142), `set`/`get`.
- Produces: `removePage(name: string): void` — deletes the page; if it was active, moves `activePage` to a remaining page or `undefined`; purges undo-history entries for that page (keeping the undo/redo boundary correct) and discards a pending edit that targets it.

- [ ] **Step 1: Write the failing tests**

Append to `test/store/page-crud.test.ts`:

```ts
describe("removePage", () => {
  beforeEach(() => {
    localStorage.clear();
    s().closeAll();
  });

  it("reassigns activePage when the active page is removed", () => {
    s().createBlankPage("alpha");
    s().createBlankPage("beta"); // active = beta
    s().setActivePage("alpha"); // active = alpha
    s().removePage("alpha");
    expect(s().pages["alpha"]).toBeUndefined();
    expect(s().activePage).toBe("beta");
  });

  it("clears activePage when the last page is removed", () => {
    s().createBlankPage("solo");
    s().removePage("solo");
    expect(s().activePage).toBeUndefined();
    expect(Object.keys(s().pages)).toHaveLength(0);
  });

  it("purges the page's undo history so undo cannot resurrect it", () => {
    s().createBlankPage("gone");
    s().beginEdit("gone");
    new PageModel(s().pages["gone"]).addBlock("block");
    s().commitEdit();
    expect(s().canUndo()).toBe(true);

    s().removePage("gone");
    expect(s().canUndo()).toBe(false);
    s().undo(); // no-op
    expect(s().pages["gone"]).toBeUndefined();
  });

  it("leaves other pages and their history untouched", () => {
    s().createBlankPage("keep");
    s().createBlankPage("drop");
    s().beginEdit("keep");
    new PageModel(s().pages["keep"]).addBlock("text");
    s().commitEdit();

    s().removePage("drop");
    expect(s().pages["keep"]).toBeDefined();
    expect(s().canUndo()).toBe(true);
  });
});
```

Add `PageModel` to the existing import at the top of the file if it is not already imported (it is, from Task 1).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- test/store/page-crud.test.ts`
Expected: FAIL — the `removePage` stub does nothing, so e.g. `s().pages["alpha"]` is still defined.

- [ ] **Step 3: Add the interface signature and implement `removePage`**

Add to the `EditorState` interface, right after the `createBlankPage(name: string): boolean;` line from Task 1:

```ts
  /** Remove a single page from the workspace. */
  removePage(name: string): void;
```

Then, in the store object immediately after the `createBlankPage` method, add:

```ts
  removePage(name) {
    const state = get();
    if (!state.pages[name]) return;
    // Purge this page's undo entries and keep the undo/redo boundary correct:
    // entries removed from before the cursor shift the cursor back by that many.
    const removedBeforeCursor = history
      .slice(0, historyIndex)
      .filter((h) => h.pageName === name).length;
    history = history.filter((h) => h.pageName !== name);
    historyIndex -= removedBeforeCursor;
    if (pending?.pageName === name) pending = null;

    const nextPages = { ...state.pages };
    delete nextPages[name];
    const remaining = Object.keys(nextPages);
    const activePage = state.activePage === name ? remaining[0] : state.activePage;
    set({ pages: nextPages, activePage, selection: [], version: state.version + 1 });
  },
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- test/store/page-crud.test.ts`
Expected: PASS (7 passing total).

- [ ] **Step 5: Commit**

```bash
git add src/store/editor.ts test/store/page-crud.test.ts
git commit -m "$(cat <<'EOF'
Add removePage store action

Removes a single page, reassigns activePage (or clears it for the last
page), and purges that page's undo history so undo can't resurrect it.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: `NewPageDialog` component

**Files:**
- Create: `src/components/editor/NewPageDialog.tsx`
- Test: `test/ui/new-page-dialog.test.tsx`

**Interfaces:**
- Consumes: `useEditorStore` (`pages`, `createBlankPage` from Tasks 1-2); shadcn `Dialog*`, `Button`, `Input`, `Label`.
- Produces:
  - `normalizePageName(raw: string): string` — trims, turns runs of whitespace into `_`, strips anything outside `[A-Za-z0-9_-]`.
  - `NewPageDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void })` — a controlled dialog with a single name field; test ids `new-page-name` (input) and `new-page-create` (button).

- [ ] **Step 1: Write the failing test**

Create `test/ui/new-page-dialog.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NewPageDialog, normalizePageName } from "@/components/editor/NewPageDialog";
import { useEditorStore } from "@/store/editor";

describe("normalizePageName", () => {
  it("trims, replaces spaces, and strips unsafe chars", () => {
    expect(normalizePageName("  My Menu!  ")).toBe("My_Menu");
    expect(normalizePageName("a/b\\c")).toBe("abc");
    expect(normalizePageName("keep-_1")).toBe("keep-_1");
  });
});

describe("NewPageDialog", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.getState().closeAll();
  });

  it("disables Create until a valid name is entered", () => {
    render(<NewPageDialog open onOpenChange={() => {}} />);
    expect(screen.getByTestId("new-page-create")).toBeDisabled();
    fireEvent.change(screen.getByTestId("new-page-name"), { target: { value: "menu" } });
    expect(screen.getByTestId("new-page-create")).not.toBeDisabled();
  });

  it("creates the page, activates it, and closes on Create", () => {
    const onOpenChange = vi.fn();
    render(<NewPageDialog open onOpenChange={onOpenChange} />);
    fireEvent.change(screen.getByTestId("new-page-name"), { target: { value: "menu" } });
    fireEvent.click(screen.getByTestId("new-page-create"));
    expect(useEditorStore.getState().pages["menu"]).toBeDefined();
    expect(useEditorStore.getState().activePage).toBe("menu");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows an error and blocks Create for a duplicate (case-insensitive)", () => {
    useEditorStore.getState().createBlankPage("Profile");
    render(<NewPageDialog open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByTestId("new-page-name"), { target: { value: "profile" } });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByTestId("new-page-create")).toBeDisabled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/ui/new-page-dialog.test.tsx`
Expected: FAIL — cannot resolve `@/components/editor/NewPageDialog`.

- [ ] **Step 3: Implement the component**

Create `src/components/editor/NewPageDialog.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEditorStore } from "@/store/editor";

/** Normalize a user-typed page name to a safe file base name. */
export function normalizePageName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "");
}

export function NewPageDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [raw, setRaw] = useState("");
  const pages = useEditorStore((s) => s.pages);
  const createBlankPage = useEditorStore((s) => s.createBlankPage);

  const name = normalizePageName(raw);
  const duplicate =
    name.length > 0 &&
    Object.keys(pages).some((k) => k.toLowerCase() === name.toLowerCase());
  const valid = name.length > 0 && !duplicate;

  const close = (o: boolean) => {
    if (!o) setRaw("");
    onOpenChange(o);
  };

  const submit = () => {
    if (!valid) return;
    if (createBlankPage(name)) {
      setRaw("");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>New page</DialogTitle>
          <DialogDescription>
            Create an empty 1920×1080 canvas. The name is the tab label and the
            export filename.
          </DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="np-name" className="mb-1 block text-[11px] text-zinc-400">
            Page name
          </Label>
          <Input
            id="np-name"
            data-testid="new-page-name"
            autoFocus
            value={raw}
            placeholder="my_menu"
            className="h-8 px-2 text-xs"
            aria-invalid={duplicate || undefined}
            onChange={(e) => setRaw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
            }}
          />
          {duplicate && (
            <p role="alert" className="mt-1 text-[10px] leading-3 text-red-400">
              A page named “{name}” already exists.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            data-testid="new-page-create"
            disabled={!valid}
            onClick={submit}
          >
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- test/ui/new-page-dialog.test.tsx`
Expected: PASS (4 passing).

- [ ] **Step 5: Commit**

```bash
git add src/components/editor/NewPageDialog.tsx test/ui/new-page-dialog.test.tsx
git commit -m "$(cat <<'EOF'
Add NewPageDialog (name-first create dialog)

Controlled dialog: normalizes the name, blocks empty/duplicate names
(case-insensitive), creates the page and closes on Create.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: `PageTabs` component (tabs + remove + "+")

**Files:**
- Create: `src/components/editor/PageTabs.tsx`
- Test: `test/ui/page-tabs.test.tsx`

**Interfaces:**
- Consumes: `useEditorStore` (`pages`, `activePage`, `setActivePage`, `removePage`); shadcn `Dialog*`, `Button`; lucide `Plus`, `X`.
- Produces: `PageTabs({ onNewPage }: { onNewPage: () => void })` — renders the tab strip. Returns `null` when no pages exist. Test ids: `page-tab-<name>` (activate), `page-tab-remove-<name>` (open confirm), `page-tab-new` (calls `onNewPage`), `page-remove-confirm` (confirm removal).

- [ ] **Step 1: Write the failing test**

Create `test/ui/page-tabs.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PageTabs } from "@/components/editor/PageTabs";
import { useEditorStore } from "@/store/editor";

function seed() {
  const s = useEditorStore.getState();
  s.closeAll();
  s.createBlankPage("alpha");
  s.createBlankPage("beta"); // active = beta
}

describe("PageTabs", () => {
  beforeEach(() => {
    localStorage.clear();
    seed();
  });

  it("switches the active page on tab click", () => {
    render(<PageTabs onNewPage={() => {}} />);
    fireEvent.click(screen.getByTestId("page-tab-alpha"));
    expect(useEditorStore.getState().activePage).toBe("alpha");
  });

  it("the + button invokes onNewPage", () => {
    const onNewPage = vi.fn();
    render(<PageTabs onNewPage={onNewPage} />);
    fireEvent.click(screen.getByTestId("page-tab-new"));
    expect(onNewPage).toHaveBeenCalledTimes(1);
  });

  it("× asks for confirmation, then removes on confirm", () => {
    render(<PageTabs onNewPage={() => {}} />);
    fireEvent.click(screen.getByTestId("page-tab-remove-alpha"));
    fireEvent.click(screen.getByTestId("page-remove-confirm"));
    expect(useEditorStore.getState().pages["alpha"]).toBeUndefined();
  });

  it("Cancel in the confirm dialog keeps the page", () => {
    render(<PageTabs onNewPage={() => {}} />);
    fireEvent.click(screen.getByTestId("page-tab-remove-beta"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(useEditorStore.getState().pages["beta"]).toBeDefined();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/ui/page-tabs.test.tsx`
Expected: FAIL — cannot resolve `@/components/editor/PageTabs`.

- [ ] **Step 3: Implement the component**

Create `src/components/editor/PageTabs.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useEditorStore } from "@/store/editor";

export function PageTabs({ onNewPage }: { onNewPage: () => void }) {
  const pages = useEditorStore((s) => s.pages);
  const activePage = useEditorStore((s) => s.activePage);
  const setActivePage = useEditorStore((s) => s.setActivePage);
  const removePage = useEditorStore((s) => s.removePage);
  const [pageToRemove, setPageToRemove] = useState<string | null>(null);

  const pageNames = Object.keys(pages);
  if (pageNames.length === 0) return null;

  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-zinc-800 bg-[#0d0e11] px-3">
      {pageNames.map((name) => {
        const active = activePage === name;
        return (
          <div
            key={name}
            className={`group flex items-center rounded-t transition-colors ${
              active
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
            }`}
          >
            <button
              data-testid={`page-tab-${name}`}
              onClick={() => setActivePage(name)}
              className="py-1 pl-3 pr-1 text-xs"
            >
              {name}
            </button>
            <button
              data-testid={`page-tab-remove-${name}`}
              aria-label={`Remove page ${name}`}
              onClick={(e) => {
                e.stopPropagation();
                setPageToRemove(name);
              }}
              className={`mr-1 grid h-4 w-4 place-items-center rounded text-zinc-500 hover:bg-zinc-700 hover:text-zinc-100 ${
                active ? "" : "opacity-0 group-hover:opacity-100"
              }`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
      <button
        data-testid="page-tab-new"
        aria-label="New page"
        title="New page"
        onClick={onNewPage}
        className="ml-1 grid h-6 w-6 place-items-center rounded text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
      >
        <Plus className="h-4 w-4" />
      </button>

      <Dialog
        open={pageToRemove !== null}
        onOpenChange={(o) => {
          if (!o) setPageToRemove(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove page “{pageToRemove}”?</DialogTitle>
            <DialogDescription>
              This discards it from the editor. Export it first if you want to
              keep it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPageToRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              data-testid="page-remove-confirm"
              onClick={() => {
                if (pageToRemove) removePage(pageToRemove);
                setPageToRemove(null);
              }}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- test/ui/page-tabs.test.tsx`
Expected: PASS (4 passing).

- [ ] **Step 5: Commit**

```bash
git add src/components/editor/PageTabs.tsx test/ui/page-tabs.test.tsx
git commit -m "$(cat <<'EOF'
Add PageTabs: per-tab remove (with confirm) and a + button

Extracts the page-tab strip into a focused component; adds a hover ×
per tab with a confirmation dialog and a + button to create a new page.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Wire entry points into `EditorShell`

**Files:**
- Modify: `src/components/editor/EditorShell.tsx`
- Test: `test/ui/editor-shell-newpage.test.tsx`

**Interfaces:**
- Consumes: `NewPageDialog` (Task 3), `PageTabs` (Task 4), `useState`.
- Produces: header button labelled `New page`, empty-state button labelled `New blank page`, both opening the shared dialog; the inline tab strip replaced by `<PageTabs onNewPage={...} />`.

- [ ] **Step 1: Write the failing test**

Create `test/ui/editor-shell-newpage.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorShell } from "@/components/editor/EditorShell";
import { useEditorStore } from "@/store/editor";

describe("EditorShell new-page entry points", () => {
  beforeEach(() => {
    localStorage.clear();
    useEditorStore.getState().closeAll();
  });

  it("shows the empty state with a New blank page button", () => {
    render(<EditorShell />);
    expect(screen.getByText("No page loaded")).toBeInTheDocument();
    expect(screen.getByText("New blank page")).toBeInTheDocument();
  });

  it("the header New page button opens the dialog", () => {
    render(<EditorShell />);
    fireEvent.click(screen.getByRole("button", { name: "New page" }));
    expect(screen.getByTestId("new-page-name")).toBeInTheDocument();
  });

  it("the empty-state button opens the dialog too", () => {
    render(<EditorShell />);
    fireEvent.click(screen.getByText("New blank page"));
    expect(screen.getByTestId("new-page-name")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- test/ui/editor-shell-newpage.test.tsx`
Expected: FAIL — no "New blank page" button / no `new-page-name` input yet.

- [ ] **Step 3: Add imports and open-state**

In `src/components/editor/EditorShell.tsx`:

Add to the local imports (near the other `./` imports):

```tsx
import { NewPageDialog } from "./NewPageDialog";
import { PageTabs } from "./PageTabs";
```

Inside `EditorShell`, add the state (next to the other `useState` calls, ~line 55):

```tsx
  const [newPageOpen, setNewPageOpen] = useState(false);
```

- [ ] **Step 4: Add the header button**

In the header, immediately after the "Load sample UI" `<Button>` (the one that ends `{loadingSamples ? "Loading…" : "Load sample UI"}</Button>`), add:

```tsx
        <Button size="sm" variant="secondary" onClick={() => setNewPageOpen(true)}>
          New page
        </Button>
```

- [ ] **Step 5: Add the empty-state button**

In the "No page loaded" block, replace the button row:

```tsx
                <div className="flex justify-center gap-3">
                  <Button onClick={() => fileInputRef.current?.click()}>Open files…</Button>
                  <Button variant="secondary" disabled={loadingSamples} onClick={loadSamples}>
                    {loadingSamples ? "Loading…" : "Load sample UI"}
                  </Button>
                </div>
```

with:

```tsx
                <div className="flex justify-center gap-3">
                  <Button onClick={() => setNewPageOpen(true)}>New blank page</Button>
                  <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                    Open files…
                  </Button>
                  <Button variant="secondary" disabled={loadingSamples} onClick={loadSamples}>
                    {loadingSamples ? "Loading…" : "Load sample UI"}
                  </Button>
                </div>
```

- [ ] **Step 6: Replace the inline tab strip with `PageTabs`**

Delete the line `const pageNames = Object.keys(store.pages);` (~line 117).

Replace the entire `{/* Page tabs */}` block:

```tsx
      {/* Page tabs */}
      {pageNames.length > 0 && (
        <div className="flex h-9 shrink-0 items-center gap-1 border-b border-zinc-800 bg-[#0d0e11] px-3">
          {pageNames.map((name) => (
            <button
              key={name}
              onClick={() => store.setActivePage(name)}
              className={`rounded-t px-3 py-1 text-xs transition-colors ${
                store.activePage === name
                  ? "bg-zinc-800 text-zinc-100"
                  : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}
```

with:

```tsx
      {/* Page tabs */}
      <PageTabs onNewPage={() => setNewPageOpen(true)} />
```

- [ ] **Step 7: Render the dialog**

Add it as the **last child of the outer drag-and-drop `<div>`** — i.e. immediately after the closing `</div>` of the `<div className="flex min-h-0 flex-1">` workspace block and just before that outer `</div>`:

```tsx
        {page && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-zinc-800 bg-[#0d0e11]">
            {/* …unchanged… */}
          </aside>
        )}
      </div>
      <NewPageDialog open={newPageOpen} onOpenChange={setNewPageOpen} />
    </div>
  );
}
```

(The dialog renders nothing while closed, so its position only needs to be inside the component's single root element.)

- [ ] **Step 8: Run the test to verify it passes**

Run: `npm test -- test/ui/editor-shell-newpage.test.tsx`
Expected: PASS (3 passing).

- [ ] **Step 9: Commit**

```bash
git add src/components/editor/EditorShell.tsx test/ui/editor-shell-newpage.test.tsx
git commit -m "$(cat <<'EOF'
Wire New page entry points into EditorShell

Header "New page" button, empty-state "New blank page" button, and the
PageTabs "+" all open one shared NewPageDialog. Inline tab strip replaced
by <PageTabs>.

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Full verification (types, suite, lint, manual smoke)

**Files:** none (verification only)

- [ ] **Step 1: Typecheck via build**

Run: `npm run build`
Expected: Build completes with no TypeScript errors. (Remember: the test runner does not typecheck — this step is the only `tsc` gate.)

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: All tests pass — the pre-existing 363 plus the 18 new ones added here (page-crud 7, new-page-dialog 4, page-tabs 4, editor-shell-newpage 3).

- [ ] **Step 3: Lint**

Run: `npm run lint`
Expected: No errors. (In particular, confirm the removed `pageNames` variable left no unused-variable warning.)

- [ ] **Step 4: Manual smoke test**

Use the `run` (or `verify`) skill to launch `npm run dev` and, in the browser:
1. On first load (empty state) click **New blank page** → dialog appears → type `test_menu` → **Create** → an empty canvas + a `test_menu` tab appear.
2. Right-click the canvas → **New text** → a text element is added (confirms a blank page is fully editable).
3. Click the **+** in the tab strip → create `second` → the tab switches to it.
4. Hover the `second` tab → click **×** → confirm dialog → **Remove** → the tab disappears and the active page falls back to `test_menu`.
5. Try creating a page named `Test_Menu` (different case) → the duplicate error shows and **Create** is disabled.

Expected: all five behaviors work as described.

- [ ] **Step 5: Final commit (only if Steps 1-4 required any fix)**

```bash
git add -A
git commit -m "$(cat <<'EOF'
Fix verification findings for new-blank-page feature

Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Notes for the implementer

- **Icon names:** `Plus` and `X` are lucide-react icons (the codebase already imports lucide icons in `Toolbar.tsx` and `dialog.tsx`). If your lucide version exports `X` only as `XIcon`, import `{ Plus, XIcon as X }`.
- **Radix dialogs render into a portal**, so Testing Library's `screen` finds dialog content even though the JSX is nested in the tab strip. Content is not in the DOM while `open` is false — that is why the entry-point test asserts the input only after clicking.
- **`baseName` and the module-level `history`/`historyIndex`/`pending`** are already defined in `store/editor.ts`; `createBlankPage`/`removePage` live in the same module and use them directly. Do not export them.
- **Do not add page creation to the undo history** — matches "Load sample UI", which is also not undoable.
