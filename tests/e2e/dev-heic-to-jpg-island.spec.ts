/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Download, Locator, Page } from "@playwright/test";
import { scanJpeg } from "../../src/lib/image/metadata/jpeg";
import { readMetadata } from "../../src/lib/image/metadata/read";
import { verifyClean } from "../../src/lib/image/metadata/verify";
import { expectNoAxeViolations } from "./helpers/axe";
import { downloadNames, recordDownloadNames } from "./helpers/downloads";
import { expect, test } from "./helpers/fixtures";
import { expectNoWasmBeforeInteraction } from "./helpers/network";
import { readZip } from "./helpers/zip-reader";

// Runs in `dev-pages` (Chromium) and `dev-pages-webkit` against `astro dev`, on the island from
// HeicToJpg.svelte inside ToolLayout, with the real HEIC Worker, libheif WASM, the
// browser's encoder and the ZIP Worker, on the heic.fyi pack (CC0). Every download is re-parsed
// in Node with our metadata scanner. heic-to-jpg.spec.ts covers the built page and its CSP header.
const PREVIEW = "/dev/heic-to-jpg-island/";
const DIR = "tests/fixtures/images/heic-fyi/";
const SYNTHETIC = "tests/fixtures/images/synthetic/";
const path = (name: string) => join(DIR, name);

async function open(page: Page, url = PREVIEW) {
  const workers: string[] = [];
  const problems: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await recordDownloadNames(page);
  await page.goto(url);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return { workers, problems };
}

/** Whether this engine's Workers can encode (OffscreenCanvas); Windows WebKit builds can't. */
const canEncode = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== "undefined");

const fileInput = (page: Page) => page.locator('input[type="file"]');
const announcer = (page: Page) => page.locator("[data-announcer]");
const row = (page: Page, name: string) =>
  page.locator("li").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });
const heading = (page: Page) => page.getByRole("heading", { level: 2, name: "Your photos" });
const slider = (page: Page) => page.getByRole("slider", { name: "JPG quality" });
const options = (page: Page) => page.locator("[data-options]");
/** The Convert button, whatever its label says. */
const convertButton = (page: Page) => options(page).getByRole("button");

/**
 * No metadata, on the bytes: the scanner's verification allows an Orientation-only
 * EXIF block, so a converted JPEG is also walked segment by segment and may hold no APP1 at all
 * (no EXIF, no XMP). PNG output is checked by the verification alone.
 */
function expectNoMetadata(bytes: Uint8Array): void {
  expect(verifyClean(readMetadata(bytes))).toEqual({ ok: true });
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const layout = scanJpeg(bytes);
    expect(layout.complete).toBe(true);
    expect(layout.units.filter((unit) => unit.marker === 0xe1)).toEqual([]);
  }
}

async function cleanBytes(download: Download): Promise<Buffer> {
  const bytes = readFileSync(await download.path());
  expectNoMetadata(new Uint8Array(bytes));
  return bytes;
}

/** The segments, the slider and the Convert button share one center line (within 2 px). */
async function expectControlsCentered(page: Page): Promise<void> {
  const centers = await Promise.all(
    [options(page).locator(".choices"), slider(page), convertButton(page)].map(async (control) => {
      const box = await control.boundingBox();
      return (box?.y ?? 0) + (box?.height ?? 0) / 2;
    }),
  );
  for (const center of centers) expect(Math.abs(center - (centers[0] ?? 0))).toBeLessThan(2);
}

/**
 * The options row's height and the slider's box within it, to show that a line under Convert
 * moves nothing (the Dropzone's status line above the row may move the row as a whole).
 */
async function rowGeometry(page: Page) {
  const row = await options(page).boundingBox();
  const range = await slider(page).boundingBox();
  const top = row?.y ?? 0;
  return { row: row?.height, slider: [range?.x, (range?.y ?? 0) - top, range?.height] };
}

/** `locator`'s computed text color equals --muted's (resolved in the page, light or dark). */
async function expectMuted(locator: Locator): Promise<void> {
  const [color, muted] = await locator.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--muted)";
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(el).color, resolved];
  });
  expect(color).toBe(muted);
}

