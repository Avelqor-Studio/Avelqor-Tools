// Captures the design preview (/dev/components/) for the design review.
// Usage: pnpm design:screenshots. Starts its own `astro dev` (dev toolbar off), opens the page in
// Chromium at each viewport, forces the pseudo-classes of `data-force` cells through the DevTools
// protocol (as DevTools › Force state does), and saves each `data-capture` section as
// design-review/<section>-<viewport>.png; sections in DARK again with prefers-color-scheme: dark
// as <section>-dark-<viewport>.png. Fails when a capture moves or resizes its section, when an
// image's height differs from its section's, and when the folder reaches 3 MB.
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, chromium, type Locator, type Page } from "@playwright/test";
import { dev } from "astro";

const OUT = "design-review";
const MAX_BYTES = 3_000_000;
const SCALE = 1;
// Largest difference in px allowed between a section's box before and after its capture, and
// between the image and the box (which the capture snaps outward to whole pixels).
const TOLERANCE = 1;
const VIEWPORTS = [
  { name: "mobile", width: 360, height: 800 },
  { name: "desktop", width: 1440, height: 900 },
] as const;
// Sections whose content is the same at every width (desktop only adds grid columns): captured on
// mobile only, to keep the folder under MAX_BYTES.
const MOBILE_ONLY = new Set([
  "01-colors",
  "02-typography",
  "03-scales",
  "04-buttons",
  "05-fields",
  "07-card-icon",
]);
// Sections captured a second time in dark mode. 01-colors already lists the dark values.
const DARK = new Set(["08-layout", "09-tool-layout"]);
const RUNS = (["light", "dark"] as const).flatMap((colorScheme) =>
  VIEWPORTS.map((viewport) => ({ colorScheme, viewport })),
);

/** Waits until islands are hydrated, the Dropzone states are set and all fonts are loaded. */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await page.locator(".zone-dragging").waitFor();
  await page
    .getByRole("button", { name: "Choose files (loading)" })
    .and(page.locator("[aria-busy]"))
    .waitFor();
  await page.getByText("extra.png was not added").waitFor();

  // The layout frames load lazily: scroll to each, wait for its islands and fonts, then refit.
  for (const frame of await page.locator("iframe[data-autosize]").all()) {
    await frame.scrollIntoViewIfNeeded();
    await page.waitForFunction(
      (el) => {
        const doc = (el as HTMLIFrameElement).contentDocument;
        const src = new URL((el as HTMLIFrameElement).src).pathname;
        return (
          doc?.readyState === "complete" &&
          doc.location.pathname === src &&
          !doc.querySelector("astro-island[ssr]")
        );
      },
      await frame.elementHandle(),
    );
    await frame.evaluate(async (el: HTMLIFrameElement) => {
      await el.contentDocument?.fonts.ready;
    });
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.dispatchEvent(new Event("resize"));
  });
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** The section's top in the document and its height, in CSS px. */
async function documentBox(section: Locator): Promise<{ top: number; height: number }> {
  return section.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { top: box.top + window.scrollY, height: box.height };
  });
}

