import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

// The header's Tools panel (Header.astro) spans the bar's content width under the bar, and
// scrolls inside itself when the window is shorter than the panel.

const WIDTHS = [768, 1024, 1280] as const;

/** The Tools panel within the viewport at 768, 1024 and 1280 px, its last link reachable. */
export async function expectToolsPanelInViewport(page: Page, path: string): Promise<void> {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);
    await page.locator("#site-nav .tools-menu > summary").click();
    const panel = page.locator("#site-nav .mega");
    await expect(panel).toBeVisible();
    const box = await panel.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        bottom: rect.bottom,
        width: document.documentElement.clientWidth,
        height: window.innerHeight,
      };
    });
    expect(box.left, `${path} at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(box.right, `${path} at ${width}px`).toBeLessThanOrEqual(box.width);
    expect(box.bottom, `${path} at ${width}px`).toBeLessThanOrEqual(box.height);
    const last = panel.locator("a.tool-link").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  }
}
