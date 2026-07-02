import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import {
  PageModel,
  readActions,
  writeActions,
  addAction,
  moveAction,
  removeAction,
  updateActionType,
  updateActionValue,
  normalizeActionType,
  ACTION_TYPES,
  applyRoundingPreset,
  readRoundingPreset,
} from "@/lib/model";
import { readFixture } from "../fixtures";

function profileBlock(index: number) {
  const doc = parseUiDocument(readFixture("examples/Profile/pages/profile.yml"));
  return { doc, block: new PageModel(doc).blocks()[index] };
}

describe("actions model", () => {
  it("reads a block's actions", () => {
    const { block } = profileBlock(7); // img_world with redirect action
    expect(readActions(block)).toEqual([
      { type: "redirect", value: "profile_rtp" },
    ]);
  });

  it("normalizes action type aliases like the plugin", () => {
    expect(normalizeActionType("playsound")).toBe("sound");
    expect(normalizeActionType("tp")).toBe("teleport");
    expect(normalizeActionType("server")).toBe("console");
    expect(normalizeActionType("console_command")).toBe("console");
    expect(normalizeActionType("whatever")).toBe("command");
    expect(normalizeActionType("redirect")).toBe("redirect");
  });

  it("exposes all 9 canonical action types", () => {
    expect(ACTION_TYPES).toEqual([
      "command",
      "console",
      "message",
      "redirect",
      "teleport",
      "sound",
      "delay",
      "close",
      "animation",
    ]);
  });

  it("writes actions in the editor's format (value duplicated into name)", () => {
    const { doc, block } = profileBlock(0);
    writeActions(block, [
      { type: "command", value: "spawn" },
      { type: "close", value: "Close" },
    ]);
    const out = serializeUiDocument(doc);
    expect(out).toContain(
      "  actions:\r\n  - type: command\r\n    value: spawn\r\n    name: spawn\r\n  - type: close\r\n    value: Close\r\n    name: Close",
    );
  });

  it("removes the actions key when the list is emptied", () => {
    const { block } = profileBlock(7);
    writeActions(block, []);
    expect(block.section("actions")).toBeUndefined();
    expect(readActions(block)).toEqual([]);
  });
});

describe("QA-B2: in-place action edits preserve untouched data", () => {
  const SRC = [
    "blocks:",
    "- type: block",
    "  actions:",
    "  - type: playsound",
    "    data: entity.player.levelup 1,2",
    "    custom-key: keep-me",
    "  - type: redirect",
    "    value: shop",
    "    name: shop",
    "  - type: message",
    "    name: hello there",
    "",
  ].join("\n");

  function load() {
    const doc = parseUiDocument(SRC);
    return { doc, block: new PageModel(doc).blocks()[0] };
  }

  it("reads the alias/data forms", () => {
    const { block } = load();
    expect(readActions(block)).toEqual([
      { type: "sound", value: "entity.player.levelup 1,2" },
      { type: "redirect", value: "shop" },
      { type: "message", value: "hello there" },
    ]);
  });

  it("editing one value leaves every other action byte-identical", () => {
    const { doc, block } = load();
    updateActionValue(block, 1, "profile");
    const out = serializeUiDocument(doc);
    // untouched: alias type, unknown keys
    expect(out).toContain("  - type: playsound\n    data: entity.player.levelup 1,2\n    custom-key: keep-me\n");
    // edited action keeps name in sync (was a duplicate)
    expect(out).toContain("  - type: redirect\n    value: profile\n    name: profile\n");
    // name-only action untouched
    expect(out).toContain("  - type: message\n    name: hello there\n");
  });

  it("editing a name-only action writes to name, not a new value key", () => {
    const { doc, block } = load();
    updateActionValue(block, 2, "welcome!");
    const out = serializeUiDocument(doc);
    expect(out).toContain("  - type: message\n    name: welcome!\n");
    expect(readActions(block)[2].value).toBe("welcome!");
  });

  it("selecting the type an alias already normalizes to is a no-op", () => {
    const { doc, block } = load();
    const before = serializeUiDocument(doc);
    updateActionType(block, 0, "sound"); // playsound == sound
    expect(serializeUiDocument(doc)).toBe(before);
  });

  it("changing the type rewrites only the type key", () => {
    const { doc, block } = load();
    updateActionType(block, 0, "command");
    const out = serializeUiDocument(doc);
    expect(out).toContain("  - type: command\n    data: entity.player.levelup 1,2\n    custom-key: keep-me\n");
  });

  it("move and remove splice the original nodes", () => {
    const { doc, block } = load();
    moveAction(block, 0, 1);
    let out = serializeUiDocument(doc);
    expect(out.indexOf("redirect")).toBeLessThan(out.indexOf("playsound"));
    expect(out).toContain("custom-key: keep-me");
    removeAction(block, 1); // the playsound action
    out = serializeUiDocument(doc);
    expect(out).not.toContain("playsound");
    expect(readActions(block).length).toBe(2);
  });

  it("addAction appends a triple without touching existing items", () => {
    const { doc, block } = load();
    addAction(block, { type: "close", value: "" });
    const out = serializeUiDocument(doc);
    expect(out).toContain("  - type: playsound\n    data: entity.player.levelup 1,2\n    custom-key: keep-me\n");
    expect(out).toContain("  - type: close\n    value: ''\n    name: ''\n");
  });

  it("removing the last action removes the actions key", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n  actions:\n  - type: close\n    value: x\n");
    const block = new PageModel(doc).blocks()[0];
    removeAction(block, 0);
    expect(block.section("actions")).toBeUndefined();
  });
});

describe("rounding presets", () => {
  it("reads the preset from corner glyphs", () => {
    const { block } = profileBlock(0);
    expect(readRoundingPreset(block)).toBe("regular"); // U+EF60 corners
  });

  it("applies a preset rewriting corner glyphs with the body color", () => {
    const { doc, block } = profileBlock(0);
    applyRoundingPreset(block, "large");
    const out = serializeUiDocument(doc);
    expect(out).toContain(`      tl: <#000000>${String.fromCharCode(0xef6c)}`);
    expect(out).toContain(`      tr: <#000000>${String.fromCharCode(0xef6d)}`);
    expect(out).toContain(`      br: <#000000>${String.fromCharCode(0xef6e)}`);
    expect(out).toContain(`      bl: <#000000>${String.fromCharCode(0xef6f)}`);
    expect(readRoundingPreset(block)).toBe("large");
  });

  it("none removes the rounding section", () => {
    const { block } = profileBlock(0);
    applyRoundingPreset(block, "none");
    expect(block.section("rounding")).toBeUndefined();
    expect(readRoundingPreset(block)).toBe("none");
  });
});
