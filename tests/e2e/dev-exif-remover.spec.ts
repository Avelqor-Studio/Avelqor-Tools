/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Download, Locator, Page } from "@playwright/test";
import { readMetadata } from "../../src/lib/image/metadata/read";
import { verifyClean } from "../../src/lib/image/metadata/verify";
import { expectNoAxeViolations } from "./helpers/axe";
import { downloadNames, recordDownloadNames } from "./helpers/downloads";
import { expect, test } from "./helpers/fixtures";
import { readZip } from "./helpers/zip-reader";

// Runs in `dev-pages` (Chromium) and `dev-pages-webkit` against `astro dev`, on the island from
// ExifRemover.svelte inside ToolLayout, with its real Worker and the ZIP Worker. Inputs
// are the synthetic fixtures and bytes built here; every download is re-parsed in Node
// with the same scanner and verification rule. exif-remover.spec.ts covers the built page and its network check.
const PREVIEW = "/dev/exif-remover/";
const SYNTHETIC = new URL("../fixtures/images/synthetic/", import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, SYNTHETIC));

const EIFFEL = {
  name: "eiffel.png",
  mimeType: "image/png",
  buffer: fixture("png-exif-xmp-icc.png"),
};
const RIO = { name: "rio.webp", mimeType: "image/webp", buffer: fixture("webp-exif-xmp-icc.webp") };
const FILES = [
  { name: "Sydney İç.jpg", mimeType: "image/jpeg", buffer: fixture("jpeg-c2pa.jpg") },
  EIFFEL,
  { name: "c2pa.png", mimeType: "image/png", buffer: fixture("png-c2pa.png") },
  RIO,
];
const HEIC = Buffer.concat([
  Buffer.from([0, 0, 0, 20]),
  Buffer.from("ftypheic"),
  Buffer.alloc(4),
  Buffer.from("mif1"),
]);

async function open(page: Page, path = PREVIEW) {
  const workers: string[] = [];
  const problems: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await recordDownloadNames(page);
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return { workers, problems };
}

const fileInput = (page: Page) => page.locator('input[type="file"]');
const announcer = (page: Page) => page.locator("[data-announcer]");
const row = (page: Page, name: string) =>
  page.locator("li").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });

async function verifiedBytes(download: Download): Promise<Buffer> {
  const bytes = readFileSync(await download.path());
  expect(verifyClean(readMetadata(new Uint8Array(bytes)))).toEqual({ ok: true });
  return bytes;
}

