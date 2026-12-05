/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Download, Page } from "@playwright/test";
import { headerSize } from "../../src/lib/image/dimensions";
import { isCanvasFormat, sniffImage } from "../../src/lib/image/formats";
import { readMetadata } from "../../src/lib/image/metadata/read";
import { verifyClean } from "../../src/lib/image/metadata/verify";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { iccProfile } from "./helpers/icc";
import { expectNoUserDataRequests } from "./helpers/network";
import { readZip } from "./helpers/zip-reader";

// The image resizer's built page, served by the Pages runtime with _headers applied: the
// page sections and computed worked example, every mode with the real Worker and pica, the batch
// and its ZIP, transparency and enlargement notes, the HEIC refusal, the network check,
// no Worker or WASM request before the first file, axe and keyboard use. Every download
// is read again in Node: its size from the header, no metadata left, and never the source's color
// profile. Chromium's encoder writes its own standard sRGB profile into every file it saves; that
// one is the same for every output, so it carries nothing from the photo.
const PAGE = "/resize-image/";
const FIXTURES = new URL("../fixtures/images/synthetic/", import.meta.url);
const synthetic = (name: string) => readFileSync(new URL(name, FIXTURES));

// Sizes from the files' headers (tests/fixtures/images/README.md); each holds GPS or C2PA data.
const SYDNEY = { name: "sydney.jpg", mimeType: "image/jpeg", buffer: synthetic("jpeg-c2pa.jpg") }; // 1024 × 768
const EIFFEL = {
  name: "eiffel.png",
  mimeType: "image/png",
  buffer: synthetic("png-exif-xmp-icc.png"),
}; // 320 × 240
const RIO = {
  name: "rio.webp",
  mimeType: "image/webp",
  buffer: synthetic("webp-exif-xmp-icc.webp"),
}; // 320 × 240

// Playwright's WebKit reports one style-src-attr violation per <select> under the enforced CSP,
// with this console error (compound-interest.spec.ts, tests/e2e/helpers/loan.ts): dropped in WebKit
// only, and only those.
const WEBKIT_SELECT_REPORT =
  "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive of the Content Security Policy.";
const isWebkit = (page: Page) => page.context().browser()?.browserType().name() === "webkit";

type Violation = { effectiveDirective: string; blockedURI: string; sample: string };

/** No CSP violation but WebKit's own select reports. */
function expectNoCspViolations(page: Page, violations: readonly Violation[]): void {
  const webkit = isWebkit(page);
  const select = (v: Violation) =>
    webkit &&
    v.effectiveDirective === "style-src-attr" &&
    v.blockedURI === "inline" &&
    v.sample === "";
  expect(violations.filter((v) => !select(v))).toEqual([]);
}

async function open(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (message.text() === WEBKIT_SELECT_REPORT && isWebkit(page)) return;
    problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(PAGE);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

const fileInput = (page: Page) => page.locator('input[type="file"]');
const announcer = (page: Page) => page.locator("[data-announcer]");
const row = (page: Page, name: string) =>
  page.locator("li").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });
const resizeButton = (page: Page) => page.getByRole("button", { name: /^Resize \d+ images?$/ });

/** The color profile of a JPG, PNG or WebP file's bytes, or null. */
function profileOf(bytes: Uint8Array): Uint8Array | null {
  const format = sniffImage(bytes);
  if (format === null || format === "heic" || !isCanvasFormat(format)) {
    throw new Error("not a JPG, PNG or WebP file");
  }
  return iccProfile(bytes, format);
}

/**
 * An output's bytes, checked: no metadata left, and no color profile from `source`. Returns the
 * format, the size from the header and the profile the browser wrote, if any.
 */
function checkOutput(bytes: Uint8Array, source: Uint8Array) {
  const format = sniffImage(bytes);
  if (format === null || format === "heic" || !isCanvasFormat(format)) {
    throw new Error("the output is not a JPG, PNG or WebP file");
  }
  expect(verifyClean(readMetadata(bytes))).toEqual({ ok: true });
  const profile = iccProfile(bytes, format);
  const own = profileOf(source);
  if (profile && own) expect(Buffer.compare(profile, own), "the source's profile").not.toBe(0);
  return { format, size: headerSize(format, bytes), profile };
}

async function output(download: Download, source: Uint8Array) {
  const { format, size } = checkOutput(new Uint8Array(readFileSync(await download.path())), source);
  return { format, size };
}

async function downloadRow(page: Page, name: string, saved: string): Promise<Download> {
  const pending = page.waitForEvent("download");
  await row(page, name)
    .getByRole("button", { name: `Download ${saved}` })
    .click();
  return pending;
}

