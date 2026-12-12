/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Download, Page } from "@playwright/test";
import { readCode128, readEan } from "../../src/lib/barcode/barcode-test-helpers";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The barcode generator's built page: each type, the check digit added and checked, the errors,
// the SVG and PNG downloads read back to their data, the text line and the bar size, the share
// link and Reset, the network check, axe, the keyboard, the hub listings and the narrow layout.
// A download is decoded the way a scanner reads it: the file is drawn on a canvas, one row of
// pixels through the bars is sampled per module and read by symbol widths (the test decoder).
const PAGE = "/barcode-generator/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const type = (page: Page) => field(page, "Barcode type");
const data = (page: Page, label: "Text" | "Number") => field(page, label);
const width = (page: Page) => field(page, "Bar width (px)");
const height = (page: Page) => field(page, "Bar height (px)");
const preview = (page: Page) => page.locator(".result [role='img']");
const note = (page: Page) => page.locator("[data-check]");

/** Clicks a download button; the file's name and bytes. */
async function save(page: Page, name: "Download PNG" | "Download SVG") {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name }).click();
  const file: Download = await pending;
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

/** The image's size and the darkness of each pixel on the row halfway down the given height. */
async function rowOf(page: Page, bytes: Buffer, mime: "image/png" | "image/svg+xml", y: number) {
  const helper = await page.context().newPage();
  try {
    await helper.setContent("<!doctype html><title>read</title>");
    return await helper.evaluate(
      async ({ base64, mime, y }) => {
        const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], {
          type: mime,
        });
        const image = new Image();
        image.src = URL.createObjectURL(blob);
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("no canvas");
        context.imageSmoothingEnabled = false;
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, y, canvas.width, 1).data;
        const dark: number[] = [];
        for (let x = 0; x < canvas.width; x++) dark.push(pixels[x * 4] ?? 255);
        return { width: canvas.width, height: canvas.height, dark };
      },
      { base64: bytes.toString("base64"), mime, y },
    );
  } finally {
    await helper.close();
  }
}

/** Samples a row at the centre of each module: 1 for a dark module. */
function modulesOf(dark: readonly number[], moduleWidth: number): Uint8Array {
  const modules = new Uint8Array(Math.round(dark.length / moduleWidth));
  for (let i = 0; i < modules.length; i++) {
    const x = Math.floor((i + 0.5) * moduleWidth);
    modules[i] = (dark[x] ?? 255) < 128 ? 1 : 0;
  }
  return modules;
}

/** The bars' middle row: below the 2-module top margin, halfway down the bars. */
const barRow = (moduleWidth: number, barHeight: number) =>
  2 * moduleWidth + Math.floor(barHeight / 2);

test("shows the barcode page: sections, computed example, sources, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page).toHaveTitle("Barcode Generator: UPC, EAN-13 and Code 128 to SVG or PNG");
  await expect(page.getByRole("heading", { level: 1, name: "Barcode Generator" })).toBeVisible();
  for (const name of [
    "How to make a barcode",
    "Which barcode type to use",
    "Make a UPC barcode for a product",
    "Where retail barcode numbers come from",
    "How the check digit is calculated",
    "Barcode or QR code?",
    "Printing a barcode that scans",
    "Limits",
    "Your data stays on your device",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The worked example, computed at build time from GS1's check-digit examples.
  const main = page.locator("main");
  await expect(main).toContainText("the sum is 57, so the check digit is 3: 6291041500213");
  await expect(main).toContainText("the sum is 60, so the check digit is 0");
  await expect(main).toContainText("9638507 becomes 96385074");
  await expect(main).toContainText(
    "132 modules wide (a module is the width of the narrowest bar), so 396 px at a Bar width of 3 px",
  );
  await expect(main).toContainText("does not issue numbers");
  await expect(main).not.toContainText("{{");

  await expect(preview(page)).toHaveAttribute("aria-label", "Code 128 barcode: SKU-1042");
  await expect(note(page)).toHaveCount(0);

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs).toHaveLength(4);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  const webkitSelects = cspViolations.filter(
    (v) =>
      v.effectiveDirective === "style-src-attr" && v.blockedURI === "inline" && v.sample === "",
  );
  expect(cspViolations.filter((v) => !webkitSelects.includes(v))).toEqual([]);
  expect(problems).toEqual([]);
});

