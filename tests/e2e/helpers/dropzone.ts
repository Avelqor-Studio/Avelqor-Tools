import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

export const ON_DEVICE = "Processed on your device. Never uploaded.";

const WIDTHS = [1280, 390] as const;

const height = (zone: Locator): Promise<number> =>
  zone.evaluate((element) => element.getBoundingClientRect().height);

/**
 * The tool page's Dropzone: the on-device line is visible at 1280 and 390 px wide, and the
 * zone keeps one height idle, while files are dragged over it and after `files` are added, so no
 * state shifts the page.
 */
export async function expectOnDeviceZone(
  page: Page,
  files: Parameters<Locator["setInputFiles"]>[0],
): Promise<void> {
  const zone = page.locator(".zone");
  await expect(zone).toHaveCount(1);
  const line = zone.getByText(ON_DEVICE, { exact: true });
  const dataTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([""], "photo.jpg", { type: "image/jpeg" }));
    return transfer;
  });

  const idle = new Map<number, number>();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await expect(line).toBeVisible();
    idle.set(width, await height(zone));
    await zone.dispatchEvent("dragenter", { dataTransfer });
    await expect(zone).toHaveClass(/\bzone-dragging\b/);
    await expect(line).toBeVisible();
    expect(await height(zone), `drag-over at ${width} px`).toBe(idle.get(width));
    await zone.dispatchEvent("dragleave", { dataTransfer });
    await expect(zone).not.toHaveClass(/\bzone-dragging\b/);
  }

  await zone.locator('input[type="file"]').setInputFiles(files);
  await expect(
    page.locator('[aria-live="polite"]').getByText(/^Added \d+ files?\.$/),
  ).toBeVisible();
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await expect(line).toBeVisible();
    expect(await height(zone), `with files at ${width} px`).toBe(idle.get(width));
  }
}
