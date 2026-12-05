/// <reference types="node" />
// Shared checks for the image converter pages, run on the built site under
// the Pages runtime with _headers applied: the page and its computed worked example, no Worker
// before the first file, axe in both modes, a real conversion read back in Node (format,
// size, no metadata, never the source's color profile), the worked example's size checked
// against a fresh conversion in Chromium, a batch and its ZIP under the network check, a
// wrong file refused with its link, HEIC refused and a 360 px screen.
import { readFileSync } from "node:fs";
import type { Download, Page } from "@playwright/test";
import { headerSize } from "../../../src/lib/image/dimensions";
import { type FormatId, isCanvasFormat, sniffImage } from "../../../src/lib/image/formats";
import { readIco } from "../../../src/lib/image/ico";
import { readMetadata } from "../../../src/lib/image/metadata/read";
import { verifyClean } from "../../../src/lib/image/metadata/verify";
import { expectNoAxeViolations } from "./axe";
import type { CspViolation } from "./csp";
import { expect, test } from "./fixtures";
import { iccProfile } from "./icc";
import { expectNoUserDataRequests } from "./network";
import { readZip } from "./zip-reader";

/** Format names as the page writes them. */
const NAMES: Partial<Record<FormatId, string>> = {
  jpeg: "JPG",
  png: "PNG",
  webp: "WebP",
  ico: "ICO",
};

const FIXTURES = new URL("../../fixtures/images/converters/", import.meta.url);

export interface Upload {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

/** A committed converter fixture under a new name; the MIME type is left empty on purpose. */
export const fixture = (file: string, name = file): Upload => ({
  name,
  mimeType: "",
  buffer: readFileSync(new URL(file, FIXTURES)),
});

export interface ConverterSpec {
  readonly path: string;
  readonly title: string;
  readonly h1: string;
  /** The page's output format. */
  readonly output: FormatId;
  /**
   * The worked example's file, its download names (one per page) and their total size in Chromium
   * (frontmatter `after`).
   */
  readonly example: {
    readonly upload: Upload;
    readonly outputs: readonly string[];
    readonly bytes: number;
  };
  /** The page takes AVIF only: conversions are skipped where the browser can't decode it. */
  readonly avif?: boolean;
  /** Settings the worked example uses, set before its conversion (an SVG scale). */
  readonly prepare?: (page: Page) => Promise<void>;
  /** The result line's text, when it isn't "<width> × <height> px" (ICO: its sizes). */
  readonly resultText?: string;
  /** Text the worked example section shows, filled at build time. */
  readonly exampleText: readonly string[];
  /** A second file the page takes, for the batch. */
  readonly second: Upload;
  /** Notes the example's conversion shows. */
  readonly notes?: readonly string[];
  /** A file the page refuses, and the link its message offers. */
  readonly wrong: { readonly upload: Upload; readonly text: string; readonly link?: string };
  /** Output size of the example, in px. */
  readonly size: { readonly width: number; readonly height: number };
  /** The ZIP's name. */
  readonly zip: string;
}

// Playwright's WebKit reports one style-src-attr violation per <select> under the enforced CSP
// (tests/e2e/image-resizer.spec.ts): dropped in WebKit only, and only those.
const WEBKIT_SELECT_REPORT =
  "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive of the Content Security Policy.";
const browserName = (page: Page) => page.context().browser()?.browserType().name();

function expectNoCspViolations(page: Page, violations: readonly CspViolation[]): void {
  const webkit = browserName(page) === "webkit";
  expect(
    violations.filter(
      (v) => !(webkit && v.effectiveDirective === "style-src-attr" && v.blockedURI === "inline"),
    ),
  ).toEqual([]);
}

export async function openConverter(page: Page, path: string): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (message.text() === WEBKIT_SELECT_REPORT && browserName(page) === "webkit") return;
    problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

export const fileInput = (page: Page) => page.locator('input[type="file"]');
export const announcer = (page: Page) => page.locator("[data-announcer]");
const row = (page: Page, name: string) =>
  page.locator("li").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });

/**
 * An output's bytes, checked: the expected format, no metadata left, and no color profile from the
 * source. Returns the size from the header.
 */
export function checkOutput(
  bytes: Uint8Array,
  source: Uint8Array,
  format: FormatId,
): { width: number; height: number } | null {
  expect(sniffImage(bytes)).toBe(format);
  if (format === "ico") {
    // Each entry is a PNG of its square size, clean like any other output.
    const entries = readIco(bytes) ?? [];
    expect(entries.length).toBeGreaterThan(0);
    for (const { size, png } of entries) {
      expect(checkOutput(png, source, "png")).toEqual({ width: size, height: size });
    }
    const largest = Math.max(...entries.map((entry) => entry.size));
    return { width: largest, height: largest };
  }
  if (!isCanvasFormat(format)) throw new Error(`${format}: not an output format`);
  expect(verifyClean(readMetadata(bytes))).toEqual({ ok: true });
  const sourceFormat = sniffImage(source);
  const own =
    sourceFormat && sourceFormat !== "heic" && isCanvasFormat(sourceFormat)
      ? iccProfile(source, sourceFormat)
      : null;
  const profile = iccProfile(bytes, format);
  if (profile && own) expect(Buffer.compare(profile, own), "the source's profile").not.toBe(0);
  return headerSize(format, bytes);
}

export async function downloadOf(page: Page, file: string, saved: string): Promise<Download> {
  const pending = page.waitForEvent("download");
  await row(page, file)
    .getByRole("button", { name: `Download ${saved}` })
    .click();
  return pending;
}