/** Forces each `data-force` cell's pseudo-classes on the first control inside it. */
async function forceStates(context: BrowserContext, page: Page): Promise<number> {
  await page.evaluate(() => {
    for (const cell of document.querySelectorAll<HTMLElement>("[data-force]")) {
      cell
        .querySelector("button, a, input, select, textarea")
        ?.setAttribute("data-force-target", cell.dataset["force"] ?? "");
    }
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument", { depth: -1 });
  const { nodeIds } = await cdp.send("DOM.querySelectorAll", {
    nodeId: root.nodeId,
    selector: "[data-force-target]",
  });
  for (const nodeId of nodeIds) {
    const { attributes } = await cdp.send("DOM.getAttributes", { nodeId });
    const states = attributes[attributes.indexOf("data-force-target") + 1] ?? "";
    await cdp.send("CSS.forcePseudoState", {
      nodeId,
      forcedPseudoClasses: states.split(" ").filter(Boolean),
    });
  }
  return nodeIds.length;
}

mkdirSync(OUT, { recursive: true });
for (const file of readdirSync(OUT)) {
  if (file.endsWith(".png")) rmSync(join(OUT, file));
}

const server = await dev({
  logLevel: "warn",
  server: { host: "127.0.0.1", port: 4329 },
  devToolbar: { enabled: false },
});
const url = `http://127.0.0.1:${server.address.port}/dev/components/`;
// With the tall viewport below, tiles stay rastered between captures and Chromium re-rasters only
// their damaged parts; the anti-aliasing at those seams varied between runs (icon strokes). Full
// re-raster keeps two runs byte-identical.
const browser = await chromium.launch({ args: ["--disable-partial-raster"] });

try {
  for (const { colorScheme, viewport } of RUNS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: SCALE,
      reducedMotion: "reduce",
      colorScheme,
    });
    const page = await context.newPage();
    await page.goto(url);
    await settle(page);
    const forced = await forceStates(context, page);
    // Playwright captures an element taller than the viewport with Chromium's captureBeyondViewport,
    // and that capture switches the generic monospace font (Consolas to Courier New here) after the
    // element was measured: the <code> text above reflows, the section shifts and its bottom is
    // clipped. Keep the viewport at least as tall as the tallest section, measured here, plus the
    // pixel the capture's outward snapping can add, so every capture stays inside the viewport.
    const tallest = await page
      .locator("[data-capture]")
      .evaluateAll((sections) =>
        Math.max(...sections.map((section) => section.getBoundingClientRect().height)),
      );
    const height = Math.max(viewport.height, Math.ceil(tallest) + 1);
    if (height > viewport.height) {
      // The layout frame refits on resize; wait for that before anything is measured.
      const resized = page.evaluate(
        () => new Promise<void>((resolve) => window.addEventListener("resize", () => resolve())),
      );
      await page.setViewportSize({ width: viewport.width, height });
      await resized;
    }
    for (const section of await page.locator("[data-capture]").all()) {
      const capture = (await section.getAttribute("data-capture")) ?? "";
      if (viewport.name !== "mobile" && MOBILE_ONLY.has(capture)) continue;
      if (colorScheme === "dark" && !DARK.has(capture)) continue;
      const suffix = colorScheme === "dark" ? "-dark" : "";
      const path = join(OUT, `${capture}${suffix}-${viewport.name}.png`);
      const before = await documentBox(section);
      if (before.height > height) {
        throw new Error(`${capture}: ${before.height} px high, the viewport only ${height} px.`);
      }
      const png = await section.screenshot({ path, animations: "disabled", caret: "hide" });
      const after = await documentBox(section);
      for (const key of ["top", "height"] as const) {
        if (Math.abs(after[key] - before[key]) > TOLERANCE) {
          throw new Error(
            `${capture}: ${key} ${before[key]} px before the capture, ${after[key]} px after.`,
          );
        }
      }
      // A PNG stores its height at byte 20 (IHDR).
      const pngHeight = png.readUInt32BE(20);
      const boxHeight =
        Math.ceil((after.top + after.height) * SCALE) - Math.floor(after.top * SCALE);
      if (Math.abs(pngHeight - boxHeight) > TOLERANCE) {
        throw new Error(`${capture}: image ${pngHeight} px high, section box ${boxHeight} px.`);
      }
    }
    console.log(`${viewport.name} ${colorScheme}: ${forced} forced states`);
    await context.close();
  }
} finally {
  await browser.close();
  await server.stop();
}

const images = readdirSync(OUT)
  .filter((file) => file.endsWith(".png"))
  .map((file) => ({ file, bytes: statSync(join(OUT, file)).size }));
for (const { file, bytes } of images) console.log(`${file}  ${(bytes / 1000).toFixed(0)} kB`);
const total = readdirSync(OUT).reduce((sum, file) => sum + statSync(join(OUT, file)).size, 0);
console.log(`${images.length} images, ${OUT}/ total ${(total / 1e6).toFixed(2)} MB`);
if (total >= MAX_BYTES) {
  console.error(`${OUT}/ is over the 3 MB budget: capture less (see README).`);
  process.exitCode = 1;
}
