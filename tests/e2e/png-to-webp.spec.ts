/// <reference types="node" />
import { converterTests, fileInput, fixture, openConverter } from "./helpers/converter";
import { expect, test } from "./helpers/fixtures";

// The PNG to WebP page: the shared converter checks (helpers/converter.ts)
// with this page's preset, worked example and refusals.
converterTests({
  path: "/png-to-webp/",
  title: "PNG to WebP Converter (JPG Too): Smaller Images",
  h1: "PNG to WebP Converter",
  output: "webp",
  example: {
    upload: fixture("photo-alpha.png", "landscape.png"),
    outputs: ["landscape.webp"],
    bytes: 28686,
  },
  exampleText: ["landscape.webp", "13% of the PNG"],
  second: fixture("photo.jpg", "holiday.jpg"),
  wrong: {
    upload: fixture("gif-still.gif", "banner.gif"),
    text: "This file is in GIF format. Use Image converter instead.",
    link: "Image converter",
  },
  size: { width: 800, height: 600 },
  zip: "png-to-webp.zip",
});

// Where the canvas can't write WebP (Safari), the page says so and converts nothing.
// Simulated here by a canvas whose toDataURL ignores WebP, as such a browser's does.
test("says plainly when the browser can't save WebP, and converts nothing", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (this: HTMLCanvasElement, type?: string) {
      return original.call(this, type === "image/webp" ? "image/png" : type);
    };
  });
  await openConverter(page, "/png-to-webp/");
  await expect(page.locator("[data-webp-unsupported]")).toHaveText(
    "This browser can't save WebP files. Current Chrome, Edge and Firefox can; Safari can't.",
  );
  await fileInput(page).setInputFiles([fixture("photo-alpha.png", "landscape.png")]);
  await expect(page.getByRole("button", { name: "Convert images" })).toBeDisabled();
});
