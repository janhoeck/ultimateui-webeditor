import { describe, it, expect } from "vitest";
import { parseUiDocument, serializeUiDocument } from "@/lib/uiyaml";
import { EffectModel } from "@/lib/model";
import { readFixture } from "../fixtures";

describe("EffectModel", () => {
  it("reads a scale effect", () => {
    const doc = parseUiDocument(readFixture("examples/Profile/effects/profile_transform.yml"));
    const fx = new EffectModel(doc);
    expect(fx.id()).toBe("profile_transform");
    expect(fx.displayName()).toBe("Profile Transform");
    expect(fx.type()).toBe("scale");
    expect(fx.durationMs()).toBe(250);
    expect(fx.interpolation()).toBe("ease-out");
    expect(fx.scaleX()).toBe("2%");
    expect(fx.moveX()).toBe(1);
    expect(fx.closeReversed()).toBe(false);
  });

  it("reads a move effect with start offsets", () => {
    const doc = parseUiDocument(readFixture("examples/Profile/effects/profile_animation.yml"));
    const fx = new EffectModel(doc);
    expect(fx.type()).toBe("move");
    expect(fx.moveX()).toBe(600);
    expect(fx.startX()).toBe(-600);
    expect(fx.closeReversed()).toBe(true);
  });

  it("edits fields with minimal diff", () => {
    const src = readFixture("examples/Profile/effects/profile_transform.yml");
    const doc = parseUiDocument(src);
    const fx = new EffectModel(doc);
    fx.setDurationMs(500);
    const out = serializeUiDocument(doc);
    const changed = out
      .split("\r\n")
      .filter((line, i) => src.split("\r\n")[i] !== line);
    expect(changed).toEqual(["duration-ms: 500"]);
  });

  it("creates a new effect file", () => {
    const fx = EffectModel.create("my_fx", "My Effect", "move");
    fx.setMoveX(100);
    fx.setDurationMs(300);
    const out = serializeUiDocument(fx.doc);
    expect(out).toContain("id: my_fx");
    expect(out).toContain("type: move");
    expect(out).toContain("duration-ms: 300");
  });
});
