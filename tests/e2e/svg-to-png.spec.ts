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

// The SVG to PNG page: the shared converter checks
// (helpers/converter.ts) with the worked example at 4×, an SVG whose linked resources must never be
// fetched, and an SVG without a size of its own.
converterTests({
  path: "/svg-to-png/",
  title: "SVG to PNG Converter: Pick the Exact Width or Scale",
  h1: "SVG to PNG Converter",
  output: "png",
  example: { upload: fixture("svg-logo.svg", "logo.svg"), outputs: ["logo.png"], bytes: 7324 },
  prepare: (page) =>
    page
      .getByRole("combobox", { name: "Scale" })
      .selectOption("4")
      .then(() => {}),
  exampleText: ["logo.png, 480 × 240 px"],
  second: fixture("svg-external.svg", "linked.svg"),
  wrong: {
    upload: fixture("photo.jpg", "photo.jpg"),
    text: "This file is in JPG format. Use JPG to PNG instead.",
    link: "JPG to PNG",
  },
  size: { width: 480, height: 240 },
  zip: "svg-to-png.zip",
});

test("fetches nothing an SVG links to", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).hostname.endsWith("example.com")) external.push(request.url());
  });
  await openConverter(page, "/svg-to-png/");
  const upload = fixture("svg-external.svg", "linked.svg");
  await fileInput(page).setInputFiles([upload]);
  await page.getByRole("button", { name: "Convert 1 image" }).click();
  await expect(announcer(page)).toHaveText("Converted 1 image.");
  const download = await downloadOf(page, "linked.svg", "linked.png");
  const bytes = new Uint8Array(readFileSync(await download.path()));
  expect(checkOutput(bytes, upload.buffer, "png")).toEqual({ width: 64, height: 64 });
  expect(external).toEqual([]);
});

test("asks for a width when the SVG has no size of its own", async ({ page }) => {
  await openConverter(page, "/svg-to-png/");
  const upload = fixture("svg-no-size.svg", "square.svg");
  await fileInput(page).setInputFiles([upload]);
  await page.getByRole("button", { name: "Convert 1 image" }).click();
  const row = page.locator("li").filter({ hasText: "square.svg" });
  await expect(row).toContainText("This SVG has no size of its own. Choose a width in pixels.");
  await page.getByRole("radio", { name: "Width" }).check();
  await page.getByLabel("Width (px)").fill("300");
  await page.getByRole("button", { name: "Convert 1 image" }).click();
  await expect(announcer(page)).toHaveText("Converted 1 image.");
  const download = await downloadOf(page, "square.svg", "square.png");
  const bytes = new Uint8Array(readFileSync(await download.path()));
  expect(checkOutput(bytes, upload.buffer, "png")).toEqual({ width: 300, height: 300 });
});

test("offers PNG to ICO as the next step, without claiming settings", async ({ page }) => {
  await openConverter(page, "/svg-to-png/");
  const next = page.locator("section.next-step");
  await expect(next.getByRole("link", { name: "Make an icon from your PNG" })).toHaveAttribute(
    "href",
    /\/png-to-ico\/$/,
  );
  await expect(next).toContainText(
    "Files are not passed between tools, so add your file again there.",
  );
});