/** Clicks Convert and waits until the batch has ended (the button is busy while it runs). */
async function convertAndWait(page: Page, label: string): Promise<void> {
  const button = convertButton(page);
  await expect(button).toHaveText(label);
  await button.click();
  await expect(button).not.toHaveAttribute("aria-busy", "true", { timeout: 60_000 });
}

async function downloadFrom(page: Page, name: string): Promise<Download> {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: `Download ${name}`, exact: true }).click();
  return pending;
}

test("starts nothing and loads no WASM before a conversion", async ({ page }) => {
  await expectNoWasmBeforeInteraction(page, PREVIEW);
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  await expect(convertButton(page)).toHaveText("Convert to JPG");
  await expect(convertButton(page)).toBeDisabled();
  await expect(page.getByText("Add files first")).toBeVisible();
  await fileInput(page).setInputFiles([path("orientation-1.heic")]);
  await expect(row(page, "orientation-1.heic")).toContainText("Ready to convert.");
  await expect(convertButton(page)).toHaveText("Convert 1 file to JPG");
  await expect(page.getByText("Add files first")).toHaveCount(0);
  expect(workers).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`switching format keeps the options row's height at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    const height = async () => (await options(page).boundingBox())?.height ?? 0;
    const segment = (name: string) =>
      page.locator("label").filter({ has: page.getByRole("radio", { name }) });
    const segments = () =>
      Promise.all(["JPG", "PNG"].map(async (name) => await segment(name).boundingBox()));
    const jpg = await height();
    const before = await segments();
    expect(jpg).toBeGreaterThan(0);
    expect(before[0]?.width).toBe(before[1]?.width);
    // Selection is not color alone (WCAG 1.4.1): an inverted fill (--selected, the light --ink
    // #0b1c26) and a heavier weight.
    await expect(segment("JPG")).toHaveCSS("font-weight", "600");
    await expect(segment("JPG")).toHaveCSS("background-color", "rgb(11, 28, 38)");
    await expect(segment("PNG")).toHaveCSS("font-weight", "500");
    await expect(segment("PNG")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.getByRole("radio", { name: "PNG" }).check();
    await expect(segment("PNG")).toHaveCSS("font-weight", "600");
    expect(await segments()).toEqual(before);
    await expect(slider(page)).toBeDisabled();
    await expect(options(page).locator("output")).toHaveText("PNG is lossless");
    expect(await height()).toBe(jpg);
    await page.getByRole("radio", { name: "JPG" }).check();
    await expect(options(page).locator("output")).toHaveText("92%");
    expect(await height()).toBe(jpg);
    expect(await segments()).toEqual(before);
    // Wide: one 3-row grid (labels, controls, hints) shared by format, quality and Convert;
    // narrow: stacked in one column, Convert full width and last.
    const boxes = await options(page)
      .locator(":scope > *")
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect()));
    const lefts = new Set(boxes.map((box) => Math.round(box.left)));
    const tops = new Set(boxes.map((box) => Math.round(box.top)));
    expect([lefts.size, tops.size]).toEqual(width === 1280 ? [3, 1] : [1, 3]);
    const hint = await page.getByText("Higher quality makes larger files.").boundingBox();
    const range = await slider(page).boundingBox();
    expect((hint?.y ?? 0) >= (range?.y ?? 0) + (range?.height ?? 0)).toBe(true);
    if (width === 1280) {
      await expectControlsCentered(page);
      // "Add files first" goes when a file is added: the row and the slider don't move.
      const before = await rowGeometry(page);
      await fileInput(page).setInputFiles([path("orientation-1.heic")]);
      await expect(page.getByText("Add files first")).toHaveCount(0);
      expect(await rowGeometry(page)).toEqual(before);
      // A label on two lines grows the label row for every column: still one center line.
      await options(page)
        .getByText("Convert to", { exact: true })
        .evaluate((label) => {
          (label as HTMLElement).style.maxInlineSize = "3ch";
        });
      await expectControlsCentered(page);
    } else {
      const button = await convertButton(page).boundingBox();
      const box = await options(page).boundingBox();
      expect(Math.round(button?.width ?? 0)).toBe(Math.round(box?.width ?? -1));
      expect(button?.y ?? 0).toBeGreaterThan((range?.y ?? 0) + (range?.height ?? 0));
    }
  });
}

test.describe("conversion", () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    test.skip(!(await canEncode(page)), "no OffscreenCanvas in this engine (see the last test)");
  });

  test("converts on Convert with per-file results, notes and errors, then one ZIP", async ({
    page,
    cspViolations,
  }) => {
    await expect(
      page.getByText("Converted JPGs don't keep camera or location data."),
    ).toBeVisible();
    const names = [
      "exif-gps-date.heic",
      "multi-image-burst.heic",
      "broken-truncated.heic",
      "hdr-pq-10bit-bt2020.heic",
      "heic-with-jpg-extension.jpg",
    ];
    await fileInput(page).setInputFiles(names.map(path));
    for (const name of names) await expect(row(page, name)).toContainText("Ready to convert.");
    await expectNoAxeViolations(page);

    await expect(convertButton(page)).toHaveText("Convert 5 files to JPG");
    await convertButton(page).click();
    await expect(announcer(page)).toHaveText("Converted 4 files. 1 file couldn't be converted.", {
      timeout: 60_000,
    });
    await expect(heading(page)).toBeFocused();
    await expect(row(page, "exif-gps-date.heic")).toContainText("Converted to JPG");
    // Row notes and the output notice are muted text, not --ink.
    await expectMuted(page.getByText("Contains 4 images: only the main one was converted."));
    await expectMuted(page.getByText("Converted JPGs don't keep camera or location data."));
    await expect(row(page, "multi-image-burst.heic")).toContainText(
      "Contains 4 images: only the main one was converted.",
    );
    await expect(row(page, "multi-image-burst.heic")).toContainText(/1280 × 960 px · .+ → .+/);
    const hdr = row(page, "hdr-pq-10bit-bt2020.heic");
    await expect(hdr).toHaveAccessibleDescription("HDR photo: colors may look different.");
    await expect(row(page, "broken-truncated.heic")).toContainText(
      "This HEIC file is damaged or incomplete, so it can't be converted.",
    );
    await expectNoAxeViolations(page);

    // The GPS, date and camera data of the source are gone.
    const gps = await downloadFrom(page, "exif-gps-date.jpg");
    expect(gps.suggestedFilename()).toBe("exif-gps-date.jpg");
    const bytes = await cleanBytes(gps);
    expect(readMetadata(new Uint8Array(bytes)).format).toBe("jpeg");
    await downloadFrom(page, "heic-with-jpg-extension.jpg");
    expect(await downloadNames(page)).toEqual(["exif-gps-date.jpg", "heic-with-jpg-extension.jpg"]);

    const pendingZip = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download all (ZIP)" }).click();
    const zip = await pendingZip;
    expect(zip.suggestedFilename()).toBe("heic-to-jpg.zip");
    await expect(page.getByText("ZIP ready: heic-to-jpg.zip.")).toBeVisible();
    const entries = readZip(readFileSync(await zip.path()));
    expect(entries.map((entry) => entry.name)).toEqual([
      "exif-gps-date.jpg",
      "multi-image-burst.jpg",
      "hdr-pq-10bit-bt2020.jpg",
      "heic-with-jpg-extension.jpg",
    ]);
    for (const entry of entries) expectNoMetadata(new Uint8Array(entry.data));
    expect(cspViolations).toEqual([]);
  });

  test("the slider's quality reaches the encoder; PNG disables it and keeps PNG output", async ({
    page,
  }) => {
    await fileInput(page).setInputFiles([path("basic-8bit-srgb.heic")]);
    const range = slider(page);
    await range.focus();
    await page.keyboard.press("Home");
    await expect(range).toHaveAttribute("aria-valuetext", "50%");
    await expect(options(page).locator("output")).toHaveText("50%");
    await convertAndWait(page, "Convert 1 file to JPG");
    const low = await cleanBytes(await downloadFrom(page, "basic-8bit-srgb.jpg"));

    // A new quality makes the converted file stale: old file kept, "Convert 1 file again". The
    // line under the button appears and goes without changing the row's height or the slider's
    // height and top (its width follows the button's label).
    const settled = await rowGeometry(page);
    await range.focus();
    await page.keyboard.press("End");
    await expect(range).toHaveAttribute("aria-valuetext", "100%");
    await expect(convertButton(page)).toHaveAccessibleDescription(
      "Settings changed. Convert again to apply.",
    );
    expect(await rowGeometry(page)).toEqual(settled);
    await convertAndWait(page, "Convert 1 file again");
    await expect(page.getByText("Settings changed.")).toHaveCount(0);
    expect(await rowGeometry(page)).toEqual(settled);
    const high = await cleanBytes(await downloadFrom(page, "basic-8bit-srgb.jpg"));
    expect(low.length).toBeLessThan(high.length * 0.6);

    await page.getByRole("radio", { name: "PNG" }).check();
    await expect(slider(page)).toBeDisabled();
    await expect(
      page.getByText("Converted PNGs don't keep camera or location data."),
    ).toBeVisible();
    await fileInput(page).setInputFiles([path("alpha-transparency.heic")]);
    await expect(convertButton(page)).toHaveText("Convert 2 files to PNG");
    await convertButton(page).click();
    await expect(row(page, "alpha-transparency.heic")).toContainText("Converted to PNG", {
      timeout: 30_000,
    });
    const png = await cleanBytes(await downloadFrom(page, "alpha-transparency.png"));
    expect([...png.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
  });

  test("Cancel stops the batch and the Worker; Convert finishes the rest", async ({ page }) => {
    const names = ["grid-12mp-512px-tiles.heic", "orientation-1.heic", "orientation-2.heic"];
    await fileInput(page).setInputFiles(names.map(path));
    await convertButton(page).click();
    await expect(row(page, names[0] as string)).toContainText("Converting…");
    await expect(row(page, names[2] as string)).toContainText("Waiting to convert…");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(announcer(page)).toContainText("Canceled:");
    await expect(row(page, names[2] as string)).toContainText("Canceled.");
    await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
    await expect(heading(page)).toBeFocused();

    await convertAndWait(page, "Convert 3 files to JPG");
    for (const name of names) await expect(row(page, name)).toContainText("Converted to JPG");
  });

  test("works with the keyboard alone", async ({ page }) => {
    // The chooser listener goes first: see dev-exif-remover.spec.ts.
    const chooser = page.waitForEvent("filechooser");
    await page.reload();
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));

    async function tabTo(reached: () => Promise<boolean>, label: string): Promise<void> {
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        if (await reached()) return;
      }
      throw new Error(`"${label}" not reached with Tab`);
    }
    const focusedText = () =>
      page.evaluate(() => document.activeElement?.textContent?.replace(/\s+/g, " ").trim());
    const tabToButton = (name: string) => tabTo(async () => (await focusedText()) === name, name);

    await tabToButton("Choose HEIC photos");
    await page.keyboard.press("Enter");
    await (await chooser).setFiles([path("orientation-1.heic"), path("orientation-3.heic")]);
    await expect(row(page, "orientation-3.heic")).toContainText("Ready to convert.");

    await tabTo(
      () => page.evaluate(() => (document.activeElement as HTMLInputElement).type === "radio"),
      "format",
    );
    // The segment draws the focus ring the visually hidden radio would.
    const segment = page.locator("label").filter({ has: page.getByRole("radio", { name: "JPG" }) });
    await expect(segment).toHaveCSS("outline-style", "solid");
    await expect(segment).toHaveCSS("outline-width", "2px");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "PNG" })).toBeChecked();
    await expect(convertButton(page)).toHaveText("Convert 2 files to PNG");
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("radio", { name: "JPG" })).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(slider(page)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(slider(page)).toHaveAttribute("aria-valuetext", "91%");

    await page.keyboard.press("Tab");
    expect(await focusedText()).toBe("Convert 2 files to JPG");
    await page.keyboard.press("Enter");
    await expect(announcer(page)).toHaveText("Converted 2 files.", { timeout: 30_000 });
    await expect(heading(page)).toBeFocused();

    await tabToButton("Download orientation-1.jpg");
    const download = page.waitForEvent("download");
    await page.keyboard.press("Enter");
    expect((await download).suggestedFilename()).toBe("orientation-1.jpg");

    await tabToButton("Remove orientation-3.heic");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Remove orientation-1.heic" })).toBeFocused();
  });

  // Vite's dev server serves modules with query strings, so the stricter shared check
  // (expectNoUserDataRequests) runs on the built page (heic-to-jpg.spec.ts).
  test("sends file data nowhere: every request is a same-origin GET without a body", async ({
    page,
  }) => {
    const origin = new URL(page.url()).origin;
    const requests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      const external = url.protocol.startsWith("http") && url.origin !== origin;
      if (external || request.method() !== "GET" || request.postData() !== null) {
        requests.push(`${request.method()} ${request.url()}`);
      }
    });
    await fileInput(page).setInputFiles([path("orientation-1.heic"), path("exif-gps-date.heic")]);
    await convertButton(page).click();
    await expect(announcer(page)).toHaveText("Converted 2 files.", { timeout: 30_000 });
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download all (ZIP)" }).click();
    await pending;
    expect(requests).toEqual([]);
  });

  test("reflows at 360 px without horizontal scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const long = `${"very-long-file-name-without-spaces-".repeat(4)}photo.heic`;
    await fileInput(page).setInputFiles([
      { name: long, mimeType: "image/heic", buffer: readFileSync(path("multi-image-burst.heic")) },
    ]);
    await convertButton(page).click();
    await expect(row(page, long)).toContainText("Converted to JPG", { timeout: 30_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("refuses other formats at once by content, without starting the Worker", async ({ page }) => {
  const { workers, problems } = await open(page);
  await fileInput(page).setInputFiles([
    path("jpeg-with-heic-extension.heic"),
    path("av1-image.avif"),
    path("broken-ftyp.heic"),
    join(SYNTHETIC, "png-c2pa.png"),
  ]);
  await expect(announcer(page)).toHaveText("4 files aren't HEIC photos and won't be converted.");
  await expect(row(page, "jpeg-with-heic-extension.heic")).toContainText(
    "This file is a JPG, not HEIC, so there's nothing to convert here.",
  );
  await expect(row(page, "png-c2pa.png")).toContainText("This file is a PNG, not HEIC");
  for (const name of ["av1-image.avif", "broken-ftyp.heic"]) {
    await expect(row(page, name)).toContainText(
      "This file isn't a HEIC photo, so it can't be converted here.",
    );
  }
  // In the rows only: the site's menus link the live resizer page too.
  await expect(
    page.locator("li").getByRole("link", { name: "image resizer", exact: true }),
  ).toHaveCount(0);
  // Rows but nothing to convert: disabled, and no "Add files first".
  await expect(convertButton(page)).toBeDisabled();
  await expect(page.getByText("Add files first")).toHaveCount(0);
  await expectNoAxeViolations(page);
  expect(workers).toEqual([]);
  expect(problems).toEqual([]);
});

test("links JPG, PNG and WebP to the image resizer once that page is passed in", async ({
  page,
}) => {
  await open(page, `${PREVIEW}resizer-link/`);
  await fileInput(page).setInputFiles([
    path("jpeg-with-heic-extension.heic"),
    path("av1-image.avif"),
  ]);
  const jpeg = row(page, "jpeg-with-heic-extension.heic");
  await expect(jpeg).toContainText(
    "This file is a JPG, not HEIC. Use the image resizer to convert it.",
  );
  await expect(jpeg.getByRole("link", { name: "image resizer" })).toHaveAttribute(
    "href",
    "/resize-image/",
  );
  await expect(row(page, "av1-image.avif").getByRole("link")).toHaveCount(0);
});

test("names the missing feature where Workers can't encode", async ({ page }) => {
  await open(page);
  test.skip(await canEncode(page), "this engine has OffscreenCanvas");
  await fileInput(page).setInputFiles([path("orientation-1.heic")]);
  await convertButton(page).click();
  await expect(row(page, "orientation-1.heic")).toContainText(
    "This browser can't convert images in the background. Update it, or try another browser.",
    { timeout: 30_000 },
  );
});

test("dist/ ships no island preview route", () => {
  // `pnpm test:e2e` builds dist/ before Playwright starts.
  expect(existsSync("dist/index.html")).toBe(true);
  expect(existsSync("dist/dev/heic-to-jpg-island")).toBe(false);
});
