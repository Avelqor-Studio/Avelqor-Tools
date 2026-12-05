import { type CDPSession, expect, type Page, test } from "@playwright/test";
import { latinFontUrl } from "../../src/config/fonts";

// Runs in the `dev-pages` project (Chromium, CDP) against `astro dev` on the fixed font fixture
// /dev/fonts/ (src/pages/dev/_fonts.astro), which loads index.css and the Latin preload itself.
// Not the design preview: its dense, wrapping text changes with every addition and made the CLS
// result depend on it. tests/e2e/layout.spec.ts repeats the CLS check on the built home page.
const FIXTURE = "/dev/fonts/";
const SAMPLES = ["name-body", "name-heading", "turkish"];
// Family name inside the generated Latin subset (name ID 1, scripts/fonts/build_plex.py).
const FILE_FAMILY = "Avelqor Sans";

// Not in lib.dom yet.
type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean };

/** Fonts Chromium actually rendered the sample's text with, as `family (custom|system)`. */
async function renderedFonts(cdp: CDPSession, testId: string): Promise<string[]> {
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", {
    nodeId: root.nodeId,
    selector: `[data-testid="${testId}"]`,
  });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  return fonts.map((font) => `${font.familyName} (${font.isCustomFont ? "custom" : "system"})`);
}

async function openCdp(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  return cdp;
}

const latinFileLoaded = (page: Page) =>
  page.waitForFunction(() =>
    [...document.fonts].some((f) => f.family === "Avelqor Sans" && f.status === "loaded"),
  );

test("renders Suliaman İbrahim and the Turkish letters entirely in Avelqor Sans", async ({
  page,
}) => {
  const fontRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".woff2")) fontRequests.push(new URL(request.url()).pathname);
  });
  await page.goto(FIXTURE);
  await latinFileLoaded(page);

  expect(
    await page.evaluate(() => document.fonts.check('400 16px "Avelqor Sans"', "Suliaman İbrahim")),
  ).toBe(true);
  const cdp = await openCdp(page);
  for (const testId of SAMPLES) {
    expect(await renderedFonts(cdp, testId), testId).toEqual([`${FILE_FAMILY} (custom)`]);
  }
  // One file covers the Turkish letters too: no second request when layout reaches İ.
  expect(fontRequests).toEqual([latinFontUrl]);
  await expect(page.locator('link[rel="preload"][as="font"]')).toHaveAttribute(
    "href",
    latinFontUrl,
  );
});

// 0.005 catches losing the metric match: measured 0.0002 with the matched fallback, 0.0129 with
// plain Arial.
test("swapping from the fallback face shifts layout by at most 0.005 CLS", async ({ page }) => {
  await page.addInitScript(() => {
    const store = window as unknown as { cls: number };
    store.cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LayoutShift[]) {
        if (!entry.hadRecentInput) store.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  // Hold the font files back so the page first paints with the fallback face, then swaps.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/fonts/*.woff2", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(FIXTURE, { waitUntil: "domcontentloaded" });
  // The fixture has no islands to wait for: wait until the sample is laid out and painted.
  await expect(page.getByTestId("name-body")).toBeVisible();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

  const cdp = await openCdp(page);
  const [fallback] = await renderedFonts(cdp, "name-body");
  expect(fallback).toMatch(/^(Arial|Liberation Sans|Roboto) \(system\)$/);

  release();
  await latinFileLoaded(page);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const cls = await page.evaluate(() => (window as unknown as { cls: number }).cls);
  console.log(`CLS after the font swap: ${cls}`);
  expect(cls).toBeLessThanOrEqual(0.005);
});
