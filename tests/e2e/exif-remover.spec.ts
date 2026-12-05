/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Download, Page } from "@playwright/test";
import { readMetadata } from "../../src/lib/image/metadata/read";
import { verifyClean } from "../../src/lib/image/metadata/verify";
import { expectNoAxeViolations } from "./helpers/axe";
import { downloadNames, recordDownloadNames } from "./helpers/downloads";
import { expectOnDeviceZone, ON_DEVICE } from "./helpers/dropzone";
import { expect, test } from "./helpers/fixtures";
import { isBuilt } from "./helpers/live";
import { expectNoUserDataRequests } from "./helpers/network";
import { readZip } from "./helpers/zip-reader";

// The EXIF remover's built page, served by the Pages runtime with _headers applied. The
// island's edge cases run on the dev preview (dev-exif-remover.spec.ts); this spec covers the real
// route: page sections, the fixture flow with every download re-parsed in Node by the same scanner
// and verification rule, the network check, axe, keyboard use and the real iPhone files
// (tests/fixtures/images/device/), each of which skips while its file is absent.
const PAGE = "/exif-remover/";
const FIXTURES = new URL("../fixtures/images/", import.meta.url);
const synthetic = (name: string) => readFileSync(new URL(`synthetic/${name}`, FIXTURES));
const device = (name: string) => fileURLToPath(new URL(`device/${name}`, FIXTURES));
const T034 = "this iPhone file is not in tests/fixtures/images/device/";

// Every synthetic fixture carries GPS or C2PA (tests/fixtures/images/README.md).
const EIFFEL = {
  name: "eiffel.png",
  mimeType: "image/png",
  buffer: synthetic("png-exif-xmp-icc.png"),
};
const FILES = [
  { name: "sydney.jpg", mimeType: "image/jpeg", buffer: synthetic("jpeg-c2pa.jpg") },
  EIFFEL,
  { name: "c2pa.png", mimeType: "image/png", buffer: synthetic("png-c2pa.png") },
  { name: "rio.webp", mimeType: "image/webp", buffer: synthetic("webp-exif-xmp-icc.webp") },
];
const HEIC = Buffer.concat([
  Buffer.from([0, 0, 0, 20]),
  Buffer.from("ftypheic"),
  Buffer.alloc(4),
  Buffer.from("mif1"),
]);

async function open(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await recordDownloadNames(page);
  await page.goto(PAGE);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

const fileInput = (page: Page) => page.locator('input[type="file"]');
const announcer = (page: Page) => page.locator("[data-announcer]");
const row = (page: Page, name: string) =>
  page.locator("li").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });

async function cleanBytes(download: Download): Promise<Buffer> {
  const bytes = readFileSync(await download.path());
  expect(verifyClean(readMetadata(new Uint8Array(bytes)))).toEqual({ ok: true });
  return bytes;
}

