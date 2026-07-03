// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { parseUiDocument } from "@/lib/uiyaml";
import { PageModel } from "@/lib/model";
import { PageCanvas } from "@/components/editor/PageCanvas";
import { readFixture } from "../fixtures";

function loadPage(fixture: string): PageModel {
  return new PageModel(parseUiDocument(readFixture(fixture)));
}

describe("PageCanvas", () => {
  it("renders the virtual screen at 1920x1080 with all profile elements", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    render(<PageCanvas page={page} images={{}} mode="gui" />);
    const canvas = screen.getByTestId("page-canvas");
    expect(canvas.style.width).toBe("1920px");
    expect(canvas.style.height).toBe("1080px");
    expect(canvas.querySelectorAll("[data-block-key]").length).toBe(28);
  });

  it("shows the cursor overlay in GUI mode only", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    const { rerender } = render(<PageCanvas page={page} images={{}} mode="gui" />);
    expect(screen.getByTestId("cursor-overlay")).toBeInTheDocument();
    rerender(<PageCanvas page={page} images={{}} mode="hud" />);
    expect(screen.queryByTestId("cursor-overlay")).toBeNull();
  });

  it("renders a rounded block with radius, color and alpha", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    render(<PageCanvas page={page} images={{}} mode="gui" />);
    const el = screen.getByTestId("el-0"); // rounded, opacity 106, color 000000
    expect(el.style.width).toBe("463px");
    expect(el.style.height).toBe("748px");
    expect(el.style.opacity).toBe(String(106 / 255));
    const divs = el.querySelectorAll("div");
    const rect = divs[divs.length - 1] as HTMLElement;
    expect(rect.style.borderRadius).toBe("26px");
    expect(rect.style.backgroundColor).toContain("rgb(0, 0, 0)");
  });

  it("positions blocks via matrix transform (top-left anchored)", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    render(<PageCanvas page={page} images={{}} mode="gui" />);
    const el = screen.getByTestId("el-0");
    expect(el.style.transform).toBe("matrix(1, 0, 0, 1, 94, 209)");
  });

  it("renders text with parsed colors", () => {
    const page = loadPage("examples/stats_level.yml");
    render(<PageCanvas page={page} images={{}} mode="hud" />);
    const textEl = screen.getByTestId("el-1"); // "<font:default><#f0d030>Level 3"
    expect(textEl.textContent).toBe("Level 3");
    const span = textEl.querySelector("span") as HTMLElement;
    expect(span.style.color).toBe("rgb(240, 208, 48)");
  });

  it("renders images from the provided url map, with fallback otherwise", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    const { rerender } = render(
      <PageCanvas page={page} images={{ crafting: "/img/crafting.png" }} mode="gui" />,
    );
    const img = screen
      .getByTestId("el-1")
      .querySelector("img") as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.getAttribute("src")).toBe("/img/crafting.png");
    rerender(<PageCanvas page={page} images={{}} mode="gui" />);
    expect(screen.getByTestId("el-1").querySelector("img")).toBeNull();
    expect(screen.getByTestId("el-1").textContent).toContain("crafting");
  });

  it("renders a player head item as an avatar image", () => {
    const page = loadPage("examples/Profile/pages/profile.yml");
    render(<PageCanvas page={page} images={{}} mode="gui" />);
    const item = Array.from(
      screen.getByTestId("page-canvas").querySelectorAll("[data-block-type]"),
    ).find((n) => n.querySelector("img[src*='mc-heads']"));
    expect(item).toBeDefined();
  });

  it("bottom-anchors the player head in its box, not centered", () => {
    // In-game the ItemDisplay rests its bottom edge on the box bottom (the
    // plugin's -0.56x height item shift nets to bottom-anchored); a centered
    // head floats ~0.2x height too high. See ItemContent in BlockElementView.
    const page = loadPage("examples/Profile/pages/profile.yml");
    render(<PageCanvas page={page} images={{}} mode="gui" />);
    const headImg = screen
      .getByTestId("page-canvas")
      .querySelector("img[src*='mc-heads']") as HTMLImageElement | null;
    expect(headImg).not.toBeNull();
    expect(headImg!.style.bottom).toBe("0px");
    expect(headImg!.style.top).toBe("");
  });

  it("shifts the whole image box +29px right (in-game glyph tile offset, WYSIWYG)", () => {
    // In-game, compact `type: image` visuals render at fileX+29: the loader
    // shifts the group root +29 X and the leftmost glyph tile anchors at
    // 64*0.4528125-29 ≈ 0 local, so tiles land at fileX+28.98. Measured on the
    // in-game profile.yml screenshot: icon centers sit +28.3..29.4 right of
    // their file box (aligning with the label text at label-box centers).
    // The offset lives in the element matrix so the selection frame, click
    // target and snapping all sit on the visible art; raw x/y (save) stay at
    // the file coordinate.
    const page = loadPage("examples/Profile/pages/profile.yml");
    render(
      <PageCanvas page={page} images={{ crafting: "/img/crafting.png" }} mode="gui" />,
    );
    const box = screen.getByTestId("el-1"); // img_crafting, x=121 y=546
    expect(box.style.transform).toBe("matrix(1, 0, 0, 1, 150, 546)");
    const img = box.querySelector("img") as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img!.style.left).toBe(""); // content fills the box — no inner offset
  });

  it("routes interactive clicks to text glyphs, not the invisible YAML box", () => {
    // A text element's YAML box is a font-size container (glyphs are only
    // 0.11667×h tall and can overflow it on every side), so in editing mode
    // the box must not swallow clicks meant for elements beneath it: the
    // container lets events pass through and the laid-out glyph block
    // (.mc-text) is the click target instead.
    const page = loadPage("examples/Profile/pages/profile_rtp.yml");
    const { rerender } = render(<PageCanvas page={page} images={{}} mode="gui" interactive />);
    const title = screen.getByTestId("el-4"); // "Random Teleport", 250×250 box
    expect(title.style.pointerEvents).toBe("none");
    const line = title.querySelector("div.mc-text") as HTMLElement;
    expect(line.style.pointerEvents).toBe("auto");
    // non-text elements keep the whole box clickable
    const img = screen.getByTestId("el-0");
    expect(img.style.pointerEvents).toBe("auto");
    // outside editing mode everything stays inert
    rerender(<PageCanvas page={page} images={{}} mode="gui" />);
    expect(title.style.pointerEvents).toBe("none");
    expect(line.style.pointerEvents).not.toBe("auto");
  });

  it("routes interactive clicks to the rendered item, not its oversized box", () => {
    // An ItemDisplay's box is ~2x its rendered item (55%, bottom-anchored):
    // in editing mode the empty part of the box must not swallow clicks —
    // the rendered head/placeholder is the click target.
    const page = loadPage("examples/Profile/pages/profile.yml");
    render(<PageCanvas page={page} images={{}} mode="gui" interactive />);
    const item = screen.getByTestId("el-21"); // PLAYER_HEAD:%player% avatar
    expect(item.style.pointerEvents).toBe("none");
    const head = item.querySelector("img") as HTMLElement;
    expect(head.style.pointerEvents).toBe("auto");
  });

  it("sizes the player head at 55% of its box (in-game measured ratio)", () => {
    // Measured on the in-game stats_player reference: a PLAYER_HEAD in a
    // 105.4px box renders 57.7px wide (0.547), centered, chin at box bottom.
    const page = loadPage("examples/stats_player.yml");
    render(<PageCanvas page={page} images={{}} mode="hud" />);
    const headImg = screen
      .getByTestId("page-canvas")
      .querySelector("img[src*='mc-heads']") as HTMLImageElement | null;
    expect(headImg).not.toBeNull();
    expect(parseFloat(headImg!.style.width)).toBeCloseTo(55, 5);
    expect(parseFloat(headImg!.style.height)).toBeCloseTo(55, 5);
    expect(parseFloat(headImg!.style.left)).toBeCloseTo(22.5, 2);
    expect(headImg!.style.bottom).toBe("0px");
  });

  it("lands the text cap band at y + c/8 (in-game vertical metrics)", () => {
    // In-game the cap band of a text element spans [y + c/8, y + c] with
    // c = 0.11667*h (stats_player "25M" measured [115.2, 129.3] for y=113,
    // h=128.57). The line box is shifted up so Silkscreen's cap top (~0.3em
    // below the line-box top at our font size) lands at y + c/8.
    const page = loadPage("examples/stats_player.yml");
    render(<PageCanvas page={page} images={{}} mode="hud" />);
    const text = screen.getByTestId("el-5"); // " <#f0d030>25M", h=128.571...
    expect(text.textContent).toContain("25M");
    const line = text.querySelector("div.mc-text") as HTMLElement;
    const c = 128.57142857142856 * 0.11667;
    const expectedTop = c / 8 - 0.3 * (c * 1.35);
    expect(parseFloat(line.style.top)).toBeCloseTo(expectedTop, 3);
  });

  it("anchors left-aligned text at the in-game wrap box (stats_display event message)", () => {
    // In-game, LEFT text starts at the left edge of a text-wrap-wide layout
    // box centered on the display entity (x + w/2 − w*1.25/160 + w*1.055) —
    // NOT at x. stats_display's wrap-500 event message measures in-game at
    // virtual 790.1 (x=1086, predicted 789.5): 296px left of its x, inside
    // its child pill at 776..1194.
    const page = loadPage("examples/stats_display.yml");
    render(<PageCanvas page={page} images={{}} mode="hud" />);
    const el = screen.getByTestId("el-4");
    expect(el.textContent).toContain("Example Event Message");
    const line = el.querySelector("div.mc-text") as HTMLElement;
    const guiPx = ((128.57142857142856 * 0.11667) / 8) * 1.055;
    const expectedLeft = 128 / 2 - (128 * 1.25) / 160 + 128 * 1.055 - (500 * guiPx) / 2;
    expect(parseFloat(line.style.left)).toBeCloseTo(expectedLeft, 3);
    expect(parseFloat(line.style.maxWidth)).toBeCloseTo(500 * guiPx, 3);
  });

  it("normalizes small-caps and icon glyphs for display (stats_scoreboard)", () => {
    // Unicode small capitals (ᴘʟᴀʏᴇʀ) have no glyphs in the canvas font and
    // fall back to a system font; pictographic icons (☄ ★ ⌚ …) render as
    // oversized emoji off the text baseline. Small caps map to ASCII lowercase
    // (the canvas font's lowercase IS small caps, like Minecraft's); icons
    // render at 0.72em ≈ cap height on the baseline. Display-only — the YAML
    // text is untouched.
    const page = loadPage("examples/stats_scoreboard.yml");
    render(<PageCanvas page={page} images={{}} mode="hud" />);
    const player = screen.getByTestId("el-3"); // '☄ &fᴘʟᴀʏᴇʀ: %player_name%'
    expect(player.textContent).toContain("player:");
    expect(player.textContent).not.toContain("ᴘʟᴀʏᴇʀ");
    const icon = Array.from(player.querySelectorAll("span")).find(
      (s) => s.textContent === "☄",
    ) as HTMLElement | undefined;
    expect(icon).toBeDefined();
    expect(icon!.style.fontSize).toBe("0.72em");
  });

  it("resolves expression widths on the canvas (stats_level progress bar)", () => {
    const page = loadPage("examples/stats_level.yml");
    render(<PageCanvas page={page} images={{}} mode="hud" />);
    const bar = screen.getByTestId("el-2"); // width (660/100)*36
    expect(parseFloat(bar.style.width)).toBeCloseTo(237.6, 5);
  });
});
