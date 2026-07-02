import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { importWorkspaceZip, exportWorkspaceZip } from "@/lib/workspace";
import { readFixture } from "../fixtures";

const PROFILE = readFixture("examples/Profile/pages/profile.yml");
const RTP = readFixture("examples/Profile/pages/profile_rtp.yml");
const FX = readFixture("examples/Profile/effects/profile_transform.yml");
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

async function buildZip(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file("pages/profile.yml", PROFILE);
  zip.file("pages/profile_rtp.yml", RTP);
  zip.file("effects/profile_transform.yml", FX);
  zip.file("images/crafting.png", PNG);
  zip.file("components/example.yml", "params:\n  example: hi\nblocks: []\n");
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("workspace zip import/export", () => {
  it("imports the contents/ layout", async () => {
    const ws = await importWorkspaceZip(await buildZip());
    expect(Object.keys(ws.pages).sort()).toEqual(["profile", "profile_rtp"]);
    expect(ws.pages["profile"]).toBe(PROFILE);
    expect(Object.keys(ws.effects)).toEqual(["profile_transform"]);
    expect(Object.keys(ws.components)).toEqual(["example"]);
    expect(Object.keys(ws.images)).toEqual(["crafting"]);
    expect(new Uint8Array(ws.images["crafting"])).toEqual(PNG);
  });

  it("tolerates a wrapping folder (Profile/pages/...)", async () => {
    const zip = new JSZip();
    zip.file("Profile/pages/profile.yml", PROFILE);
    zip.file("Profile/images/crafting.png", PNG);
    const ws = await importWorkspaceZip(await zip.generateAsync({ type: "arraybuffer" }));
    expect(Object.keys(ws.pages)).toEqual(["profile"]);
    expect(Object.keys(ws.images)).toEqual(["crafting"]);
  });

  it("QA-A4: filters __MACOSX and dot-file junk entries", async () => {
    const zip = new JSZip();
    zip.file("pages/profile.yml", PROFILE);
    zip.file("__MACOSX/pages/._profile.yml", "junk");
    zip.file("pages/.DS_Store", "junk");
    zip.file(".hidden/pages/sneaky.yml", "name: sneaky\n");
    const ws = await importWorkspaceZip(await zip.generateAsync({ type: "arraybuffer" }));
    expect(Object.keys(ws.pages)).toEqual(["profile"]);
    expect(ws.errors).toEqual([]);
  });

  it("round-trips through export byte-identically for yaml", async () => {
    const ws = await importWorkspaceZip(await buildZip());
    const out = await exportWorkspaceZip(ws);
    const zip = await JSZip.loadAsync(out);
    expect(await zip.file("pages/profile.yml")!.async("string")).toBe(PROFILE);
    expect(await zip.file("effects/profile_transform.yml")!.async("string")).toBe(FX);
    expect(
      new Uint8Array(await zip.file("images/crafting.png")!.async("arraybuffer")),
    ).toEqual(PNG);
    expect(zip.file("components/example.yml")).not.toBeNull();
  });
});
