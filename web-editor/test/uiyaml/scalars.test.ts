import { describe, it, expect } from "vitest";
import {
  classifyPlainScalar,
  formatFloat,
  formatScalarValue,
  formatString,
  plainAllowed,
} from "@/lib/uiyaml";

describe("classifyPlainScalar (SnakeYAML 1.1 rules)", () => {
  it("resolves ints", () => {
    expect(classifyPlainScalar("106")).toEqual({ kind: "int", value: 106 });
    expect(classifyPlainScalar("0")).toEqual({ kind: "int", value: 0 });
    expect(classifyPlainScalar("-42")).toEqual({ kind: "int", value: -42 });
  });

  it("resolves octal-looking digit strings as ints (SnakeYAML quirk)", () => {
    // "000000" is octal 0 in YAML 1.1 — which is exactly why the plugin's
    // emitter quotes hex colors like '000000'.
    expect(classifyPlainScalar("000000")).toEqual({ kind: "int", value: 0 });
    expect(classifyPlainScalar("0755")).toEqual({ kind: "int", value: 493 });
  });

  it("keeps digit strings with 8/9 after leading zero as strings", () => {
    // Not valid octal, not decimal (leading zero) => string in YAML 1.1.
    // (YAML 1.2 parsers would corrupt this to the int 80808.)
    expect(classifyPlainScalar("080808")).toEqual({ kind: "str", value: "080808" });
  });

  it("resolves floats", () => {
    expect(classifyPlainScalar("-19.0")).toEqual({ kind: "float", value: -19 });
    expect(classifyPlainScalar("128.57142857142856")).toEqual({
      kind: "float",
      value: 128.57142857142856,
    });
    expect(classifyPlainScalar("548.0")).toEqual({ kind: "float", value: 548 });
  });

  it("resolves 1.1 booleans incl. on/off/yes/no", () => {
    expect(classifyPlainScalar("true")).toEqual({ kind: "bool", value: true });
    expect(classifyPlainScalar("on")).toEqual({ kind: "bool", value: true });
    expect(classifyPlainScalar("No")).toEqual({ kind: "bool", value: false });
  });

  it("does NOT treat single y/n as bool (matches SnakeYAML, not YAML 1.1 spec)", () => {
    expect(classifyPlainScalar("y")).toEqual({ kind: "str", value: "y" });
    expect(classifyPlainScalar("n")).toEqual({ kind: "str", value: "n" });
  });

  it("resolves null forms", () => {
    expect(classifyPlainScalar("")).toEqual({ kind: "null", value: null });
    expect(classifyPlainScalar("~")).toEqual({ kind: "null", value: null });
    expect(classifyPlainScalar("null")).toEqual({ kind: "null", value: null });
  });

  it("keeps expressions and placeholders as strings", () => {
    expect(classifyPlainScalar("548.0-65").kind).toBe("str");
    expect(classifyPlainScalar("(660/100)*36").kind).toBe("str");
    expect(classifyPlainScalar("1920/2").kind).toBe("str");
    expect(classifyPlainScalar("-1920/2").kind).toBe("str");
    expect(classifyPlainScalar("52-20").kind).toBe("str");
    expect(classifyPlainScalar("(660/100)*%player_level_percent%").kind).toBe("str");
  });
});

