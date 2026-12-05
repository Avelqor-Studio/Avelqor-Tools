/// <reference types="node" />
import { converterTests, fileInput, fixture, openConverter } from "./helpers/converter";
import { expect, test } from "./helpers/fixtures";

// The AVIF to JPG page: the shared converter checks (helpers/converter.ts) with
// this page's preset, worked example and refusals; conversions run where the browser decodes AVIF.
converterTests({
  path: "/avif-to-jpg/",
  title: "AVIF to JPG Converter: Turn AVIF Into Shareable JPGs",
  h1: "AVIF to JPG Converter",
  output: "jpeg",
  avif: true,
  example: {
    upload: fixture("photo.avif", "landscape.avif"),
    outputs: ["landscape.jpg"],
    bytes: 32416,
  },
  exampleText: ["landscape.jpg", "about 4 times the AVIF"],
  second: fixture("avif-animated.avif", "animated.avif"),
  wrong: {
    upload: fixture("photo.webp", "holiday.webp"),
    text: "This file is in WebP format. Use WebP to JPG instead.",
    link: "WebP to JPG",
  },
  size: { width: 800, height: 600 },
  zip: "avif-to-jpg.zip",
});

// Where the browser can't decode AVIF, the page says so and refuses AVIF files. Forced
// here by a createImageBitmap that rejects AVIF, as such a browser's does.
test("says plainly when the browser can't open AVIF, and refuses AVIF files", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.createImageBitmap;
    window.createImageBitmap = ((source: ImageBitmapSource, ...rest: never[]) =>
      source instanceof Blob && source.type === "image/avif"
        ? Promise.reject(new DOMException("unsupported", "InvalidStateError"))
        : original(source, ...rest)) as typeof createImageBitmap;
  });
  await openConverter(page, "/avif-to-jpg/");
  const notice =
    "This browser can't open AVIF images. Current Chrome, Edge, Firefox and Safari can.";
  await expect(page.locator("[data-avif-unsupported]")).toHaveText(notice);
  await fileInput(page).setInputFiles([fixture("photo.avif", "landscape.avif")]);
  await expect(page.locator("li").filter({ hasText: "landscape.avif" })).toContainText(notice);
  await expect(page.getByRole("button", { name: "Convert images" })).toBeDisabled();
});
