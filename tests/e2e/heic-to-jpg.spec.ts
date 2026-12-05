/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Download, Page, Request } from "@playwright/test";
import { scanJpeg } from "../../src/lib/image/metadata/jpeg";
import { readMetadata } from "../../src/lib/image/metadata/read";
import { verifyClean } from "../../src/lib/image/metadata/verify";
import { expectNoAxeViolations } from "./helpers/axe";
import { expectOnDeviceZone, ON_DEVICE } from "./helpers/dropzone";
import { expect, test } from "./helpers/fixtures";
import { isBuilt } from "./helpers/live";
import { expectNoUserDataRequests, expectNoWasmBeforeInteraction } from "./helpers/network";
import { readZip } from "./helpers/zip-reader";

// The HEIC to JPG built page, served by the Pages runtime with _headers applied. The
// island's edge cases run on the dev preview (dev-heic-to-jpg-island.spec.ts); this spec covers
// the real route: page sections and the computed worked example, WASM only after the first
// conversion, the Worker's own CSP header, the heic.fyi
// fixtures (CC0) converted to JPG and PNG with every download re-parsed in Node,
// the network check, the wrong-format message and
// axe in light and dark.
const PAGE = "/heic-to-jpg/";
// Not live in R1: no page is built, so the spec skips until it is.
test.skip(!isBuilt(PAGE), "HEIC to JPG is not live in this release");
const DIR = "tests/fixtures/images/heic-fyi/";
const path = (name: string) => join(DIR, name);
const NO_ENCODER = "this engine's Workers have no OffscreenCanvas (Windows WebKit)";

async function open(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(PAGE);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

const canEncode = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== "undefined");
const fileInput = (page: Page) => page.locator('input[type="file"]');
const announcer = (page: Page) => page.locator("[data-announcer]");
const options = (page: Page) => page.locator("[data-options]");
const convertButton = (page: Page) => options(page).getByRole("button");
const row = (page: Page, name: string) =>
  page.locator("li").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });

/** No metadata, on the bytes: nothing the scanner flags, and a JPEG holds no APP1 (EXIF, XMP). */
function expectNoMetadata(bytes: Uint8Array): void {
  expect(verifyClean(readMetadata(bytes))).toEqual({ ok: true });
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const layout = scanJpeg(bytes);
    expect(layout.complete).toBe(true);
    expect(layout.units.filter((unit) => unit.marker === 0xe1)).toEqual([]);
  }
}

async function cleanBytes(download: Download): Promise<Uint8Array> {
  const bytes = new Uint8Array(readFileSync(await download.path()));
  expectNoMetadata(bytes);
  return bytes;
}

async function convertAndWait(page: Page, label: string): Promise<void> {
  const button = convertButton(page);
  await expect(button).toHaveText(label);
  await button.click();
  await expect(button).not.toHaveAttribute("aria-busy", "true", { timeout: 60_000 });
}

async function downloadFrom(page: Page, name: string): Promise<Download> {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  return pending;
}

/**
 * Every request of the page's context during `action`, workers included. The shared check
 * (expectNoUserDataRequests) allows the analytics beacon script; during a conversion even that
 * would be wrong, so this one allows only GETs of this origin's own files, without a body.
 */
async function ownRequestsOnly(page: Page, action: () => Promise<void>): Promise<string[]> {
  const origin = new URL(page.url()).origin;
  const seen: Request[] = [];
  const onRequest = (request: Request) => seen.push(request);
  page.context().on("request", onRequest);
  try {
    await action();
  } finally {
    page.context().off("request", onRequest);
  }
  const urls = seen.map((request) => request.url());
  const strays = seen
    .filter((request) => {
      const url = new URL(request.url());
      if (url.protocol === "blob:" || url.protocol === "data:") return false;
      return (
        url.origin !== origin ||
        request.method() !== "GET" ||
        request.postDataBuffer() !== null ||
        url.search !== ""
      );
    })
    .map((request) => `${request.method()} ${request.url()}`);
  expect(strays).toEqual([]);
  return urls;
}

