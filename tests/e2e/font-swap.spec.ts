/// <reference types="node" />
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Browser, Page, TestInfo } from "@playwright/test";
import { expect, test } from "./fixtures";

// Font-swap CLS on every built page, moved out of layout.spec.ts so that these
// tests alone run in full Chromium: `channel` forces a new worker, so Playwright allows it only at
// file level or in the config, and every other test keeps its binary.
//
// Measured in full Chromium, as users' Chrome renders text. chromium-headless-shell (Playwright's
// default headless Chromium) lays out the Arabic hub intro one line longer than Chrome does (5 vs 4
// lines at 768 px) and failed /ar/business/ at 0.034–0.038, where Chrome measures 0.0006.
test.skip(
  ({ browserName }) => browserName !== "chromium",
  "layout-shift entries are Chromium-only",
);
test.use({ channel: "chromium" });
// A retry must not turn this file green: a value over the target on the first attempt is a failure
//. Other specs keep the global retries.
test.describe.configure({ retries: 0 });

// Not in lib.dom yet.
interface LayoutShiftSource {
  node: Node | null;
  previousRect: DOMRectReadOnly;
  currentRect: DOMRectReadOnly;
}
type LayoutShift = PerformanceEntry & {
  value: number;
  hadRecentInput: boolean;
  sources: readonly LayoutShiftSource[];
};

type Rect = { x: number; y: number; width: number; height: number };

/** One counted layout-shift entry, with what moved (layout-shift attribution). */
interface Shift {
  value: number;
  startTime: number;
  sources: {
    node: string;
    landmark: string;
    path: string;
    text: string;
    previousRect: Rect;
    currentRect: Rect;
  }[];
}

/** Layout-shift total since the page started, as layout.spec.ts records it, and its entries. */
interface Recorded {
  cls: number;
  shifts: Shift[];
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const store: Recorded = { cls: 0, shifts: [] };
    (window as unknown as { recorded: Recorded }).recorded = store;
    const rect = (r: DOMRectReadOnly): Rect => ({
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
    });
    const describeNode = (node: Node | null) => {
      const element = node instanceof Element ? node : (node?.parentElement ?? null);
      if (!element) return { node: String(node), landmark: "", path: "", text: "" };
      const name = (el: Element) =>
        el.tagName.toLowerCase() +
        (el.id ? `#${el.id}` : "") +
        (el.classList.length ? `.${[...el.classList].join(".")}` : "");
      const path: string[] = [];
      for (let el: Element | null = element; el && el !== document.body; el = el.parentElement)
        path.unshift(name(el));
      const landmark = element.closest(
        "header, nav, main, aside, footer, section, [data-section], [role]",
      );
      return {
        node: name(element),
        landmark: landmark ? name(landmark) : "",
        path: path.join(" > "),
        text: (node?.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40),
      };
    };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LayoutShift[]) {
        if (entry.hadRecentInput) continue;
        store.cls += entry.value;
        store.shifts.push({
          value: entry.value,
          startTime: entry.startTime,
          sources: entry.sources.map((source) => ({
            ...describeNode(source.node),
            previousRect: rect(source.previousRect),
            currentRect: rect(source.currentRect),
          })),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
});

const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as { recorded: Recorded }).recorded);

/**
 * The executable of the launched browser, read from its own chrome://version page: not
 * browserType.executablePath(), which is only the default Playwright would launch.
 */
async function launchedExecutable(browser: Browser): Promise<string> {
  const page = await browser.newPage();
  try {
    await page.goto("chrome://version");
    return (await page.locator("#executable_path").textContent())?.trim() ?? "";
  } finally {
    await page.close();
  }
}

// The binary that measured, once per worker in the report, asserted to be full Chromium (Linux in
// CI, Windows locally), never the headless shell.
let checkedBinary = false;
test.beforeEach(async ({ browser }, testInfo) => {
  if (checkedBinary) return;
  checkedBinary = true;
  const executable = await launchedExecutable(browser);
  testInfo.annotations.push(
    { type: "browser", description: browser.version() },
    { type: "executable", description: executable },
  );
  console.log(`[font-swap] ${testInfo.project.name}: ${browser.version()} ${executable}`);
  expect(executable).toMatch(/chrome-linux64|chrome-win/);
  expect(executable).not.toContain("chrome-headless-shell");
});

// Every built page, because one line that wraps differently in the fallback face is enough to
// miss the target (/image/ measured 0.0064 until its tool list subtitle was shortened).
const builtPages = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name === "index.html")
  .map((entry) => relative("dist", join(entry.parentPath, entry.name)).split(sep).join("/"))
  .map((file) => `/${file.slice(0, -"index.html".length)}`)
  .toSorted();

// Pages whose attribution is always attached and logged (/ar/business/ passed only on
// retry; the newer Arabic calculators, so a figure near the target shows what moved).
const TRACED = new Set([
  "/ar/business/",
  "/ar/roi-calculator/",
  "/ar/compound-interest-calculator/",
  "/ar/vat-calculator/",
]);

async function attach(testInfo: TestInfo, path: string, result: Recorded, released: number) {
  const shifts = result.shifts.map((shift) => ({
    ...shift,
    phase: shift.startTime < released ? "pre-release" : "post-release",
  }));
  const report = { path, project: testInfo.project.name, cls: result.cls, released, shifts };
  await testInfo.attach(`font-swap-attribution${path.replaceAll("/", "_")}json`, {
    body: JSON.stringify(report, null, 2),
    contentType: "application/json",
  });
  if (TRACED.has(path)) console.log(`[font-swap] ${JSON.stringify(report)}`);
}

for (const path of builtPages) {
  test(`${path}: swapping from the fallback face shifts layout by at most 0.005 CLS`, async ({
    page,
  }, testInfo) => {
    // Hold the font files back so the page first paints with the fallback face, then swaps.
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/fonts/*.woff2", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    expect(await page.evaluate(() => document.fonts.check('16px "Avelqor Sans"'))).toBe(false);

    const released = await page.evaluate(() => performance.now());
    release();
    await page.waitForFunction(() =>
      [...document.fonts].some((f) => f.family === "Avelqor Sans" && f.status === "loaded"),
    );
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const result = await recorded(page);
    const { cls } = result;
    // The measured value, in the report, so a figure near the target is visible before it fails.
    testInfo.annotations.push({ type: "font-swap CLS", description: String(cls) });
    if (TRACED.has(path) || cls > 0.005) await attach(testInfo, path, result, released);
    expect(cls).toBeLessThanOrEqual(0.005);
  });
}