describe("float formatting (Java Double.toString compatibility)", () => {
  it("appends .0 to integer-valued floats", () => {
    expect(formatFloat(94)).toBe("94.0");
    expect(formatFloat(-19)).toBe("-19.0");
    expect(formatFloat(0)).toBe("0.0");
  });
  it("keeps fractional digits exactly", () => {
    expect(formatFloat(128.57142857142856)).toBe("128.57142857142856");
    expect(formatFloat(201.09336880956417)).toBe("201.09336880956417");
    expect(formatFloat(405.5)).toBe("405.5");
  });
  it("QA-G3: exponent-range floats stay floats on reload (dot in mantissa)", () => {
    expect(formatFloat(1e21)).toBe("1.0E21");
    expect(formatFloat(1e-7)).toBe("1.0E-7");
    expect(formatFloat(-1.5e-9)).toBe("-1.5E-9");
    expect(formatFloat(1.25e22)).toBe("1.25E22");
    // must re-resolve as float, not string
    expect(classifyPlainScalar(formatFloat(1e21))).toEqual({ kind: "float", value: 1e21 });
    expect(classifyPlainScalar(formatFloat(1e-7))).toEqual({ kind: "float", value: 1e-7 });
  });
  it("QA-G3: negative zero emits as a float token", () => {
    expect(formatFloat(-0)).toBe("-0.0");
    expect(classifyPlainScalar("-0.0").kind).toBe("float");
  });
  it("QA-G3: huge integers avoid exponent notation", () => {
    expect(formatScalarValue("int", 1e21)).toBe("1000000000000000000000");
    expect(classifyPlainScalar("1000000000000000000000").kind).toBe("int");
  });
});

describe("string quoting (SnakeYAML emitter rules)", () => {
  it("quotes strings that would re-resolve as other types", () => {
    expect(formatString("000000")).toBe("'000000'");
    expect(formatString("106")).toBe("'106'");
    expect(formatString("1.5")).toBe("'1.5'");
    expect(formatString("true")).toBe("'true'");
    expect(formatString("on")).toBe("'on'");
    expect(formatString("null")).toBe("'null'");
    expect(formatString("")).toBe("''");
  });

  it("leaves normal hex colors and identifiers plain", () => {
    expect(formatString("9c9c9c")).toBe("9c9c9c");
    expect(formatString("ffffff")).toBe("ffffff");
    expect(formatString("080808")).toBe("080808");
    expect(formatString("profile_rtp")).toBe("profile_rtp");
  });

  it("quotes leading indicators (%, &) as in the fixtures", () => {
    expect(formatString("%player%")).toBe("'%player%'");
    expect(formatString("&7Lvl 10")).toBe("'&7Lvl 10'");
    expect(formatString("&f100/500")).toBe("'&f100/500'");
  });

  it("quotes strings containing '#' after a space or ': '", () => {
    expect(formatString("Block #1")).toBe("'Block #1'");
    expect(formatString("a: b")).toBe("'a: b'");
    expect(formatString("ends with colon:")).toBe("'ends with colon:'");
  });

  it("keeps MiniMessage-ish text plain when safe", () => {
    expect(formatString("<font:default>Crafting")).toBe("<font:default>Crafting");
    expect(formatString("<#5aa6ff>")).toBe("<#5aa6ff>");
    expect(formatString("PLAYER_HEAD:%player%")).toBe("PLAYER_HEAD:%player%");
  });

  it("allows flow indicators mid-string in block context", () => {
    expect(plainAllowed("a[b]c{d},e")).toBe(true);
    expect(formatString("time [10:22:33]")).toBe("time [10:22:33]");
  });

  it("keeps private-use glyphs and unicode plain", () => {
    expect(formatString("")).toBe("");
    expect(formatString("<#000000>")).toBe("<#000000>");
    expect(formatString("ᴜʟᴛɪᴍᴀᴛᴇ")).toBe(
      "ᴜʟᴛɪᴍᴀᴛᴇ",
    );
  });

  it("escapes singles inside single quotes", () => {
    expect(formatString("it's #tagged")).toBe("'it''s #tagged'");
  });
});

describe("formatScalarValue", () => {
  it("formats by kind", () => {
    expect(formatScalarValue("int", 255)).toBe("255");
    expect(formatScalarValue("float", 1)).toBe("1.0");
    expect(formatScalarValue("bool", true)).toBe("true");
    expect(formatScalarValue("null", null)).toBe("null");
    expect(formatScalarValue("str", "hello")).toBe("hello");
  });
});
