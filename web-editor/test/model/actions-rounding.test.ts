import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import {
  PageModel,
  readActions,
  writeActions,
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
