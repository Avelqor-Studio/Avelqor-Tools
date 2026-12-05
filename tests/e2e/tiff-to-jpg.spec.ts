/// <reference types="node" />
import { readFileSync } from "node:fs";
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

// The TIFF to JPG page: the shared converter checks
// (helpers/converter.ts) with a 3-page scan, each page its own JPG; the second file is stored
// sideways with Orientation 6 and must come out upright. Compressions and pixel layouts are
// covered by src/lib/image/decoders/tiff.test.ts.
converterTests({
  path: "/tiff-to-jpg/",
  title: "TIFF to JPG Converter: Multi-Page TIFFs, One JPG per Page",
  h1: "TIFF to JPG Converter",
  output: "jpeg",
  example: {
    upload: fixture("scan-3-pages.tiff", "scan.tiff"),
    outputs: ["scan-page-1.jpg", "scan-page-2.jpg", "scan-page-3.jpg"],
    bytes: 12232,
  },
  exampleText: ["scan-page-1.jpg, scan-page-2.jpg and scan-page-3.jpg", "5% of the TIFF"],
  second: fixture("tiff-exif-orientation-6.tiff", "rotated.tif"),
  wrong: {
    upload: fixture("photo-alpha.png", "card.png"),
    text: "This file is in PNG format. Use PNG to JPG instead.",
    link: "PNG to JPG",
  },
  size: { width: 200, height: 150 },
  zip: "tiff-to-jpg.zip",
});

test("turns a TIFF stored sideways (Orientation 6) upright", async ({ page }) => {
  await openConverter(page, "/tiff-to-jpg/");
  const upload = fixture("tiff-exif-orientation-6.tiff", "rotated.tif");
  await fileInput(page).setInputFiles([upload]);
  await page.getByRole("button", { name: "Convert 1 image" }).click();
  await expect(announcer(page)).toHaveText("Converted 1 image.");
  const download = await downloadOf(page, "rotated.tif", "rotated.jpg");
  const bytes = new Uint8Array(readFileSync(await download.path()));
  // Stored 120 × 160; upright 160 × 120. No metadata left, not even the Orientation tag.
  expect(checkOutput(bytes, upload.buffer, "jpeg")).toEqual({ width: 160, height: 120 });
});
