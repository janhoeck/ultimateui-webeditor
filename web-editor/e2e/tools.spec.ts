import { test, expect } from "@playwright/test";
import {
  clickElementAt,
  loadSamples,
  openEditor,
  propValue,
  selectElement,
  switchPage,
} from "./helpers";

/** stats_level: 4 blocks, minimal overlap - el-2 is the blue progress bar. */
async function openStatsLevel(page: import("@playwright/test").Page): Promise<void> {
  await openEditor(page);
  await loadSamples(page);
  await switchPage(page, "stats_level");
  await expect(page.locator("[data-block-key]")).toHaveCount(4);
}

test.describe("selection & move", () => {
  test("click selects and shows properties", async ({ page }) => {
    await openStatsLevel(page);
    await selectElement(page, "2");
    expect(await propValue(page, "X")).toBe("630.0");
    expect(await propValue(page, "Y")).toBe("953.0");
    // expression width shown raw
    expect(await propValue(page, "Width")).toBe("(660/100)*36");
  });

  test("dragging moves the element; Ctrl+Z undoes", async ({ page }) => {
    await openStatsLevel(page);
    const el = page.getByTestId("el-2");
    const box = (await el.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 - 40, {
      steps: 5,
    });
    await page.mouse.up();
    await expect(page.getByTestId("selection-box-2")).toBeVisible();
    const movedX = parseFloat(await propValue(page, "X"));
    const movedY = parseFloat(await propValue(page, "Y"));
    expect(movedX).toBeGreaterThan(630);
    expect(movedY).toBeLessThan(953);

    await page.keyboard.press("Control+z");
    expect(await propValue(page, "X")).toBe("630.0");
    expect(await propValue(page, "Y")).toBe("953.0");
    await page.keyboard.press("Control+y");
    expect(parseFloat(await propValue(page, "X"))).toBe(movedX);
  });

  test("scale handles resize the element", async ({ page }) => {
    await openStatsLevel(page);
    // the bar's center is covered by the Exp text: click its right portion
    await selectElement(page, "3", 0.72, 0.5); // background bar 660x36
    expect(await propValue(page, "Width")).toBe("660.0");
    const handle = page.getByTestId("scale-handle-se");
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20, {
      steps: 5,
    });
    await page.mouse.up();
    const w = parseFloat(await propValue(page, "Width"));
    const h = parseFloat(await propValue(page, "Height"));
    expect(w).toBeGreaterThan(660);
    expect(h).toBeGreaterThan(36);
    await page.keyboard.press("Control+z");
    expect(await propValue(page, "Width")).toBe("660.0");
  });

  test("arrow keys nudge (shift = 10), Delete removes, Ctrl+D duplicates", async ({
    page,
  }) => {
    await openStatsLevel(page);
    await selectElement(page, "2");
    await page.keyboard.press("ArrowRight");
    expect(await propValue(page, "X")).toBe("631.0");
    await page.keyboard.press("Shift+ArrowDown");
    expect(await propValue(page, "Y")).toBe("963.0");

    await page.keyboard.press("Control+d");
    await expect(page.locator("[data-block-key]")).toHaveCount(5);

    // delete the duplicate (selection still on original "2")
    await page.keyboard.press("Delete");
    await expect(page.locator("[data-block-key]")).toHaveCount(4);
  });
});

test.describe("color tools", () => {
  test("picker copies a color, fill applies the active color", async ({ page }) => {
    await openStatsLevel(page);
    // picker: copy the blue bar color (5aa6ff)
    await page.getByTestId("tool-picker").click();
    await page.getByTestId("el-2").click();
    await expect(page.locator('label[title="Active color (Fill tool)"]')).toHaveCSS(
      "background-color",
      "rgb(90, 166, 255)",
    );
    // fill: apply it to the dark background bar (click clear of the Exp text)
    await page.getByTestId("tool-fill").click();
    await clickElementAt(page, "3", 0.72, 0.5);
    await page.getByTestId("tool-move").click();
    await selectElement(page, "3", 0.72, 0.5);
    expect(await propValue(page, "Color hex")).toBe("5aa6ff");
    await page.keyboard.press("Control+z");
    await expect(page.getByLabel("Color hex", { exact: true })).toHaveValue("000000");
  });
});

