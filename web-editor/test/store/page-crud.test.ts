// @vitest-environment jsdom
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
