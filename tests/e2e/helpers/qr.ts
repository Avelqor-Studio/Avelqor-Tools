/// <reference types="node" />
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Download, Page } from "@playwright/test";
import { expect } from "./fixtures";

// Shared by the three QR specs (generator, WiFi, contact). A downloaded file is decoded the way a
// phone would read it: the bytes are drawn on a canvas in a blank page and jsQR (a dev dependency,
// never shipped) reads the pixels, so a passing test means the file really scans.

const jsQrSource = readFileSync(createRequire(import.meta.url).resolve("jsqr"), "utf8");

/** Opens the page, waits for hydration and collects console errors and warnings. */
export async function openQr(page: Page, path: string): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

/** The bytes of a download. */
export async function bytesOf(download: Download): Promise<Buffer> {
  const path = await download.path();
  return readFileSync(path);
}

/** The text a QR code image (PNG or SVG bytes) holds, or null when no code is found. */
export async function decodeQr(
  page: Page,
  bytes: Buffer,
  mime: "image/png" | "image/svg+xml",
): Promise<string | null> {
  const helper = await page.context().newPage();
  try {
    await helper.setContent("<!doctype html><title>decode</title>");
    await helper.addScriptTag({ content: jsQrSource });
    return await helper.evaluate(
      async ({ base64, type }) => {
        const blob = new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type });
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) return null;
        context.imageSmoothingEnabled = false;
        context.drawImage(image, 0, 0);
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
        const scan = (
          window as unknown as {
            jsQR: (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
          }
        ).jsQR;
        return scan(data, width, height)?.data ?? null;
      },
      { base64: bytes.toString("base64"), type: mime },
    );
  } finally {
    await helper.close();
  }
}

/** Clicks a download button and returns the file it saves. */
export async function downloadWith(page: Page, name: "Download PNG" | "Download SVG") {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name }).click(),
  ]);
  return download;
}

/** Both downloads decode to `expected`. With `logo`, the SVG must embed it as a PNG data URI. */
export async function expectScans(
  page: Page,
  expected: string,
  formats: readonly ("png" | "svg")[] = ["png", "svg"],
  { logo = false }: { logo?: boolean } = {},
): Promise<void> {
  for (const format of formats) {
    const download = await downloadWith(page, format === "png" ? "Download PNG" : "Download SVG");
    const bytes = await bytesOf(download);
    if (format === "png") {
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(await decodeQr(page, bytes, "image/png")).toBe(expected);
    } else {
      const svg = bytes.toString("utf8");
      expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 \d+ \d+"/);
      const embedded = /<image href="data:image\/png;base64,[A-Za-z0-9+/=]+"/;
      if (logo) expect(svg).toMatch(embedded);
      expect(svg.replace(embedded, "")).not.toMatch(/href|<image|<script|url\(/);
      expect(await decodeQr(page, bytes, "image/svg+xml")).toBe(expected);
    }
  }
}

/** The part of the address that could carry state. */
export const addressState = (page: Page): Promise<{ search: string; hash: string }> =>
  page.evaluate(() => ({ search: window.location.search, hash: window.location.hash }));
