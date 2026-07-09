# New blank page (create / remove) — design

**Date:** 2026-07-09
**Status:** Approved (interactive brainstorming), ready to implement

## Goal

Let the user create a **completely new, empty canvas** from scratch. Today a
page can only enter the editor via "Load sample UI" (the bundled examples),
"Open files…", or drag & drop — there is no way to start a blank page. Because
creating pages implies also being able to discard a mistyped one, this feature
also adds **removing a single page** (today only "Close all" exists, which wipes
everything).

Once a blank page exists, the user populates it with the existing
right-click → **New block / rounded / text / item** context menu. Nothing about
element creation changes.

## Decisions (all user-approved)

- **Create flow:** a small dialog asks for a **name** up front (not
  instant-create + rename). The name is the page's store key = tab label =
  export filename, so fixing it at creation avoids ever needing a separate
  page-rename feature.
- **Dialog scope:** a single **name** field. The canvas always starts at the
  default **1920×1080** (screen size stays editable later in "Page settings…").
  No screen fields in the dialog.
- **Blank content:** a minimal well-formed page (`blocks: []`), no starter
  elements.
- **Remove page:** included. A per-tab **×** with a confirmation dialog.
- **No YAML-core changes.** The blank page is built through the normal
  parse/emit path; the lossless byte-preserving guarantees are untouched.

## UI

### Entry points (three surfaces, one shared dialog)

1. **Header button "New page"** — next to "Load sample UI". Always visible
   (the header renders even with no page loaded).
2. **"+" tab** — appended to the page-tab strip (only shown when ≥1 page
   exists, matching the strip's existing visibility rule).
3. **Empty state** ("No page loaded") — a third button **"New blank page"**
   beside "Open files…" / "Load sample UI".

The dialog is **controlled** — open state lives in `EditorShell`; all three
triggers set it open, so there is exactly one dialog instance.

### New-page dialog (`NewPageDialog.tsx`)

- One text input, **"Page name"**, autofocused.
- **Normalization** (as entered / on submit): trim; spaces → `_`; strip
  anything not `[A-Za-z0-9_-]`.
- **Validation:**
  - Empty after normalization → "Create" disabled.
  - **Duplicate** name → inline error "A page with this name already exists",
    "Create" disabled, no overwrite. Duplicate check is **case-insensitive**
    (Windows filesystems treat `Profile` / `profile` as the same file on
    export).
- **Keys:** Enter = Create (when valid), Escape = Cancel.
- On Create: call `store.createBlankPage(name)`, close the dialog. The new
  page becomes active and its tab appears.

### Remove-page control

- A small **×** button on each page tab (revealed on hover; always shown on the
  active tab). It must not trigger tab activation (stop propagation).
- Clicking × opens a **confirmation dialog** (controlled state
  `pageToRemove` in `EditorShell`): title "Remove page 'x'?", body "This
  discards it from the editor. Export it first if you want to keep it.",
  buttons **Cancel** / **Remove**. Confirming calls `store.removePage(name)`.
- Rationale for the confirm: a page lives only in memory + the localStorage
  autosave until exported, so removal is destructive.

## Store logic (`store/editor.ts`)

### `createBlankPage(name: string): boolean`

- `key = baseName(name)`.
- **Collision guard:** if any existing `pages` key matches `key`
  case-insensitively, return `false` (dialog shows the duplicate error). This
  is why we do NOT reuse `openYamlFile` here — that path intentionally
  *overwrites* on re-import.
- Build a minimal document: `parseUiDocument("blocks: []\n")`, then set its
  `name:` to `key` via `PageModel.setName` so the page's internal name matches
  its filename initially.
- `set`: add to `pages`, `activePage = key`, `selection = []`, `version++`.
- Return `true`.

### `removePage(name: string): void`

- Delete `name` from `pages`. Images are shared across pages and are left
  untouched.
- If `activePage === name`: set `activePage` to the first remaining page key,
  or `undefined` when none remain (→ empty state returns).
- **Undo history:** drop every `history` entry whose `pageName === name` and
  clamp `historyIndex` to the new length; if a `pending` edit targets `name`,
  discard it. This prevents undo/redo from resurrecting or mutating a removed
  page.
- `selection = []`, `version++`.

Both methods go through the normal autosave subscription, so create/remove are
persisted like any other mutation.

## Testing

- **`test/store/` (new, e.g. `page-crud.test.tsx` or extend an existing store
  test):**
  - `createBlankPage` adds the page, sets it active, starts with zero blocks.
  - Duplicate name (exact and different-case) returns `false` and leaves the
    existing page untouched.
  - `removePage` removes the page; when it was active, `activePage` moves to a
    remaining page; removing the last page sets `activePage = undefined`.
  - `removePage` purges history entries for that page so a following `undo()`
    does not recreate it.
- **`test/ui/new-page-dialog.test.tsx` (new):**
  - "Create" disabled on empty name; enabled on a valid name.
  - Creating a valid name adds a tab and makes it active.
  - Duplicate name shows the inline error and keeps "Create" disabled.
- **`test/ui/` remove flow (same file or a sibling):**
  - Clicking a tab's × opens the confirm dialog; **Remove** drops the tab;
    **Cancel** keeps it.

## Out of scope (possible later)

- Renaming an existing page (not needed — name is chosen at creation).
- Duplicating an existing page as a starting point.
- Page templates / starter layouts.
- Screen-size fields in the create dialog (use "Page settings…" after
  creation).
