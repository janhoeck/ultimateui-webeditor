import { describe, it, expect } from "vitest";
import { parseMcText } from "@/lib/text";

describe("parseMcText", () => {
  it("parses plain text", () => {
    expect(parseMcText("Crafting")).toEqual([{ text: "Crafting" }]);
  });

  it("parses font + solid color + legacy bold (scoreboard title)", () => {
    const spans = parseMcText("<font:default><#ffb617>&lᴜʟᴛɪᴍᴀᴛᴇ ᴜɪ");
    expect(spans).toEqual([
      { text: "ᴜʟᴛɪᴍᴀᴛᴇ ᴜɪ", font: "default", color: "ffb617", bold: true },
    ]);
  });

  it("parses legacy color codes", () => {
    expect(parseMcText("&7Lvl 10")).toEqual([{ text: "Lvl 10", color: "aaaaaa" }]);
    expect(parseMcText("&aᴡᴡᴡ.ᴇxᴀᴍᴘʟᴇ.ᴄᴏᴍ")).toEqual([
      { text: "ᴡᴡᴡ.ᴇxᴀᴍᴘʟᴇ.ᴄᴏᴍ", color: "55ff55" },
    ]);
  });

  it("parses gradients", () => {
    expect(parseMcText("<#33ff3d>Hello</#5ea9ff>")).toEqual([
      { text: "Hello", color: "33ff3d", gradientTo: "5ea9ff" },
    ]);
  });

  it("keeps placeholders raw and switches colors mid-string", () => {
    const spans = parseMcText(
      "<font:default><#24ff2b>☄ &fᴘʟᴀʏᴇʀ: <#24ff2b>%player_name%",
    );
    expect(spans).toEqual([
      { text: "☄ ", font: "default", color: "24ff2b" },
      { text: "ᴘʟᴀʏᴇʀ: ", font: "default", color: "ffffff" },
      { text: "%player_name%", font: "default", color: "24ff2b" },
    ]);
  });

  it("keeps private-use glyph characters", () => {
    const spans = parseMcText("<#c4e4ff>25000");
    expect(spans).toEqual([
      { text: "" },
      { text: "25000", color: "c4e4ff" },
    ]);
  });

  it("resets formatting with &r and </reset>", () => {
    expect(parseMcText("<#ff0000>&lA&rB")).toEqual([
      { text: "A", color: "ff0000", bold: true },
      { text: "B" },
    ]);
    expect(parseMcText("<#ff0000>A</reset>B")).toEqual([
      { text: "A", color: "ff0000" },
      { text: "B" },
    ]);
  });

  it("captures tooltip and link metadata without rendering the tags", () => {
    const spans = parseMcText("<tooltip:Click!><link:https://x.dev>Open</link>");
    expect(spans[0].text).toBe("Open");
    expect(spans[0].tooltip).toBe("Click!");
    expect(spans[0].link).toBe("https://x.dev");
  });

  it("passes unknown tags through as literal text", () => {
    expect(parseMcText("a <b> c")).toEqual([{ text: "a <b> c" }]);
  });
});

describe("QA-C8: parser gaps", () => {
  it("supports </font> as a close tag restoring the default font", () => {
    expect(parseMcText("<font:editor>A</font>B")).toEqual([
      { text: "A", font: "editor" },
      { text: "B" },
    ]);
  });

  it("tags are case-insensitive like MiniMessage", () => {
    expect(parseMcText("<FONT:editor>A<Reset>B")).toEqual([
      { text: "A", font: "editor" },
      { text: "B" },
    ]);
  });

  it("parses BungeeCord &x hex chains", () => {
    expect(parseMcText("&x&f&f&5&5&f&fHi")).toEqual([
      { text: "Hi", color: "ff55ff" },
    ]);
  });
});

describe("QA-C4: stray gradient close tags", () => {
  it("a second close tag never repaints the finished gradient", () => {
    const spans = parseMcText("<#ff0000>A</#00ff00>B</#0000ff>");
    expect(spans[0]).toEqual({ text: "A", color: "ff0000", gradientTo: "00ff00" });
    // span B keeps the gradient end color; the stray closer is ignored
    expect(spans[1].text).toBe("B");
    expect(spans[1].color).toBe("00ff00");
    expect(spans[1].gradientTo).toBeUndefined();
  });

  it("a close tag with no opener leaves legacy-colored spans untouched", () => {
    const spans = parseMcText("&cHello</#0000ff>World");
    expect(spans[0]).toEqual({ text: "Hello", color: "ff5555" });
    expect(spans[1]).toEqual({ text: "World", color: "ff5555" });
    expect(spans.some((sp) => sp.gradientTo)).toBe(false);
  });
});
