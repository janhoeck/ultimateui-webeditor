import JSZip from "jszip";
import { test, expect } from "@playwright/test";
import {
  downloadBuffer,
  downloadText,
  loadSamples,
  openEditor,
  readFixture,
  selectElement,
  switchPage,
} from "./helpers";

test.describe("lossless round-trip through the real UI", () => {
  test("exporting an untouched page is byte-identical to the source file", async ({
    page,
  }) => {
    await openEditor(page);
    await loadSamples(page);
    const exported = await downloadText(page, "Export .yml");
    expect(exported).toBe(readFixture("examples/Profile/pages/profile.yml"));
  });

  test("an edit changes exactly one line", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await selectElement(page, "27"); // img_close at x 489
    await page.keyboard.press("ArrowRight");
    const exported = await downloadText(page, "Export .yml");
    const src = readFixture("examples/Profile/pages/profile.yml").split("\r\n");
    const out = exported.split("\r\n");
    expect(out.length).toBe(src.length);
    const diffs = out.filter((line, i) => line !== src[i]);
    expect(diffs).toEqual(["    x: 490.0"]);
  });

  test("zip export contains the contents/ layout with byte-identical yaml", async ({
    page,
  }) => {
    await openEditor(page);
    await loadSamples(page);
    const buf = await downloadBuffer(page, "Export .zip");
    const zip = await JSZip.loadAsync(buf);

    const pageText = await zip.file("pages/profile.yml")!.async("string");
    expect(pageText).toBe(readFixture("examples/Profile/pages/profile.yml"));

    const fxText = await zip.file("effects/profile_transform.yml")!.async("string");
    expect(fxText).toBe(readFixture("examples/Profile/effects/profile_transform.yml"));

    // all 7 pages + 3 effects + 25 images present
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
    expect(names.filter((n) => n.startsWith("pages/")).length).toBe(7);
    expect(names.filter((n) => n.startsWith("effects/")).length).toBe(3);
    expect(names.filter((n) => n.startsWith("images/")).length).toBe(25);
  });
});

test.describe("session persistence", () => {
  test("the workspace and edits survive a reload", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await switchPage(page, "stats_level");
    await selectElement(page, "2");
    await page.keyboard.press("Shift+ArrowRight"); // x 630 -> 640
    // autosave debounce is 1s
    await page.waitForTimeout(1500);

    await page.reload();
    await expect(page.getByTestId("page-canvas")).toBeVisible();
    // all tabs restored
    await expect(page.getByRole("button", { name: "transition", exact: true })).toBeVisible();
    await switchPage(page, "stats_level");
    await selectElement(page, "2");
    await expect(page.getByLabel("X", { exact: true })).toHaveValue("640.0");
  });
});
