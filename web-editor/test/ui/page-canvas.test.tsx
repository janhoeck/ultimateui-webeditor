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

  it("resolves expression widths on the canvas (stats_level progress bar)", () => {
    const page = loadPage("examples/stats_level.yml");
    render(<PageCanvas page={page} images={{}} mode="hud" />);
    const bar = screen.getByTestId("el-2"); // width (660/100)*36
    expect(parseFloat(bar.style.width)).toBeCloseTo(237.6, 5);
  });
});