test("shows the tool page, its computed worked example, and starts nothing before a file", async ({
  page,
  cspViolations,
}) => {
  const workers: string[] = [];
  const wasm: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  page.on("request", (request) => {
    if (/\.wasm(\?|$)/.test(request.url())) wasm.push(request.url());
  });
  const problems = await open(page);

  await expect(page).toHaveTitle("Resize Image by Pixels or % – Free Image Resizer");
  await expect(page.getByRole("heading", { level: 1, name: "Resize Image" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Choose images" })).toBeVisible();
  await expect(page.getByText("Resized images don't keep camera or location data.")).toBeVisible();
  // Filled at build time by planResize and downloadNames (example.ts).
  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText("1440 × 1080 px");
  await expect(example).toContainText(
    "The middle 3024 × 3024 px, starting 504 px from the left edge",
  );
  await expect(example).toContainText("IMG_0042-1440x1080.jpg");
  expect(workers).toEqual([]); // the Worker starts with the first resize.
  expect(wasm).toEqual([]);
  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expectNoCspViolations(page, cspViolations);
  expect(problems).toEqual([]);
});

test("resizes in every mode to the exact size, with no metadata left", async ({
  page,
  cspViolations,
}) => {
  const problems = await open(page);
  await fileInput(page).setInputFiles([SYDNEY]);
  const width = page.getByLabel("Width (px)");
  const height = page.getByLabel("Height (px)");

  // Pixels, proportions kept: the height follows the photo's 4:3.
  await width.fill("100");
  await expect(height).toHaveAttribute("placeholder", "Auto");
  await resizeButton(page).click();
  await expect(announcer(page)).toHaveText("Resized 1 image.");
  await expect(row(page, "sydney.jpg").locator("[data-result]")).toContainText(
    "1024 × 768 px → 100 × 75 px",
  );
  expect(
    await output(await downloadRow(page, "sydney.jpg", "sydney-100x75.jpg"), SYDNEY.buffer),
  ).toEqual({
    format: "jpeg",
    size: { width: 100, height: 75 },
  });

  const cases: [
    string,
    (page: Page) => Promise<void>,
    string,
    { width: number; height: number },
  ][] = [
    [
      "Percentage",
      (p) => p.getByLabel("Percentage (%)").fill("25"),
      "sydney-256x192.jpg",
      { width: 256, height: 192 },
    ],
    [
      "Fit within",
      async (p) => {
        await p.getByLabel("Width (px)").fill("200");
        await p.getByLabel("Height (px)").fill("200");
      },
      "sydney-200x150.jpg",
      { width: 200, height: 150 },
    ],
    [
      "Crop to fill",
      async (p) => {
        await p.getByLabel("Width (px)").fill("90");
        await p.getByLabel("Height (px)").fill("120");
      },
      "sydney-90x120.jpg",
      { width: 90, height: 120 },
    ],
  ];
  for (const [mode, fill, saved, size] of cases) {
    await page.getByRole("radio", { name: mode }).check();
    await fill(page);
    await expect(page.getByText("Settings changed. Resize again to apply.")).toBeVisible();
    await page.getByRole("button", { name: "Resize 1 image again" }).click();
    await expect(announcer(page)).toHaveText("Resized 1 image.");
    expect(await output(await downloadRow(page, "sydney.jpg", saved), SYDNEY.buffer), mode).toEqual(
      {
        format: "jpeg",
        size,
      },
    );
  }
  // A preset fills the box.
  await page.getByLabel("Common sizes").selectOption({ label: "Full HD (1080p) (1920 × 1080)" });
  await expect(page.getByLabel("Width (px)")).toHaveValue("1920");
  await expect(page.getByLabel("Height (px)")).toHaveValue("1080");
  await expectNoAxeViolations(page);
  expectNoCspViolations(page, cspViolations);
  expect(problems).toEqual([]);
});

test("resizes a batch of JPG, PNG and WebP into one ZIP; no file data is sent", async ({
  page,
}) => {
  await open(page);
  const files = [SYDNEY, EIFFEL, RIO];
  let zip: Download | undefined;
  await expectNoUserDataRequests(page, async () => {
    await fileInput(page).setInputFiles(files);
    await page.getByLabel("Width (px)").fill("64");
    await page.getByRole("button", { name: "Resize 3 images" }).click();
    await expect(announcer(page)).toHaveText("Resized 3 images.");
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download all (ZIP)" }).click();
    zip = await pending;
    await expect(page.getByText("ZIP ready: resized-images.zip.")).toBeVisible();
  });
  if (!zip) throw new Error("no ZIP download");
  expect(zip.suggestedFilename()).toBe("resized-images.zip");
  const entries = readZip(readFileSync(await zip.path()));
  expect(entries.map((entry) => entry.name)).toEqual([
    "sydney-64x48.jpg",
    "eiffel-64x48.png",
    "rio-64x48.webp",
  ]);
  const profiles: Uint8Array[] = [];
  for (const [i, entry] of entries.entries()) {
    const source = files[i]?.buffer;
    if (!source) throw new Error(`no source for ${entry.name}`);
    const { format, size, profile } = checkOutput(new Uint8Array(entry.data), source);
    expect(format, entry.name).toBe(["jpeg", "png", "webp"][i]);
    expect(size, entry.name).toEqual({ width: 64, height: 48 });
    if (profile) profiles.push(profile);
  }
  // Any profile is the browser's own: the same bytes in every file, whatever the source held.
  for (const profile of profiles) expect(Buffer.compare(profile, profiles[0] ?? profile)).toBe(0);
  await expectNoAxeViolations(page);
});

test("fills transparency white for JPG and notes an enlargement", async ({ page }) => {
  await open(page);
  // A half-transparent 8 × 8 PNG, made by the browser's own encoder.
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2D context");
    context.fillStyle = "rgba(255, 0, 0, 0.5)";
    context.fillRect(0, 0, 8, 8);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("no PNG");
    return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
  });
  const logoBytes = Buffer.from(base64, "base64");
  await fileInput(page).setInputFiles([
    { name: "logo.png", mimeType: "image/png", buffer: logoBytes },
  ]);
  await page.getByRole("radio", { name: "Percentage" }).check();
  await page.getByLabel("Percentage (%)").fill("200");
  await expect(page.getByText("Above 100% makes images larger, but adds no detail.")).toBeVisible();
  await page.getByLabel("Save as").selectOption("jpeg");
  await expect(page.getByText("Transparent areas become white in JPG.")).toBeVisible();
  await resizeButton(page).click();
  await expect(announcer(page)).toHaveText("Resized 1 image.");
  const logo = row(page, "logo.png");
  await expect(logo).toContainText("Enlarged: making an image larger doesn't add detail.");
  await expect(logo).toContainText("Transparent areas were filled with white for JPG.");
  expect(await output(await downloadRow(page, "logo.png", "logo-16x16.jpg"), logoBytes)).toEqual({
    format: "jpeg",
    size: { width: 16, height: 16 },
  });
});

test("offers WebP only where the browser's canvas writes it", async ({ page }) => {
  await open(page);
  const encodes = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL("image/webp").startsWith("data:image/webp");
  });
  const options = page.getByLabel("Save as").locator("option");
  await expect(options).toHaveText(
    encodes ? ["Same as input", "JPG", "PNG", "WebP"] : ["Same as input", "JPG", "PNG"],
  );
});

