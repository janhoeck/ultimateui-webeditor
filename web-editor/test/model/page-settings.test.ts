import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { PageModel, collectPlaceholders } from "@/lib/model";
import { readFixture } from "../fixtures";

describe("page settings props", () => {
  it("edits command/permission with minimal diff", () => {
    const src = readFixture("examples/Profile/pages/profile.yml");
    const doc = parseUiDocument(src);
    const page = new PageModel(doc);
    page.setStringProp("permission", "vip.profile");
    const out = serializeUiDocument(doc);
    const changedLines = out
      .split("\r\n")
      .filter((line) => !src.split("\r\n").includes(line));
    expect(changedLines).toEqual(["permission: vip.profile"]);
  });

  it("removes keys and prunes empty parents", () => {
    const doc = parseUiDocument(
      "name: t\nanimation:\n  open:\n    effect: fx\nblocks: []\n",
    );
    const page = new PageModel(doc);
    page.setStringProp("animation.open.effect", "");
    expect(serializeUiDocument(doc)).toBe("name: t\nblocks: []\n");
  });

  it("writes nested bool/number settings with defaults removal", () => {
    const doc = parseUiDocument("name: t\nblocks: []\n");
    const page = new PageModel(doc);
    page.setBoolProp("behavior.keep-open", true);
    page.setNumberProp("screen.width", 2560);
    let out = serializeUiDocument(doc);
    expect(out).toContain("behavior:\n  keep-open: true");
    expect(out).toContain("screen:\n  width: 2560");
    page.setBoolProp("behavior.keep-open", false);
    page.setNumberProp("screen.width", undefined);
    out = serializeUiDocument(doc);
    expect(out).toBe("name: t\nblocks: []\n");
  });
});

describe("collectPlaceholders", () => {
  it("finds placeholders across a page incl. constraint forms", () => {
    const doc = parseUiDocument(readFixture("examples/stats_scoreboard.yml"));
    const found = collectPlaceholders(doc.root);
    expect(found.has("player_name")).toBe(true);
    expect(found.has("server_online")).toBe(true);
  });
});