const bytesOf = async (download: Download) => new Uint8Array(readFileSync(await download.path()));

/** True when this browser decodes the AVIF fixture (Playwright's WebKit on Windows doesn't). */
async function decodesAvif(page: Page): Promise<boolean> {
  const bytes = [...fixture("photo.avif").buffer];
  return page.evaluate(async (data) => {
    try {
      const blob = new Blob([new Uint8Array(data)], { type: "image/avif" });
      (await createImageBitmap(blob)).close();
      return true;
    } catch {
      return false;
    }
  }, bytes);
}

/** The tests every converter page runs. */
export function converterTests(spec: ConverterSpec): void {
  const convertOne = (page: Page) => page.getByRole("button", { name: "Convert 1 image" });
  const skipWithoutAvif = async (page: Page) => {
    if (spec.avif && !(await decodesAvif(page))) {
      test.skip(true, "this browser can't decode AVIF: the page refuses it (AVIF test)");
    }
  };

  test("shows the page and its computed worked example, and starts nothing before a file", async ({
    page,
    cspViolations,
  }) => {
    const workers: string[] = [];
    page.on("worker", (worker) => workers.push(worker.url()));
    const problems = await openConverter(page, spec.path);
    await expect(page).toHaveTitle(spec.title);
    await expect(page.getByRole("heading", { level: 1, name: spec.h1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Choose images" })).toBeVisible();
    await expect(
      page.getByText(/^Converted images don't keep camera or location data\./),
    ).toBeVisible();
    const example = page.locator('[data-section="worked-example"]');
    for (const text of spec.exampleText) await expect(example).toContainText(text);
    expect(workers).toEqual([]);
    await expectNoAxeViolations(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await expectNoAxeViolations(page);
    expectNoCspViolations(page, cspViolations);
    expect(problems).toEqual([]);
  });

  test("converts the example to the right format and size, with no metadata left", async ({
    page,
    cspViolations,
  }) => {
    const problems = await openConverter(page, spec.path);
    await skipWithoutAvif(page);
    const { upload, outputs, bytes } = spec.example;
    await fileInput(page).setInputFiles([upload]);
    await spec.prepare?.(page);
    await convertOne(page).click();
    await expect(announcer(page)).toHaveText("Converted 1 image.");
    const item = row(page, upload.name);
    const name = NAMES[spec.output] ?? spec.output;
    if (outputs.length === 1) await expect(item).toContainText(`Converted to ${name}`);
    else
      await expect(item).toContainText(
        `Page ${outputs.length} of ${outputs.length} converted to ${name}`,
      );
    await expect(item.locator("[data-result]").first()).toContainText(
      spec.resultText ?? `${spec.size.width} × ${spec.size.height} px`,
    );
    for (const note of spec.notes ?? []) await expect(item).toContainText(note);
    let total = 0;
    for (const output of outputs) {
      const saved = await bytesOf(await downloadOf(page, upload.name, output));
      expect(checkOutput(saved, upload.buffer, spec.output)).toEqual(spec.size);
      total += saved.length;
    }
    // The worked example states the Chromium size: a fresh conversion stays within 10 % of it.
    if (browserName(page) === "chromium") {
      expect(Math.abs(total - bytes) / bytes).toBeLessThan(0.1);
    }
    expectNoCspViolations(page, cspViolations);
    expect(problems).toEqual([]);
  });

  test("converts a batch and its ZIP without a request carrying the files", async ({ page }) => {
    await openConverter(page, spec.path);
    await skipWithoutAvif(page);
    const files = [spec.example.upload, spec.second];
    let zip: Download | undefined;
    await expectNoUserDataRequests(page, async () => {
      await fileInput(page).setInputFiles(files);
      await page.getByRole("button", { name: "Convert 2 images" }).click();
      await expect(announcer(page)).toHaveText("Converted 2 images.");
      const pending = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download all (ZIP)" }).click();
      zip = await pending;
      await expect(page.getByText(`ZIP ready: ${spec.zip}.`)).toBeVisible();
    });
    if (!zip) throw new Error("no ZIP download");
    expect(zip.suggestedFilename()).toBe(spec.zip);
    const entries = readZip(readFileSync(await zip.path()));
    expect(entries).toHaveLength(spec.example.outputs.length + 1);
    for (const entry of entries) expect(sniffImage(entry.data)).toBe(spec.output);
  });

  test("refuses a wrong file with its link, and HEIC by content", async ({ page }) => {
    await openConverter(page, spec.path);
    const heic = Buffer.alloc(32);
    heic.set([0, 0, 0, 20], 0);
    heic.write("ftypheic", 4);
    heic.write("mif1", 16);
    await fileInput(page).setInputFiles([
      spec.wrong.upload,
      { name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: heic },
    ]);
    await expect(announcer(page)).toHaveText("2 files can't be converted here.");
    const wrong = row(page, spec.wrong.upload.name);
    await expect(wrong).toContainText(spec.wrong.text);
    if (spec.wrong.link) {
      await expect(wrong.getByRole("link", { name: spec.wrong.link })).toBeVisible();
    }
    await expect(row(page, "IMG_0001.jpg")).toContainText("HEIC photos can't be opened here.");
    await expect(page.getByRole("button", { name: "Convert images" })).toBeDisabled();
  });

  test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openConverter(page, spec.path);
    await skipWithoutAvif(page);
    await fileInput(page).setInputFiles([spec.example.upload]);
    await convertOne(page).click();
    await expect(announcer(page)).toHaveText("Converted 1 image.");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}