test("shows the tool page with its island, privacy line and computed worked example", async ({
  page,
  cspViolations,
}) => {
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const problems = await open(page);

  // The title from the content file; the H1 stays "EXIF Remover".
  await expect(page).toHaveTitle("Remove Location and Metadata from Photos – EXIF Remover");
  await expect(page.getByRole("heading", { level: 1, name: "EXIF Remover" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose images" })).toBeVisible();
  // In the tool; the footer repeats the sentence as the site's tagline.
  await expect(page.locator("main").getByText(ON_DEVICE, { exact: true })).toBeVisible();
  await expect(page.locator('[data-section="privacy"]')).toHaveCount(0);
  // Filled at build time from the real scanner and stripper (example.ts).
  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText("33.8568° S, 151.2153° E");
  await expect(example).toContainText("Apple iPhone 15");
  await expect(example).toContainText("0 bytes");
  await expect(example).toContainText("0 items");
  expect(workers).toEqual([]); // the Worker starts with the first file.
  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("shows the on-device line at 1280 and 390 px; no Dropzone state changes its height", async ({
  page,
}) => {
  await open(page);
  await expectOnDeviceZone(page, [EIFFEL]);
});

test("cleans GPS and C2PA fixtures; downloads and ZIP hold no metadata; no file data is sent", async ({
  page,
  cspViolations,
}) => {
  const problems = await open(page);
  const downloads: Download[] = [];

  await expectNoUserDataRequests(page, async () => {
    await fileInput(page).setInputFiles(FILES);
    await expect(announcer(page)).toHaveText("Checked 4 files.");
    await expect(row(page, "sydney.jpg")).toContainText("GPS location");
    await expect(row(page, "sydney.jpg")).toContainText("Content Credentials (C2PA)");
    await expect(row(page, "c2pa.png")).toContainText("Content Credentials (C2PA)");
    await expect(row(page, "eiffel.png")).toContainText("GPS location");
    await expect(row(page, "rio.webp")).toContainText("GPS location");
    await expectNoAxeViolations(page);

    await page.getByRole("button", { name: "Remove metadata" }).click();
    await expect(announcer(page)).toHaveText("Cleaned and verified 4 files.");
    for (const { name } of FILES) {
      await expect(row(page, name)).toContainText(
        "Verified: no location, camera, date or author metadata left.",
      );
      const pending = page.waitForEvent("download");
      await row(page, name)
        .getByRole("button", { name: `Download ${name}` })
        .click();
      downloads.push(await pending);
    }
    const pendingZip = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download all (ZIP)" }).click();
    downloads.push(await pendingZip);
    await expect(page.getByText("ZIP ready: images-without-metadata.zip.")).toBeVisible();
    await expectNoAxeViolations(page);
  });

  const zip = downloads.pop();
  if (!zip) throw new Error("no ZIP download");
  for (const [i, download] of downloads.entries()) {
    const file = FILES[i];
    if (!file) throw new Error(`no fixture for download ${i}`);
    // ASCII names without spaces: no browser rewrites them.
    expect(download.suggestedFilename()).toBe(file.name);
    expect((await cleanBytes(download)).length).toBeLessThan(file.buffer.length);
  }
  expect(zip.suggestedFilename()).toBe("images-without-metadata.zip");
  const entries = readZip(readFileSync(await zip.path()));
  expect(entries.map((entry) => entry.name)).toEqual(FILES.map((file) => file.name));
  for (const entry of entries) {
    expect(verifyClean(readMetadata(new Uint8Array(entry.data)))).toEqual({ ok: true });
  }
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("the data table and limits fit a 360 px screen without sideways scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  const table = page.locator('[data-section="how-it-works"] table');
  await expect(table.getByRole("columnheader")).toHaveText([
    "Data type",
    "What it is",
    "Example",
    "Removed or kept",
  ]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const box = await table.boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(360);
  await expect(page.getByRole("heading", { level: 2, name: "Limits" })).toBeVisible();
});

// The HEIC refusal links HEIC to JPG only while that page is live (ToolIsland passes the registry's
// path); in R1 it isn't, so the refusal is plain text.
test("links the resizer as next step, without claiming settings, and the converters", async ({
  page,
}) => {
  await open(page);
  const next = page.locator("section.next-step");
  await expect(next.getByRole("link", { name: "Resize Image" })).toHaveAttribute(
    "href",
    /\/resize-image\/$/,
  );
  await expect(next).toContainText(
    "Files are not passed between tools, so add your file again there.",
  );
  await expect(next).not.toContainText("current settings");
  for (const name of ["PNG to JPG Converter", "Image Converter", "JPG to PNG Converter"]) {
    await expect(page.getByRole("link", { name, exact: true }).first()).toBeVisible();
  }
});

test("refuses a HEIC photo in plain text while HEIC to JPG is not live", async ({ page }) => {
  test.skip(isBuilt("/heic-to-jpg/"), "HEIC to JPG is live");
  await open(page);
  await fileInput(page).setInputFiles([
    { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: HEIC },
  ]);
  const heic = row(page, "IMG_0001.HEIC");
  await expect(heic).toContainText(
    "This is a HEIC photo, which this tool can't clean. Convert it to JPG first, then add the JPG here.",
  );
  await expect(heic.getByRole("link")).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test("links a HEIC photo to the live HEIC to JPG page", async ({ page }) => {
  test.skip(!isBuilt("/heic-to-jpg/"), "HEIC to JPG is not live in this release");
  await open(page);
  await fileInput(page).setInputFiles([
    { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: HEIC },
  ]);
  const heic = row(page, "IMG_0001.HEIC");
  await expect(heic).toContainText(
    "This is a HEIC photo, which this tool can't clean. Convert it with HEIC to JPG first: the JPG it makes has no metadata.",
  );
  const link = heic.getByRole("link", { name: "HEIC to JPG" });
  await expect(link).toHaveAttribute("href", "/heic-to-jpg/");
  await expectNoAxeViolations(page);
  await link.click();
  await expect(page).toHaveURL(/\/heic-to-jpg\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "HEIC to JPG" })).toBeVisible();
});

test("sorts the heic.fyi samples by content, not by name", async ({ page, browserName }) => {
  await open(page);
  // By path, as a user picks them; .hif and .heics get no MIME type from Windows Chromium.
  const heicFyi = (name: string) => fileURLToPath(new URL(`heic-fyi/${name}`, FIXTURES));
  const JPEG = synthetic("jpeg-c2pa.jpg");
  const HEIC_TEXT = "This is a HEIC photo, which this tool can't clean.";
  const OTHER_TEXT = "This file isn't a JPG, PNG or WebP image, so it can't be cleaned here.";
  await fileInput(page).setInputFiles([
    heicFyi("exif-gps-date.heic"),
    heicFyi("camera-style-10bit-422.hif"),
    heicFyi("image-sequence.heics"),
    heicFyi("heic-with-jpg-extension.jpg"),
    heicFyi("av1-image.avif"),
  ]);
  await fileInput(page).setInputFiles([
    { name: "jpeg-with-heic-extension.heic", mimeType: "image/heic", buffer: JPEG },
    { name: "scan.tiff", mimeType: "image/tiff", buffer: Buffer.alloc(16) },
  ]);
  for (const name of [
    "exif-gps-date.heic",
    "camera-style-10bit-422.hif",
    "image-sequence.heics",
    "heic-with-jpg-extension.jpg",
  ]) {
    await expect(row(page, name)).toContainText(HEIC_TEXT);
  }
  await expect(row(page, "av1-image.avif")).toContainText(OTHER_TEXT);
  // The dropzone names only the formats the tool cleans, not HEIC or AVIF.
  await expect(page.getByText("scan.tiff was not added")).toHaveText(
    "scan.tiff was not added: choose a file in JPG, PNG or WebP format.",
  );
  const name = "jpeg-with-heic-extension.heic";
  await expect(row(page, name)).toContainText("GPS location");
  await page.getByRole("button", { name: "Remove metadata" }).click();
  await expect(announcer(page)).toHaveText("Cleaned and verified 1 file.");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: `Download ${name}` }).click();
  const download = await pending;
  // Our code hands over the original name, even though the content is a JPEG.
  expect(await downloadNames(page)).toEqual([name]);
  // Firefox itself, not Playwright, saves it under the extension of the Blob's MIME type
  // (image/jpeg): `.jpeg` on Linux (CI), `.jpg` on Windows. Kept on purpose: the saved
  // extension matches the file. Probed 2026-11-10 without Playwright: Firefox 157 (ms-playwright
  // firefox-1555) run headless with a download directory wrote `jpeg-with-heic-extension.jpg` to
  // disk; an application/octet-stream Blob kept `.heic`. Chromium and WebKit keep the name.
  expect(download.suggestedFilename()).toMatch(
    browserName === "firefox"
      ? /^jpeg-with-heic-extension\.jpe?g$/
      : /^jpeg-with-heic-extension\.heic$/,
  );
  const bytes = await cleanBytes(download);
  expect(readMetadata(new Uint8Array(bytes)).format).toBe("jpeg");
});

test("works by keyboard: choose, clean and download", async ({ page }) => {
  // The listener goes in before navigation: added later, a key press can reach the page first
  // and the chooser opens unintercepted (dev-exif-remover.spec.ts).
  const chooser = page.waitForEvent("filechooser");
  await open(page);

  async function tabTo(name: string): Promise<void> {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() =>
        document.activeElement?.textContent?.replace(/\s+/g, " ").trim(),
      );
      if (focused === name) return;
    }
    throw new Error(`"${name}" not reached with Tab`);
  }

  await tabTo("Choose images");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles([EIFFEL]);
  await expect(announcer(page)).toHaveText("Checked 1 file.");
  await tabTo("Remove metadata");
  await page.keyboard.press("Enter");
  await expect(announcer(page)).toHaveText("Cleaned and verified 1 file.");
  await tabTo("Download eiffel.png");
  const pending = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  await cleanBytes(await pending);
});

test.describe("iPhone captures", () => {
  const jpeg = device("iphone-jpeg-gps.jpg");
  // The 48 MP file is not sourced yet (device/README.md); the HEIC test runs on the files present.
  const heics = [device("iphone-heic-12mp-gps.heic"), device("iphone-heic-48mp.heic")].filter(
    (file) => existsSync(file),
  );

  test("cleans the iPhone JPEG with GPS; the download holds no metadata", async ({ page }) => {
    test.skip(!existsSync(jpeg), T034);
    await open(page);
    await expectNoUserDataRequests(page, async () => {
      // By path: a buffer makes Playwright build the File in page JS.
      await fileInput(page).setInputFiles(jpeg);
      await expect(announcer(page)).toHaveText("Checked 1 file.");
      await expect(row(page, "iphone-jpeg-gps.jpg")).toContainText("GPS location");
      await page.getByRole("button", { name: "Remove metadata" }).click();
      await expect(announcer(page)).toHaveText("Cleaned and verified 1 file.");
      const pending = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download iphone-jpeg-gps.jpg" }).click();
      await cleanBytes(await pending);
    });
  });

  test("names the iPhone HEIC files as HEIC", async ({ page }) => {
    test.skip(heics.length === 0, T034);
    await open(page);
    await fileInput(page).setInputFiles(heics);
    for (const file of heics) {
      const name = file.split(/[\\/]/).pop() ?? file;
      await expect(row(page, name)).toContainText("This is a HEIC photo");
    }
  });
});
