import path from "node:path";
import fs from "node:fs";
import JSZip from "jszip";
import { test, expect } from "@playwright/test";
import {
  REFERENCE_DIR,
  loadSamples,
  openEditor,
  readFixture,
  switchPage,
} from "./helpers";

test.describe("loading & workspace", () => {
  test("empty state offers file open and sample loading", async ({ page }) => {
    await openEditor(page);
    await expect(page.getByRole("heading", { name: "No page loaded" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open files…" }).first()).toBeVisible();
  });

  test("loads the sample workspace with all 7 pages", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    for (const name of [
      "profile",
      "profile_rtp",
      "stats_scoreboard",
      "stats_display",
      "stats_player",
      "stats_level",
      "transition",
    ]) {
      await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    }
    // profile renders all 28 blocks
    await expect(page.locator("[data-block-key]")).toHaveCount(28);
    // sample images render (crafting icon)
    await expect(page.getByTestId("el-1").locator("img")).toHaveAttribute(
      "src",
      /crafting\.png/,
    );
  });

  test("switches pages via tabs", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await switchPage(page, "stats_level");
    await expect(page.locator("[data-block-key]")).toHaveCount(4);
    await switchPage(page, "stats_display");
    await expect(page.locator("[data-block-key]")).toHaveCount(12);
  });

  test("GUI mode shows the cursor overlay, HUD mode hides it", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await expect(page.getByTestId("cursor-overlay")).toBeVisible();
    await page.getByRole("tab", { name: "HUD" }).click();
    await expect(page.getByTestId("cursor-overlay")).toHaveCount(0);
    await page.getByRole("tab", { name: "GUI (cursor)" }).click();
    await expect(page.getByTestId("cursor-overlay")).toBeVisible();
  });

  test("opens a local .yml page via the file input", async ({ page }) => {
    await openEditor(page);
    await page
      .locator('input[type="file"]')
      .setInputFiles(path.join(REFERENCE_DIR, "examples", "stats_level.yml"));
    await expect(page.getByRole("button", { name: "stats_level", exact: true })).toBeVisible();
    await expect(page.locator("[data-block-key]")).toHaveCount(4);
  });

  test("imports a UI package zip (pages + effects + images)", async ({ page }, testInfo) => {
    const zip = new JSZip();
    zip.file("pages/imported_page.yml", readFixture("examples/Profile/pages/profile.yml"));
    zip.file(
      "effects/imported_fx.yml",
      readFixture("examples/Profile/effects/profile_transform.yml"),
    );
    zip.file(
      "images/crafting.png",
      fs.readFileSync(path.join(REFERENCE_DIR, "examples", "Profile", "images", "crafting.png")),
    );
    const zipPath = testInfo.outputPath("import.zip");
    fs.writeFileSync(zipPath, await zip.generateAsync({ type: "nodebuffer" }));

    await openEditor(page);
    await page.locator('input[type="file"]').setInputFiles(zipPath);
    await expect(
      page.getByRole("button", { name: "imported_page", exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-block-key]")).toHaveCount(28);
    // the zipped image is used by the page
    await expect(page.getByTestId("el-1").locator("img")).toBeVisible();
  });
});

test.describe("shell polish", () => {
  test("QA-F4: empty-state copy has proper spacing", async ({ page }) => {
    await openEditor(page);
    const copy = await page.locator("main p").first().textContent();
    expect(copy).toContain(".yml pages");
    expect(copy).toContain(".png images");
    expect(copy).not.toContain(".pngimages");
    expect(copy).not.toContain("and.yml");
  });

  test("QA-F1: tool buttons expose labels and hover tooltips", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await expect(page.getByTestId("tool-move")).toHaveAttribute("aria-label", /Move/);
    await expect(page.getByTestId("tool-fill")).toHaveAttribute("aria-label", /Fill/);
    await page.getByTestId("tool-fill").hover();
    await expect(page.getByRole("tooltip")).toBeVisible();
  });

  test("QA-A4: dropping a corrupt yml shows an error and keeps loading the rest", async ({ page }, testInfo) => {
    const brokenPath = testInfo.outputPath("broken.yml");
    const goodPath = testInfo.outputPath("good_page.yml");
    fs.writeFileSync(brokenPath, "foo: [unclosed");
    fs.writeFileSync(goodPath, readFixture("examples/stats_level.yml"));
    await openEditor(page);
    await page.locator('input[type="file"]').setInputFiles([brokenPath, goodPath]);
    // valid page loaded
    await expect(
      page.getByRole("button", { name: "good_page", exact: true }),
    ).toBeVisible();
    // visible error notice for the broken one
    await expect(page.getByTestId("file-notices")).toContainText("broken.yml");
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByTestId("file-notices")).toHaveCount(0);
  });
});
