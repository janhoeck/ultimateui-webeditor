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