test("shows the tool page with its island, privacy line and computed worked example", async ({
  page,
}) => {
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const problems = await open(page);

  await expect(page.getByRole("heading", { level: 1, name: "HEIC to JPG" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose HEIC photos" })).toBeVisible();
  await expect(page.locator("main").getByText(ON_DEVICE, { exact: true })).toBeVisible();
  await expect(page.locator('[data-section="privacy"]')).toHaveCount(0);
  await expect(page.getByText("Converted JPGs don't keep camera or location data.")).toBeVisible();
  // Filled at build time from the island's own naming code (example.ts).
  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText("IMG_0001 (2).jpg");
  await expect(example).toContainText("heic-to-jpg.zip");
  await expect(example).toContainText("JPG, quality 92%");
  // The FAQ's JSON-LD matches the visible text (its contents are checked by dev-json-ld); here: present.
  await expect(
    page.getByRole("heading", { name: "Why is the JPG larger than the HEIC file?" }),
  ).toBeVisible();
  expect(workers).toEqual([]);
  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(problems).toEqual([]);
});

test("shows the on-device line at 1280 and 390 px; no Dropzone state changes its height", async ({
  page,
}) => {
  await open(page);
  await expectOnDeviceZone(page, [path("orientation-1.heic")]);
});

test("loads no WASM before a conversion; the Worker alone gets 'wasm-unsafe-eval'", async ({
  page,
}) => {
  await expectNoWasmBeforeInteraction(page, PAGE);
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const wasm: string[] = [];
  page.context().on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith(".wasm")) wasm.push(request.url());
  });
  // Adding a file sorts it by its first bytes only: still no Worker, no WASM.
  await fileInput(page).setInputFiles([path("orientation-1.heic")]);
  await expect(row(page, "orientation-1.heic")).toContainText("Ready to convert.");
  expect(workers).toEqual([]);
  expect(wasm).toEqual([]);

  const document = await page.request.get(PAGE);
  const pagePolicy = document.headers()["content-security-policy"] ?? "";
  expect(pagePolicy).toContain("script-src 'self'");
  expect(pagePolicy).not.toContain("wasm-unsafe-eval");

  test.skip(!(await canEncode(page)), NO_ENCODER);
  await convertAndWait(page, "Convert 1 file to JPG");
  await expect(row(page, "orientation-1.heic")).toContainText("Converted to JPG");
  const worker = workers.find((url) => /\/_astro\/heic-worker-[\w-]+\.js$/.test(url));
  expect(worker, `HEIC Worker among ${workers.join(", ")}`).toBeDefined();
  expect(wasm).toHaveLength(1);
  const response = await page.request.get(worker as string);
  // The Worker's own response allows WASM compilation (generated by scripts/headers.ts).
  expect(response.headers()["content-security-policy"]).toContain(
    "script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com;",
  );
});

test("converts to JPG and PNG; single and ZIP downloads hold no metadata; no file data is sent", async ({
  page,
  browserName,
}) => {
  const problems = await open(page);
  test.skip(!(await canEncode(page)), NO_ENCODER);
  const jpgs: Download[] = [];
  let png: Download | undefined;
  let zip: Download | undefined;

  await expectNoUserDataRequests(page, async () => {
    const urls = await ownRequestsOnly(page, async () => {
      // By path, as a user picks them: a buffer makes Playwright build the File in page JS.
      await fileInput(page).setInputFiles([
        path("exif-gps-date.heic"),
        path("basic-8bit-srgb.heic"),
      ]);
      await convertAndWait(page, "Convert 2 files to JPG");
      await expect(announcer(page)).toHaveText("Converted 2 files.");
      if (browserName === "chromium") {
        // The FAQ quotes this measurement ("Why is the JPG larger than the HEIC file?").
        await expect(row(page, "exif-gps-date.heic")).toContainText(
          "1600 × 1200 px · 191.5 kB → 232.6 kB",
        );
      }
      for (const name of ["exif-gps-date.jpg", "basic-8bit-srgb.jpg"]) {
        jpgs.push(await downloadFrom(page, `Download ${name}`));
      }
      zip = await downloadFrom(page, "Download all (ZIP)");
      await expect(page.getByText("ZIP ready: heic-to-jpg.zip.")).toBeVisible();

      // PNG: the converted JPGs go stale until converted again (one line under the button).
      await page.getByRole("radio", { name: "PNG" }).check();
      await expect(convertButton(page)).toHaveAccessibleDescription(
        "Settings changed. Convert again to apply.",
      );
      await page.getByRole("button", { name: "Remove basic-8bit-srgb.heic" }).click();
      await convertAndWait(page, "Convert 1 file again");
      await expect(row(page, "exif-gps-date.heic")).toContainText("Converted to PNG");
      png = await downloadFrom(page, "Download exif-gps-date.png");
      await expectNoAxeViolations(page);
    });
    // The converter itself: the Worker, the libheif glue and its WASM, all from /_astro/.
    expect(urls.some((url) => /\/_astro\/libheif-[\w-]+\.wasm$/.test(url))).toBe(true);
  });

  expect(jpgs.map((download) => download.suggestedFilename())).toEqual([
    "exif-gps-date.jpg",
    "basic-8bit-srgb.jpg",
  ]);
  for (const download of jpgs) {
    const bytes = await cleanBytes(download);
    expect(readMetadata(bytes).format).toBe("jpeg");
  }
  if (!zip || !png) throw new Error("missing download");
  expect(zip.suggestedFilename()).toBe("heic-to-jpg.zip");
  const entries = readZip(readFileSync(await zip.path()));
  expect(entries.map((entry) => entry.name)).toEqual(["exif-gps-date.jpg", "basic-8bit-srgb.jpg"]);
  for (const entry of entries) expectNoMetadata(new Uint8Array(entry.data));
  expect(png.suggestedFilename()).toBe("exif-gps-date.png");
  expect(readMetadata(await cleanBytes(png)).format).toBe("png");
  expect(problems).toEqual([]);
});

test("refuses a JPG at once, without a link while the image resizer is not live", async ({
  page,
}) => {
  await open(page);
  await fileInput(page).setInputFiles([path("jpeg-with-heic-extension.heic")]);
  const refused = row(page, "jpeg-with-heic-extension.heic");
  await expect(refused).toContainText(
    "This file is a JPG, not HEIC, so there's nothing to convert here.",
  );
  await expect(refused.getByRole("link")).toHaveCount(0);
  await expect(announcer(page)).toHaveText("1 file isn't a HEIC photo and won't be converted.");
  await expect(convertButton(page)).toBeDisabled();
  await expectNoAxeViolations(page);
});