test("checks, cleans and verifies every fixture; downloads keep their names", async ({
  page,
  cspViolations,
}) => {
  const { workers, problems } = await open(page);
  expect(workers).toEqual([]); // the Worker starts with the first file.

  await fileInput(page).setInputFiles(FILES);
  await expect(announcer(page)).toHaveText("Checked 4 files.");
  expect(workers).toHaveLength(1);
  const sydney = row(page, "Sydney İç.jpg");
  for (const text of ["GPS location", "Avelqor Synthetic Fixture", "2026:11:01 12:00:00 +00:00"]) {
    await expect(sydney).toContainText(text);
  }
  await expect(sydney).toContainText("Content Credentials (C2PA)");
  await expect(sydney).toContainText("Embedded thumbnail");
  await expect(row(page, "eiffel.png")).toContainText("XMP metadata");
  await expect(row(page, "c2pa.png")).not.toContainText("Location");
  await expectNoAxeViolations(page);

  await page.getByRole("button", { name: "Remove metadata" }).click();
  await expect(announcer(page)).toHaveText("Cleaned and verified 4 files.");
  await expect(page.getByRole("heading", { level: 2, name: "Your images" })).toBeFocused();
  for (const { name } of FILES) {
    await expect(row(page, name)).toContainText(
      "Verified: no location, camera, date or author metadata left.",
    );
  }
  await expect(row(page, "eiffel.png")).toContainText("Kept: color profile.");
  await expect(row(page, "c2pa.png")).not.toContainText("Kept:");
  await expectNoAxeViolations(page);

  for (const { name, buffer } of FILES) {
    const pending = page.waitForEvent("download");
    await row(page, name)
      .getByRole("button", { name: `Download ${name}` })
      .click();
    const download = await pending;
    // End to end only for an ASCII name without spaces, which no browser rewrites.
    if (name === EIFFEL.name) expect(download.suggestedFilename()).toBe(name);
    const bytes = await verifiedBytes(download);
    expect(bytes.length).toBeLessThan(buffer.length);
  }
  // The original names, Unicode and spaces included, as handed to the browser.
  expect(await downloadNames(page)).toEqual(FILES.map((file) => file.name));

  const pendingZip = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download all (ZIP)" }).click();
  const zip = await pendingZip;
  expect(zip.suggestedFilename()).toBe("images-without-metadata.zip");
  await expect(page.getByText("ZIP ready: images-without-metadata.zip.")).toBeVisible();
  const entries = readZip(readFileSync(await zip.path()));
  expect(entries.map((entry) => entry.name)).toEqual(FILES.map((file) => file.name));
  for (const entry of entries) {
    expect(verifyClean(readMetadata(new Uint8Array(entry.data)))).toEqual({ ok: true });
  }

  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("reveals coordinates only on request", async ({ page }) => {
  await open(page);
  await fileInput(page).setInputFiles([EIFFEL]);
  const eiffel = row(page, "eiffel.png");
  const reveal = eiffel.getByRole("button", { name: "Show coordinates" });
  await expect(reveal).toHaveAttribute("aria-expanded", "false");
  expect(await page.content()).not.toContain("48.858222");
  await reveal.click();
  await expect(eiffel).toContainText("48.858222° N, 2.294500° E");
  await expect(eiffel).toContainText("Altitude: 35 m");
  const hide = eiffel.getByRole("button", { name: "Hide coordinates" });
  await expect(hide).toHaveAttribute("aria-expanded", "true");
  await expectNoAxeViolations(page);
  await hide.click();
  await expect(eiffel).not.toContainText("48.858222");
});

test("explains files it can't clean and blocks their download", async ({ page }) => {
  await open(page);
  const jpeg = fixture("jpeg-c2pa.jpg");
  await fileInput(page).setInputFiles([
    { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: HEIC },
    { name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") },
    { name: "cut.jpg", mimeType: "image/jpeg", buffer: jpeg.subarray(0, 240_000) },
  ]);
  await expect(announcer(page)).toHaveText("Checked 1 file. 2 files can't be cleaned here.");
  await expect(row(page, "IMG_0001.HEIC")).toContainText(
    "This is a HEIC photo, which this tool can't clean. Convert it to JPG first",
  );
  await expect(row(page, "IMG_0001.HEIC").getByRole("link")).toHaveCount(0);
  await expect(row(page, "notes.jpg")).toContainText("isn't a JPG, PNG or WebP image");
  await expect(row(page, "cut.jpg")).toContainText("this list may be incomplete");

  await page.getByRole("button", { name: "Remove metadata" }).click();
  await expect(announcer(page)).toHaveText(
    "Cleaned and verified 0 files. 1 file could not be cleaned.",
  );
  await expect(row(page, "cut.jpg")).toContainText("damaged or incomplete");
  await expect(page.getByRole("button", { name: /^Download/ })).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test("links HEIC files to HEIC to JPG once that page is passed in", async ({ page }) => {
  await open(page, `${PREVIEW}heic-link/`);
  await fileInput(page).setInputFiles([
    { name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: HEIC },
  ]);
  const link = row(page, "IMG_0001.HEIC").getByRole("link", { name: "HEIC to JPG" });
  await expect(link).toHaveAttribute("href", "/heic-to-jpg/");
});

test("sends file data nowhere: every request is a same-origin GET without a body", async ({
  page,
}) => {
  await open(page);
  const origin = new URL(page.url()).origin;
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    const external = url.protocol.startsWith("http") && url.origin !== origin;
    if (external || request.method() !== "GET" || request.postData() !== null) {
      requests.push(`${request.method()} ${request.url()}`);
    }
  });
  await fileInput(page).setInputFiles(FILES);
  await expect(announcer(page)).toHaveText("Checked 4 files.");
  await row(page, "eiffel.png").getByRole("button", { name: "Show coordinates" }).click();
  await page.getByRole("button", { name: "Remove metadata" }).click();
  await expect(announcer(page)).toHaveText("Cleaned and verified 4 files.");
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download all (ZIP)" }).click();
  await pending;
  expect(requests).toEqual([]);
});

test("reflows at 360 px without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  const long = `${"very-long-file-name-without-spaces-".repeat(4)}photo.png`;
  await fileInput(page).setInputFiles([{ ...EIFFEL, name: long }]);
  await expect(announcer(page)).toHaveText("Checked 1 file.");
  await row(page, long).getByRole("button", { name: "Show coordinates" }).click();
  await page.getByRole("button", { name: "Remove metadata" }).click();
  await expect(announcer(page)).toHaveText("Cleaned and verified 1 file.");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("works with the keyboard alone", async ({ page }) => {
  // Playwright turns on file chooser interception when the first listener is added; a key press
  // sent right after can reach the page first, and the chooser then opens unintercepted (7 of 20
  // runs failed that way, 30 of 30 passed with the listener added before navigation). Tab reaches
  // buttons in Playwright's WebKit on Windows and Linux, so this runs in both engines.
  const chooser = page.waitForEvent("filechooser");
  await open(page);

  /** Tabs to the button named `name`; "Shift+Tab" searches backward. */
  async function tabTo(name: string, key: "Tab" | "Shift+Tab" = "Tab"): Promise<void> {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(key);
      const focused = await page.evaluate(() =>
        document.activeElement?.textContent?.replace(/\s+/g, " ").trim(),
      );
      if (focused === name) return;
    }
    throw new Error(`"${name}" not reached with Tab`);
  }

  await tabTo("Choose images");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles([EIFFEL, RIO]);
  await expect(announcer(page)).toHaveText("Checked 2 files.");

  await tabTo("Remove metadata");
  await page.keyboard.press("Enter");
  await expect(announcer(page)).toHaveText("Cleaned and verified 2 files.");
  await expect(page.getByRole("heading", { level: 2, name: "Your images" })).toBeFocused();

  await tabTo("Show coordinates");
  await page.keyboard.press("Enter");
  await expect(row(page, "eiffel.png")).toContainText("48.858222° N");

  await tabTo("Download eiffel.png");
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toBe("eiffel.png");

  // Backward: forward from the file rows wraps through the whole page, whose length grows with
  // every live tool listed in the site chrome.
  await tabTo("Download all (ZIP)", "Shift+Tab");
  const zip = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await zip).suggestedFilename()).toBe("images-without-metadata.zip");
});

// WCAG 2.4.3: Remove unmounts the focused button, so focus moves to the next
// file's Remove, else the previous one, else the file picker; "Remove all files" to the picker.
// Keyboard only, the chooser listener added before navigation as above.
test.describe("focus after Remove", () => {
  const C2PA = { name: "c2pa.png", mimeType: "image/png", buffer: fixture("png-c2pa.png") };
  const picker = (page: Page) => page.getByRole("button", { name: "Choose images", exact: true });
  const removeButton = (page: Page, name: string) =>
    page.getByRole("button", { name: `Remove ${name}`, exact: true });

  async function tabTo(page: Page, target: Locator): Promise<void> {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await target.evaluate((el) => el === document.activeElement)) return;
    }
    throw new Error("target not reached with Tab");
  }

  async function addWithKeyboard(page: Page, files: (typeof EIFFEL)[]): Promise<void> {
    const chooser = page.waitForEvent("filechooser");
    await open(page);
    await tabTo(page, picker(page));
    await page.keyboard.press("Enter");
    await (await chooser).setFiles(files);
    await expect(announcer(page)).toHaveText(`Checked ${files.length} files.`);
  }

  test("moves to the next file, then the previous one, then the picker", async ({ page }) => {
    await addWithKeyboard(page, [EIFFEL, RIO, C2PA]);

    await tabTo(page, removeButton(page, "rio.webp"));
    await page.keyboard.press("Enter");
    await expect(row(page, "rio.webp")).toHaveCount(0);
    await expect(removeButton(page, "c2pa.png")).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(row(page, "c2pa.png")).toHaveCount(0);
    await expect(removeButton(page, "eiffel.png")).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 2, name: "Your images" })).toHaveCount(0);
    await expect(picker(page)).toBeFocused();
  });

  test("moves to the picker after Remove all files", async ({ page }) => {
    await addWithKeyboard(page, [EIFFEL, RIO]);

    await tabTo(page, page.getByRole("button", { name: "Remove all files", exact: true }));
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 2, name: "Your images" })).toHaveCount(0);
    await expect(picker(page)).toBeFocused();
  });
});
