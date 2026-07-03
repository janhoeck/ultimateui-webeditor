import { test, expect } from "@playwright/test";
import { loadSamples, openEditor, propValue, selectElement } from "./helpers";

test.describe("properties panel", () => {
  test("edits numeric fields and preserves typed expressions", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await selectElement(page, "27"); // img_close at 489/229
    expect(await propValue(page, "X")).toBe("489.0");

    const x = page.getByLabel("X", { exact: true });
    await x.fill("1920/2");
    await x.press("Enter");
    // the expression is kept raw and re-resolves on the canvas
    await expect(x).toHaveValue("1920/2");
    const box = (await page.getByTestId("el-27").boundingBox())!;
    const canvasBox = (await page.getByTestId("page-canvas").boundingBox())!;
    // 960/1920 = mid-canvas
    expect((box.x - canvasBox.x) / canvasBox.width).toBeCloseTo(0.5, 1);
  });

  test("opacity uses the 0-100 UI scale", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    // the panel's center is covered by other elements: click its corner
    await page.getByTestId("el-0").click({ position: { x: 8, y: 8 } });
    await expect(page.getByTestId("selection-box-0")).toBeVisible(); // rounded panel, file opacity 106
    expect(await propValue(page, "Opacity (0-100)")).toBe("42");
    const opacity = page.getByLabel("Opacity (0-100)", { exact: true });
    await opacity.fill("100");
    await opacity.press("Enter");
    await expect(page.getByTestId("el-0")).toHaveCSS("opacity", "1");
  });

  test("a locked element can be re-selected and unlocked from the canvas", async ({
    page,
  }) => {
    await openEditor(page);
    await loadSamples(page);
    await selectElement(page, "27"); // img_close at x 489
    await page.getByLabel("Locked", { exact: true }).click();

    // deselect, then click the locked element again — it must stay selectable
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-testid^=selection-box-]")).toHaveCount(0);
    await selectElement(page, "27");
    await expect(page.getByLabel("Locked", { exact: true })).toBeChecked();

    // while locked: no scale handles, dragging does not move it
    await expect(page.getByTestId("scale-handle-se")).toHaveCount(0);
    const box = (await page.getByTestId("el-27").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 3 });
    await page.mouse.up();
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("489.0");

    // unlock via the Properties switch and verify it is editable again
    await page.getByLabel("Locked", { exact: true }).click();
    await expect(page.getByTestId("scale-handle-se")).toBeVisible();
    // arrow keys must not fire while the panel switch keeps focus (QA-D3):
    // click the element to move focus back to the canvas first
    await selectElement(page, "27");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("490.0");
  });

  test("visibility toggle hides the element on the canvas", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await selectElement(page, "27");
    await page.getByLabel("Visible", { exact: true }).click();
    await expect(page.getByTestId("el-27")).toHaveCount(0);
  });
});

test.describe("design panel", () => {
  test("changes the rounding preset", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    // big rounded panel: click near its top-left corner (uncovered area)
    await page.getByTestId("el-0").click({ position: { x: 8, y: 8 } });
    await expect(page.getByTestId("selection-box-0")).toBeVisible();
    await page.getByRole("tab", { name: "Design" }).click();
    const preset = page.getByLabel("Preset", { exact: true });
    await expect(preset).toContainText("regular");
    await preset.click();
    await page.getByRole("option", { name: "large" }).click();
    await expect(preset).toContainText("large");
  });

  test("edits hover effect and image", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await selectElement(page, "1"); // img_crafting
    await page.getByRole("tab", { name: "Design" }).click();
    const effect = page.getByLabel("Hover effect", { exact: true });
    await expect(effect).toContainText("profile_transform");
    await effect.click();
    await page.getByRole("option", { name: "None" }).click();
    await expect(effect).toContainText("None");
    // hover image select reflects the file
    await expect(page.getByLabel("Hover image", { exact: true })).toContainText(
      "crafting_active",
    );
  });
});

test.describe("actions panel", () => {
  test("lists, adds, edits and removes actions", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await selectElement(page, "27"); // close button: 1 close action
    await page.getByRole("tab", { name: "Actions" }).click();
    await expect(page.getByTestId("action-row-0")).toContainText("close");

    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByTestId("action-row-1")).toBeVisible();

    const value = page.getByTestId("action-row-1").getByLabel("Action value");
    await value.fill("spawn");
    await value.press("Enter");

    // change its type to console
    await page.getByTestId("action-row-1").getByLabel("Action type").click();
    await page.getByRole("option", { name: "console" }).click();
    await expect(page.getByTestId("action-row-1")).toContainText("console");

    await page.getByTestId("action-row-1").getByTitle("Delete action").click();
    await expect(page.getByTestId("action-row-1")).toHaveCount(0);
  });
});

test.describe("layers panel", () => {
  test("selects, reorders and toggles visibility", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await page.getByRole("tab", { name: "Layers" }).click();
    const rows = page.locator("[data-testid^=layer-row-]");
    await expect(rows).toHaveCount(28);
    // topmost = close button (layer 7)
    await expect(rows.first()).toContainText("close");

    await rows.first().click();
    await expect(page.getByTestId("selection-box-27")).toBeVisible();

    // move the second row up -> becomes the front-most element
    const second = rows.nth(1);
    const secondLabel = await second.textContent();
    await second.hover();
    await second.getByTitle("Move up").click();
    await expect(rows.first()).toContainText(secondLabel!.replace(/[0-9.-]+$/, "").trim());

    // hide the close button via the eye toggle
    const closeRow = page.getByTestId("layer-row-27");
    await closeRow.getByTitle("Toggle visibility").click();
    await expect(page.getByTestId("el-27")).toHaveCount(0);
    await closeRow.getByTitle("Toggle visibility").click();
    await expect(page.getByTestId("el-27")).toBeVisible();
  });
});

test.describe("align panel", () => {
  test("aligns the selection to the page", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await selectElement(page, "27");
    await page.getByTestId("tool-align").click();
    await expect(page.getByTestId("align-panel")).toBeVisible();
    await page.getByTestId("align-h-left").click();
    // el-27 is an image: its visible art renders +29 X of the file coordinate
    // (IMAGE_VISUAL_OFFSET_X), so aligning the art to the left edge writes -29.
    expect(await propValue(page, "X")).toBe("-29.0");
    await page.getByTestId("align-v-bottom").click();
    expect(await propValue(page, "Y")).toBe("1057.0"); // 1080 - 23
  });
});
