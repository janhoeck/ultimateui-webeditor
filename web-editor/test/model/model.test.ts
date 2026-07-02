import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import {
  normalizeHexColor,
  readOpacity,
  fileOpacityToUi,
  uiOpacityToFile,
  PageModel,
} from "@/lib/model";
import { readFixture } from "../fixtures";

function loadPage(fixture: string): PageModel {
  return new PageModel(parseUiDocument(readFixture(fixture)));
}

describe("normalizeHexColor (GUS:1508 semantics)", () => {
  it("accepts bare, #, <#>, &# and decimal forms", () => {
    expect(normalizeHexColor("ffffff")).toBe("ffffff");
    expect(normalizeHexColor("#FFAA00")).toBe("ffaa00");
    expect(normalizeHexColor("<#ffb617>")).toBe("ffb617");
    expect(normalizeHexColor("&#FF0000")).toBe("ff0000");
    expect(normalizeHexColor(0)).toBe("000000");
    expect(normalizeHexColor(16729156)).toBe("ff4444");
    expect(normalizeHexColor("000000")).toBe("000000");
  });
  it("rejects invalid input", () => {
    expect(normalizeHexColor("xyz")).toBeNull();
    expect(normalizeHexColor("")).toBeNull();
    expect(normalizeHexColor("fff")).toBeNull();
  });
});

describe("opacity", () => {
  it("reads with round + clamp 0..255, default 255", () => {
    expect(readOpacity(106)).toBe(106);
    expect(readOpacity(106.4)).toBe(106);
    expect(readOpacity(300)).toBe(255);
    expect(readOpacity(-5)).toBe(0);
    expect(readOpacity(undefined)).toBe(255);
    expect(readOpacity(null)).toBe(255);
  });
  it("converts between file (0-255) and UI (0-100) scales", () => {
    expect(fileOpacityToUi(255)).toBe(100);
    expect(fileOpacityToUi(106)).toBe(42);
    expect(uiOpacityToFile(100)).toBe(255);
    expect(uiOpacityToFile(42)).toBe(107);
  });
});

describe("PageModel reading real fixtures", () => {
  it("reads page name and block list", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    expect(page.name()).toBe("profile");
    expect(page.blocks().length).toBe(28);
  });

  it("reads a rounded block's fields with proper types", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    const b = page.blocks()[0];
    expect(b.type()).toBe("rounded");
    expect(b.id()).toBe("block");
    expect(b.layer()).toBe(-19);
    expect(b.opacity()).toBe(106);
    expect(b.colorHex()).toBe("000000");
    expect(b.x()).toBe(94);
    expect(b.y()).toBe(209);
    expect(b.width()).toBe(463);
    expect(b.height()).toBe(748);
    expect(b.rotation()).toBe(0);
  });

  it("keeps expression fields raw but resolves them numerically", () => {
    const page = loadPage("examples/stats_level.yml");
    const bar = page.blocks()[2];
    expect(bar.widthRaw()).toBe("(660/100)*36");
    expect(bar.width()).toBeCloseTo(237.6, 10);
    const rtp = loadPage("examples/Profile/pages/profile_rtp.yml").blocks()[0];
    expect(rtp.yRaw()).toBe("548.0-65");
    expect(rtp.y()).toBe(483);
  });

  it("supports flat keys and alias fallbacks (depth->layer, scale.width->width)", () => {
    const page = loadPage("jar-extract/pages/editor_menu.yml");
    const bg = page.blocks()[0];
    expect(bg.x()).toBe(-960); // raw "-1920/2"
    expect(bg.xRaw()).toBe("-1920/2");
    expect(bg.width()).toBe(3840); // raw "1920*2"
  });

  it("resolves unknown types to block and image stays compact", () => {
    const profile = loadPage("examples/Profile/pages/profile.yml");
    const img = profile.blocks()[1];
    expect(img.type()).toBe("image");
    expect(img.imageName()).toBe("crafting");
    const item = profile.blocks().find((b) => b.itemToken() !== undefined);
    expect(item?.itemToken()).toBe("PLAYER_HEAD:%player%");
  });

  it("reads children recursively with types", () => {
    const page = loadPage("examples/transition.yml");
    const root = page.blocks()[0];
    const children = root.children();
    expect(children.length).toBe(1);
    expect(children[0].colorHex()).toBe("e99718");
    expect(children[0].x()).toBe(-162);
  });

  it("reads HUD alignment and text fields", () => {
    const page = loadPage("examples/stats_scoreboard.yml");
    const block = page.blocks()[0];
    expect(block.hudAligned()).toBe("right");
    const text = page.blocks()[1];
    expect(text.text()).toContain("ᴜʟᴛɪᴍᴀᴛᴇ ᴜɪ");
    expect(text.textAlign()).toBe("center");
  });
});

describe("PageModel editing", () => {
  it("edits a nested numeric field in place (minimal diff, float style kept)", () => {
    const src = readFixture("examples/Profile/pages/profile.yml");
    const doc = parseUiDocument(src);
    const page = new PageModel(doc);
    page.blocks()[0].setX(120);
    const out = serializeUiDocument(doc);
    const changed = out
      .split("\r\n")
      .filter((line, i) => src.split("\r\n")[i] !== line);
    expect(changed).toEqual(["    x: 120.0"]);
  });

  it("writes to the alias the file actually uses (flat x stays flat)", () => {
    const doc = parseUiDocument("blocks:\n- type: block\n  x: 5\n  y: 6\n");
    const page = new PageModel(doc);
    page.blocks()[0].setX(-500);
    const out = serializeUiDocument(doc);
    expect(out).toContain("  x: -500.0");
    expect(out).not.toContain("position:");
  });

  it("creates the canonical nested path when the field is absent", () => {
    const doc = parseUiDocument("name: t\nblocks:\n- type: block\n");
    const page = new PageModel(doc);
    page.blocks()[0].setX(10);
    page.blocks()[0].setY(20);
    const out = serializeUiDocument(doc);
    expect(out).toContain("- type: block\n  position:\n    x: 10.0\n    y: 20.0\n");
  });

  it("round-trips an opacity edit via the UI scale", () => {
    const src = readFixture("examples/Profile/pages/profile.yml");
    const doc = parseUiDocument(src);
    const page = new PageModel(doc);
    const b = page.blocks()[0];
    b.setOpacity(uiOpacityToFile(50));
    const out = serializeUiDocument(doc);
    expect(out).toContain("  opacity: 128");
    // everything else unchanged
    const diff = out
      .split("\r\n")
      .filter((line, i) => src.split("\r\n")[i] !== line);
    expect(diff).toEqual(["  opacity: 128"]);
  });

  it("adds and removes blocks", () => {
    const doc = parseUiDocument("name: t\nblocks: []\n");
    const page = new PageModel(doc);
    const b = page.addBlock("text");
    b.setText("Hello");
    expect(page.blocks().length).toBe(1);
    expect(serializeUiDocument(doc)).toContain("- type: text");
    page.removeBlock(0);
    expect(page.blocks().length).toBe(0);
  });
});