test.describe("text editing", () => {
  test("double-click edits text inline", async ({ page }) => {
    await openStatsLevel(page);
    // the YAML box is click-through for text; the glyph block is the target
    const text = page.getByTestId("el-0").locator(".mc-text"); // "Exp 90/250"
    await text.dblclick();
    const editor = page.getByTestId("inline-text-editor");
    await expect(editor).toBeVisible();
    await editor.fill("<font:default>Exp 5/100");
    await editor.press("Enter");
    await expect(page.getByTestId("el-0")).toContainText("Exp 5/100");
  });
});

test.describe("text selection WYSIWYG", () => {
  test("frames the glyph block and lets clicks pass through the empty YAML box", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await switchPage(page, "profile_rtp");
    // Title "Random Teleport": YAML box is a 250×250 font-size container at
    // (815, 359); the glyphs are one ~29px line centered on the display
    // entity, overflowing the box left and right.
    const glyphs = page.locator("[data-block-key='4'] .mc-text");
    await glyphs.click();
    await expect(page.getByTestId("selection-box-4")).toBeVisible();
    const frame = (await page.getByTestId("selection-frame-4").boundingBox())!;
    const gbox = (await glyphs.boundingBox())!;
    expect(Math.abs(frame.x - gbox.x)).toBeLessThan(1.5);
    expect(Math.abs(frame.y - gbox.y)).toBeLessThan(1.5);
    expect(Math.abs(frame.width - gbox.width)).toBeLessThan(2);
    expect(Math.abs(frame.height - gbox.height)).toBeLessThan(2);
    // A click inside the title's YAML box but off the glyphs selects what is
    // visually there: the nether card image beneath, not the invisible box.
    await clickElementAt(page, "1", 0.42, 0.32);
    await expect(page.getByTestId("selection-box-1")).toBeVisible();
    await expect(page.getByTestId("selection-box-4")).not.toBeVisible();
  });

  test("frames the rendered item, not its oversized box (profile avatar)", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    // The PLAYER_HEAD avatar renders at 55% of its 201×201 box, H-centered
    // and bottom-anchored; the frame must wrap the head, not the box.
    const head = page.locator("[data-block-key='21'] img");
    await head.click();
    await expect(page.getByTestId("selection-box-21")).toBeVisible();
    const frame = (await page.getByTestId("selection-frame-21").boundingBox())!;
    const hbox = (await head.boundingBox())!;
    expect(Math.abs(frame.x - hbox.x)).toBeLessThan(1.5);
    expect(Math.abs(frame.y - hbox.y)).toBeLessThan(1.5);
    expect(Math.abs(frame.width - hbox.width)).toBeLessThan(2);
    expect(Math.abs(frame.height - hbox.height)).toBeLessThan(2);
  });
});

test.describe("context menu", () => {
  test("right-click adds a new block at the pointer", async ({ page }) => {
    await openStatsLevel(page);
    const canvas = page.getByTestId("editor-canvas");
    const box = (await canvas.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3, {
      button: "right",
    });
    await page.getByRole("menuitem", { name: "New text" }).click();
    await expect(page.locator("[data-block-key]")).toHaveCount(5);
    await expect(page.getByTestId("el-4")).toContainText("New text");
  });

  test("right-click on an element offers duplicate and delete", async ({ page }) => {
    await openStatsLevel(page);
    await page.getByTestId("el-2").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(page.locator("[data-block-key]")).toHaveCount(5);
    await page.getByTestId("el-4").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.locator("[data-block-key]")).toHaveCount(4);
  });

  test("QA-A6: context-menu Delete cannot remove a locked element", async ({ page }) => {
    await openStatsLevel(page);
    // lock el-2 via the Properties panel switch
    await selectElement(page, "2");
    await page.getByLabel("Locked").click();
    await page.getByTestId("el-2").click({ button: "right" });
    const del = page.getByRole("menuitem", { name: /Delete/ });
    await expect(del).toBeVisible();
    await expect(del).toHaveAttribute("data-disabled", "");
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-block-key]")).toHaveCount(4);
  });
});
