import path from "node:path";
import fs from "node:fs";
import { Page, expect } from "@playwright/test";

export const REFERENCE_DIR = path.resolve(__dirname, "..", "..", "reference");

export function readFixture(rel: string): string {
  return fs.readFileSync(path.join(REFERENCE_DIR, rel), "utf8");
}

/** Open the app in a fresh context (Playwright contexts start with empty storage). */
export async function openEditor(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "No page loaded" })).toBeVisible();
}

/** Load the bundled sample workspace and wait for the profile page canvas. */
export async function loadSamples(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Load sample UI" }).first().click();
  await expect(page.getByTestId("page-canvas")).toBeVisible();
  // profile is the active page; its close-button image is the topmost element
  await expect(page.getByTestId("el-27")).toBeVisible();
}

/** Switch to a page tab by exact name. */
export async function switchPage(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name, exact: true }).click();
}

/** Click a canvas element at a fractional position of its visual box. */
export async function clickElementAt(
  page: Page,
  key: string,
  fx = 0.5,
  fy = 0.5,
  button: "left" | "right" = "left",
): Promise<void> {
  const box = (await page.getByTestId(`el-${key}`).boundingBox())!;
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy, { button });
}

/** Click a canvas element (selects it with the Move tool). fx/fy avoid overlaps. */
export async function selectElement(
  page: Page,
  key: string,
  fx = 0.5,
  fy = 0.5,
): Promise<void> {
  await clickElementAt(page, key, fx, fy);
  await expect(page.getByTestId(`selection-box-${key}`)).toBeVisible();
}

/** Read a properties-panel field value. */
export async function propValue(page: Page, label: string): Promise<string> {
  return page.getByLabel(label, { exact: true }).inputValue();
}

/** Trigger a download and return its file contents as utf8 text. */
export async function downloadText(page: Page, buttonName: string): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: buttonName }).click(),
  ]);
  const file = await download.path();
  return fs.readFileSync(file, "utf8");
}

export async function downloadBuffer(page: Page, buttonName: string): Promise<Buffer> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: buttonName }).click(),
  ]);
  const file = await download.path();
  return fs.readFileSync(file);
}
