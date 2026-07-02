import { test, expect } from "@playwright/test";
import { loadSamples, openEditor, switchPage } from "./helpers";

test.describe("effects dialog", () => {
  test("lists sample effects and edits fields", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await page.getByRole("button", { name: "Effects…" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();

    await page.getByRole("button", { name: "profile_transform", exact: true }).click();
    const duration = page.getByLabel("Duration (ms)");
    await expect(duration).toHaveValue("250");
    await duration.fill("400");
    await duration.blur();

    // close & reopen: the edit persisted in the workspace
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Effects…" }).click();
    await page.getByRole("button", { name: "profile_transform", exact: true }).click();
    await expect(page.getByLabel("Duration (ms)")).toHaveValue("400");
  });

  test("creates a new effect", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await page.getByRole("button", { name: "Effects…" }).click();
    await page.getByLabel("New effect id").fill("my_bounce");
    await page.getByTitle("Create effect").click();
    await expect(page.getByRole("button", { name: "my_bounce", exact: true })).toBeVisible();
  });
});

test.describe("page settings dialog", () => {
  test("edits permission and behavior flags", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await page.getByRole("button", { name: "Page settings…" }).click();
    await expect(page.getByRole("dialog")).toContainText("Page settings — profile");

    const permission = page.getByLabel("Permission");
    await permission.fill("vip.profile");
    await permission.blur();
    await page.getByLabel("Keep open", { exact: true }).click();

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Page settings…" }).click();
    await expect(page.getByLabel("Permission")).toHaveValue("vip.profile");
    await expect(page.getByLabel("Keep open", { exact: true })).toBeChecked();
  });
});

test.describe("placeholders dialog", () => {
  test("detects page placeholders and stores sample values", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await page.getByRole("button", { name: "Preview values…" }).click();
    // profile page uses %player%
    const player = page.getByLabel("%player%", { exact: true });
    await expect(player).toHaveValue("Steve");
    await player.fill("Alex");
    await player.press("Enter");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Preview values…" }).click();
    await expect(page.getByLabel("%player%", { exact: true })).toHaveValue("Alex");
  });
});

test.describe("animation timeline", () => {
  test("shows keyframes, scrubs the preview, adds a keyframe", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await switchPage(page, "transition");

    // the transition block rests off-screen — select it via the Layers panel
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByTestId("layer-row-0").click();
    await page.getByTestId("tool-animation").click();
    await expect(page.getByTestId("timeline-panel")).toBeVisible();
    await expect(page.getByTestId("kf-position-0")).toBeVisible();
    await expect(page.getByTestId("kf-position-45")).toBeVisible();

    // scrub to the end: the block's world position must change
    const before = (await page.getByTestId("el-0").boundingBox())!;
    const playhead = page.getByLabel("Playhead");
    await playhead.focus();
    await playhead.press("End");
    const after = (await page.getByTestId("el-0").boundingBox())!;
    expect(Math.abs(after.x - before.x)).toBeGreaterThan(100);

    // add a rotation keyframe at the playhead
    await page.getByTitle("Add rotation keyframe").click();
    await expect(page.locator("[data-testid^=kf-rotation-]")).toHaveCount(1);

    // select a keyframe and change its interpolation
    await page.getByTestId("kf-position-45").click();
    const interp = page.getByLabel("Interpolation", { exact: true });
    await expect(interp).toContainText("smooth");
    await interp.click();
    await page.getByRole("option", { name: "bounce", exact: true }).click();
    await expect(interp).toContainText("bounce");
  });

  test("plays and pauses the preview", async ({ page }) => {
    await openEditor(page);
    await loadSamples(page);
    await switchPage(page, "transition");
    await page.getByRole("tab", { name: "Layers" }).click();
    await page.getByTestId("layer-row-0").click();
    await page.getByTestId("tool-animation").click();

    await page.getByTitle("Play", { exact: true }).click();
    // the tick readout advances while playing
    await expect
      .poll(async () => {
        const text = await page
          .getByTestId("timeline-panel")
          .locator("span.font-mono")
          .textContent();
        return parseFloat(text ?? "0");
      })
      .toBeGreaterThan(0.5);
    await page.getByTitle("Pause", { exact: true }).click();
    await page.getByTitle("Stop preview").click();
  });
});
