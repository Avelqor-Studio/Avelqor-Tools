/// <reference types="node" />
import { readFileSync } from "node:fs";
import { readIco } from "../../src/lib/image/ico";
import {
  announcer,
  converterTests,
  downloadOf,
  fileInput,
  fixture,
  openConverter,
} from "./helpers/converter";
import { expect, test } from "./helpers/fixtures";

// The PNG to ICO page: the shared converter checks
// (helpers/converter.ts) with a non-square logo and the default sizes, each ICO entry read back as
// a clean PNG of its size, and the size choice.
converterTests({
  path: "/png-to-ico/",
  title: "PNG to ICO Converter: Multi-Size Favicon and App Icons",
  h1: "PNG to ICO Converter",
  output: "ico",
  example: {
    upload: fixture("png-alpha-text.png", "logo.png"),
    outputs: ["logo.ico"],
    bytes: 2314,
  },
  exampleText: ["logo.ico", "16, 32 and 48 px"],
  resultText: "16, 32 and 48 px",
  notes: ["Not square, so it was centered on a transparent square."],
  second: fixture("photo-alpha.png", "card.png"),
  wrong: {
    upload: fixture("photo.jpg", "photo.jpg"),
    text: "This file is in JPG format. Use Image converter instead.",
    link: "Image converter",
  },
  size: { width: 48, height: 48 },
  zip: "png-to-ico.zip",
});

test("writes the sizes chosen, and needs at least one", async ({ page }) => {
  await openConverter(page, "/png-to-ico/");
  await fileInput(page).setInputFiles([fixture("photo-alpha.png", "card.png")]);
  for (const size of ["32 × 32", "48 × 48"]) await page.getByLabel(size).uncheck();
  await page.getByLabel("256 × 256").check();
  await page.getByRole("button", { name: "Convert 1 image" }).click();
  await expect(announcer(page)).toHaveText("Converted 1 image.");
  const download = await downloadOf(page, "card.png", "card.ico");
  const entries = readIco(new Uint8Array(readFileSync(await download.path()))) ?? [];
  expect(entries.map((entry) => entry.size)).toEqual([16, 256]);
  for (const size of ["16 × 16", "256 × 256"]) await page.getByLabel(size).uncheck();
  await expect(page.getByText("Choose at least one size.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Convert/ })).toBeDisabled();
  // The group is described by the hint and the error, which sits in a live region.
  const group = page.getByRole("group", { name: "Icon sizes" });
  await expect(group).toHaveAccessibleDescription(
    "Smaller sizes are resized from the largest. Choose at least one size.",
  );
  await expect(page.locator("[data-ico-error]")).toHaveAttribute("role", "status");
  await page.getByLabel("16 × 16").check();
  await expect(page.locator("[data-ico-error]")).toHaveText("");
  await expect(group).toHaveAccessibleDescription("Smaller sizes are resized from the largest.");
});