test("draws each type and downloads a PNG and an SVG that read back to the data", async ({
  page,
}) => {
  const problems = await openTool(page, PAGE, "");

  // EAN-13: the sample swaps in, and the tool adds the check digit.
  await type(page).selectOption("ean13");
  await expect(data(page, "Number")).toHaveValue("629104150021");
  await expect(note(page)).toHaveText("Check digit 3 added.");
  const ean = await save(page, "Download PNG");
  expect(ean.name).toBe("barcode-ean-13.png");
  const eanRow = await rowOf(page, ean.bytes, "image/png", barRow(3, 100));
  expect(readEan(modulesOf(eanRow.dark, 3), "ean13")).toBe("6291041500213");

  // UPC-A typed with its check digit: checked, and drawn as a UPC-A.
  await type(page).selectOption("upca");
  await data(page, "Number").fill("6141-4121-0220");
  await expect(note(page)).toHaveText("Check digit 0 is correct.");
  const upc = await save(page, "Download SVG");
  expect(upc.name).toBe("barcode-upc-a.svg");
  const upcRow = await rowOf(page, upc.bytes, "image/svg+xml", barRow(3, 100));
  expect(readEan(modulesOf(upcRow.dark, 3), "upca")).toBe("614141210220");

  // EAN-8: typed data is kept when the type changes.
  await type(page).selectOption("ean8");
  await expect(data(page, "Number")).toHaveValue("6141-4121-0220");
  await data(page, "Number").fill("9638507");
  await expect(note(page)).toHaveText("Check digit 4 added.");
  const short = await save(page, "Download PNG");
  const shortRow = await rowOf(page, short.bytes, "image/png", barRow(3, 100));
  expect(readEan(modulesOf(shortRow.dark, 3), "ean8")).toBe("96385074");
  await expect(page.locator("[data-announcer]")).toHaveText("Download started: barcode-ean-8.png.");

  // Back to Code 128: the EAN-8 sample swaps back, then text as typed, in both files.
  await type(page).selectOption("code128");
  await expect(data(page, "Text")).toHaveValue("SKU-1042");
  await data(page, "Text").fill("Item 42 / Shelf 7B: 1000000");
  await expect(preview(page)).toHaveAttribute(
    "aria-label",
    "Code 128 barcode: Item 42 / Shelf 7B: 1000000",
  );
  const png = await save(page, "Download PNG");
  expect(png.name).toBe("barcode-code-128.png");
  expect([...png.bytes.subarray(1, 4)].map((b) => String.fromCharCode(b)).join("")).toBe("PNG");
  const pngRow = await rowOf(page, png.bytes, "image/png", barRow(3, 100));
  expect(readCode128(modulesOf(pngRow.dark, 3))).toBe("Item 42 / Shelf 7B: 1000000");
  const svg = await save(page, "Download SVG");
  expect(svg.name).toBe("barcode-code-128.svg");
  const svgRow = await rowOf(page, svg.bytes, "image/svg+xml", barRow(3, 100));
  expect(svgRow.width).toBe(pngRow.width);
  expect(readCode128(modulesOf(svgRow.dark, 3))).toBe("Item 42 / Shelf 7B: 1000000");

  expect(problems).toEqual([]);
});

