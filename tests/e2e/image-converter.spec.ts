/// <reference types="node" />
import { readFileSync } from "node:fs";
import { readIco } from "../../src/lib/image/ico";
import {
  announcer,
  checkOutput,
  converterTests,
  downloadOf,
  fileInput,
  fixture,
  openConverter,
} from "./helpers/converter";
import { expect, test } from "./helpers/fixtures";
import { readZip } from "./helpers/zip-reader";

// The image converter hub: the shared converter checks (helpers/converter.ts)
// with a BMP, then a mixed batch (an SVG and a 3-page TIFF) saved as ICO, which starts the ICO
// Worker, the TIFF decoder and the SVG drawing at once, and WebP where the browser saves it.
converterTests({
  path: "/image-converter/",
  title: "Image Converter: 8 Formats to JPG, PNG, WebP or ICO",
  h1: "Image Converter",
  output: "jpeg",
  example: { upload: fixture("bmp-24.bmp", "scan.bmp"), outputs: ["scan.jpg"], bytes: 1946 },
  exampleText: ["scan.jpg", "3% of the BMP"],
  second: fixture("gif-animated.gif", "animated.gif"),
  wrong: {
    upload: { name: "notes.png", mimeType: "image/png", buffer: Buffer.from("just text") },
    text: "This file isn't an image this page can read.",
  },
  size: { width: 160, height: 120 },
  zip: "converted-images.zip",
});

test("saves a mixed batch with an SVG and a 3-page TIFF as ICO", async ({ page }) => {
  await openConverter(page, "/image-converter/");
  await fileInput(page).setInputFiles([
    fixture("svg-logo.svg", "logo.svg"),
    fixture("tiff-lzw-3-pages.tiff", "pages.tiff"),
  ]);
  await expect(page.locator("[data-svg-options]")).toBeVisible();
  await page.getByLabel("Save as").selectOption("ico");
  await expect(page.locator("[data-ico-sizes]")).toBeVisible();
  await page.getByRole("button", { name: "Convert 2 images" }).click();
  await expect(announcer(page)).toHaveText("Converted 2 images.");
  await expect(page.locator("li").filter({ hasText: "pages.tiff" })).toContainText(
    "Page 3 of 3 converted to ICO",
  );
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download all (ZIP)" }).click();
  const zip = readZip(readFileSync(await (await pending).path()));
  expect(zip.map((entry) => entry.name).toSorted()).toEqual([
    "logo.ico",
    "pages-page-1.ico",
    "pages-page-2.ico",
    "pages-page-3.ico",
  ]);
  for (const entry of zip) {
    expect(readIco(new Uint8Array(entry.data))?.map((icon) => icon.size)).toEqual([16, 32, 48]);
  }
});

test("saves WebP where the browser can", async ({ page }) => {
  await openConverter(page, "/image-converter/");
  const webp = page.getByLabel("Save as").locator('option[value="webp"]');
  test.skip((await webp.count()) === 0, "this browser can't save WebP");
  const upload = fixture("photo-alpha.png", "card.png");
  await fileInput(page).setInputFiles([upload]);
  await page.getByLabel("Save as").selectOption("webp");
  await page.getByRole("button", { name: "Convert 1 image" }).click();
  await expect(announcer(page)).toHaveText("Converted 1 image.");
  const download = await downloadOf(page, "card.png", "card.webp");
  const bytes = new Uint8Array(readFileSync(await download.path()));
  expect(checkOutput(bytes, upload.buffer, "webp")).toEqual({ width: 800, height: 600 });
});