test("refuses HEIC by content, even with a .jpg name, and other files", async ({ page }) => {
  await open(page);
  const heic = Buffer.alloc(32);
  heic.set([0, 0, 0, 20], 0);
  heic.write("ftypheic", 4);
  heic.write("mif1", 16);
  await fileInput(page).setInputFiles([
    { name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: heic },
    { name: "notes.png", mimeType: "image/png", buffer: Buffer.from("not an image at all") },
  ]);
  await expect(row(page, "IMG_0001.jpg")).toContainText("HEIC photos can't be opened here.");
  await expect(row(page, "notes.png")).toContainText(
    "This file isn't a JPG, PNG or WebP image, so it can't be resized here.",
  );
  await expect(announcer(page)).toHaveText("2 files can't be resized here.");
  await expect(page.getByRole("button", { name: "Resize images" })).toBeDisabled();
  await expectNoAxeViolations(page);
});

test("works by keyboard: choose, set a size, resize and download", async ({ page }) => {
  const chooser = page.waitForEvent("filechooser");
  await open(page);

  async function tabTo(name: string): Promise<void> {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        if (element instanceof HTMLInputElement && element.labels?.[0]) {
          return element.labels[0].textContent?.replace(/\s+/g, " ").trim();
        }
        return element?.textContent?.replace(/\s+/g, " ").trim();
      });
      if (focused === name) return;
    }
    throw new Error(`"${name}" not reached with Tab`);
  }

  await tabTo("Choose images");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles([EIFFEL]);
  await expect(row(page, "eiffel.png")).toContainText("Ready to resize.");
  await tabTo("Width (px)");
  await page.keyboard.type("32");
  await tabTo("Resize 1 image");
  await page.keyboard.press("Enter");
  await expect(announcer(page)).toHaveText("Resized 1 image.");
  await tabTo("Download eiffel-32x24.png");
  const pending = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect(await output(await pending, EIFFEL.buffer)).toEqual({
    format: "png",
    size: { width: 32, height: 24 },
  });
});

test("offers WebP as the next step and the converters as related tools", async ({ page }) => {
  await open(page);
  const next = page.locator("section.next-step");
  await expect(
    next.getByRole("link", { name: "Convert to WebP for a smaller file" }),
  ).toHaveAttribute("href", /\/png-to-webp\/$/);
  // The link passes no settings, so the note claims none (only that files stay behind).
  await expect(next).toContainText(
    "Files are not passed between tools, so add your file again there.",
  );
  await expect(next).not.toContainText("current settings");
  for (const name of ["PNG to WebP Converter", "Image Converter", "PNG to JPG Converter"]) {
    await expect(page.getByRole("link", { name, exact: true }).first()).toBeVisible();
  }
});