test("shows specific errors under the field and removes the barcode", async ({ page }) => {
  await openTool(page, PAGE, "");
  await type(page).selectOption("ean13");
  await data(page, "Number").fill("6291041500215");
  await expect(
    page.getByText(
      "The check digit should be 3, not 5. Compare the number with where it came from.",
    ),
  ).toBeVisible();
  await expect(data(page, "Number")).toHaveAttribute("aria-invalid", "true");
  await expect(preview(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download PNG" })).toHaveCount(0);
  await data(page, "Number").fill("12345");
  await expect(page.getByText("Enter 12 digits, or 13 with the check digit.")).toBeVisible();

  await type(page).selectOption("code128");
  await data(page, "Text").fill("Café");
  await expect(
    page.getByText(
      "Code 128 cannot hold these characters: é. Use letters A to Z and a to z, digits, spaces and US keyboard symbols.",
    ),
  ).toBeVisible();
  await data(page, "Text").fill("Cafe");
  await width(page).fill("11");
  await expect(page.getByText("Enter a whole number from 1 to 10.")).toBeVisible();
  await width(page).fill("2");
  await expect(preview(page)).toBeVisible();
});

test("sizes the PNG by bar width and height, with or without the text", async ({ page }) => {
  await openTool(page, PAGE, "");
  await type(page).selectOption("ean8");
  await width(page).fill("5");
  await height(page).fill("40");
  await page.getByLabel("Show the text under the bars").uncheck();
  const file = await save(page, "Download PNG");
  const row = await rowOf(page, file.bytes, "image/png", barRow(5, 40));
  // 7 + 67 + 7 modules at 5 px; 40 px of bars and a 2-module margin above and below.
  expect(row.width).toBe(81 * 5);
  expect(row.height).toBe(40 + 4 * 5);
  expect(readEan(modulesOf(row.dark, 5), "ean8")).toBe("96385074");
  await expect(preview(page).locator("text")).toHaveCount(0);

  await page.getByLabel("Show the text under the bars").check();
  await expect(preview(page).locator("text")).toHaveCount(8);
  const withText = await save(page, "Download PNG");
  const tall = await rowOf(page, withText.bytes, "image/png", barRow(5, 40));
  // The text line adds 10 modules.
  expect(tall.height).toBe(40 + 4 * 5 + 10 * 5);
});

test("the share link restores every input, and Reset clears it", async ({ page }) => {
  await openTool(page, PAGE, "");
  await type(page).selectOption("upca");
  await data(page, "Number").fill("03600029145");
  await width(page).fill("4");
  await height(page).fill("120");
  await page.getByLabel("Show the text under the bars").uncheck();
  // Typing alone never writes the data to the address.
  expect(new URL(page.url()).hash).toBe("");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect
    .poll(() => fragment(page))
    .toEqual({ v: "1", t: "upca", d: "03600029145", w: "4", b: "120", h: "0" });

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(type(restored)).toHaveValue("upca");
  await expect(data(restored, "Number")).toHaveValue("03600029145");
  await expect(width(restored)).toHaveValue("4");
  await expect(height(restored)).toHaveValue("120");
  await expect(restored.getByLabel("Show the text under the bars")).not.toBeChecked();
  await expect(note(restored)).toHaveText("Check digit 2 added.");
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await height(page).fill("90");
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // Invalid inputs make no link.
  await width(page).fill("0");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Fix the errors above to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(type(page)).toHaveValue("code128");
  await expect(data(page, "Text")).toHaveValue("SKU-1042");
  expect(new URL(page.url()).hash).toBe("");

  const broken = await page.context().newPage();
  await broken.goto(`${PAGE}#v=1&t=qr&w=4`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await expect(width(broken)).toHaveValue("4");
  await broken.close();
});

test("works by keyboard: choose the type, type, toggle the text and download", async ({
  page,
  browserName,
}) => {
  await openTool(page, PAGE, "");
  await type(page).focus();
  // An arrow key on a closed select picks the next option in Chromium; WebKit opens its native
  // list instead, which the page cannot drive, so it picks the option directly.
  if (browserName === "chromium") await page.keyboard.press("ArrowDown");
  else await type(page).selectOption("ean13");
  await expect(type(page)).toHaveValue("ean13");
  await page.keyboard.press("Tab");
  await expect(data(page, "Number")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("400638133331");
  await expect(note(page)).toHaveText("Check digit 3 added.");
  await page.keyboard.press("Tab");
  await expect(width(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(height(page)).toBeFocused();
  await page.keyboard.press("Tab");
  const text = page.getByLabel("Show the text under the bars");
  await expect(text).toBeFocused();
  await page.keyboard.press("Space");
  await expect(text).not.toBeChecked();
  await expect(preview(page).locator("text")).toHaveCount(0);

  await page.getByRole("button", { name: "Download SVG" }).focus();
  const pending = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await pending).suggestedFilename()).toBe("barcode-ean-13.svg");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, "");
  await expectNoUserDataRequests(page, async () => {
    await data(page, "Text").fill("PRIVATE-LABEL-9931");
    await expect(preview(page)).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
    await save(page, "Download PNG");
    await save(page, "Download SVG");
  });
});

test("is listed on the QR hub and linked from the QR generator and the Business hub", async ({
  page,
}) => {
  await page.goto("/qr/");
  await expect(
    page.getByRole("heading", { level: 1, name: "QR code and barcode tools" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Barcode Generator/ }).first()).toBeVisible();
  for (const path of ["/qr-code-generator/", "/business/"]) {
    await page.goto(path);
    await expect(
      page.locator("main").getByRole("link", { name: "barcode generator", exact: true }).first(),
    ).toHaveAttribute("href", PAGE);
  }
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "");
});
