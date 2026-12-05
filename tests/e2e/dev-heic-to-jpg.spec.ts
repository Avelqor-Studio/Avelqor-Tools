/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import type { Page } from "@playwright/test";
import { readMetadata } from "../../src/lib/image/metadata/read";
import { verifyClean } from "../../src/lib/image/metadata/verify";
import { expect, test } from "./helpers/fixtures";
import { isBuilt } from "./helpers/live";
import { expectNoWasmBeforeInteraction } from "./helpers/network";

// Runs in `dev-pages` (Chromium) and `dev-pages-webkit` against `astro dev`, on the HEIC core
// preview: the real Worker, libheif-js WASM and the browser's canvas encoder, on the
// heic.fyi pack (CC0). Every output is re-parsed in Node with our metadata scanner.
// The built page, its network check and the built Worker's CSP header: heic-to-jpg.spec.ts.
const PREVIEW = "/dev/heic-to-jpg/";
const DIR = "tests/fixtures/images/heic-fyi/";
const LARGE = "large-48mp-grid.heic";

interface Result {
  readonly name: string;
  readonly code: string;
  readonly width: number;
  readonly height: number;
  readonly type: string;
  readonly notes: unknown;
  /** Output bytes, base64. */
  readonly data: string | null;
  /** 16 × 16 mean RGB and the share of fully transparent pixels, from the decoded output. */
  readonly grid: number[] | null;
  readonly transparent: number;
}

async function open(page: Page): Promise<void> {
  await page.goto(PREVIEW);
}

/** Whether this engine's Workers can encode (OffscreenCanvas); Windows WebKit builds can't. */
const canEncode = (page: Page) => page.evaluate(() => typeof OffscreenCanvas !== "undefined");

/**
 * Picks `names` and waits until the page has shown every result: the conversion as a user sees
 * it (input, Worker, decode, encode, Blob back, result rendered). Returns the index of the first
 * new result.
 */
async function pick(
  page: Page,
  names: readonly string[],
  options: { format?: "jpeg" | "png"; quality?: number } = {},
): Promise<number> {
  const before = await page.locator("#results li").count();
  if (options.format) await page.locator("#format").selectOption(options.format);
  if (options.quality !== undefined) await page.locator("#quality").fill(String(options.quality));
  await page.locator("#files").setInputFiles(names.map((name) => join(DIR, name)));
  await expect(page.locator("#status")).toHaveText(`Done ${before + names.length}`, {
    timeout: 60_000,
  });
  return before;
}

/**
 * The test's own verification of the results from index `skip` on: reads every output, base64s
 * it for Node and decodes it again on the main thread for the pixel checks. This is test work,
 * not the tool's: for a 12 MP output it runs main-thread tasks of 180–300 ms at 4× CPU throttle,
 * so the long-task test reads its long tasks before calling this.
 */
function collect(page: Page, skip: number): Promise<Result[]> {
  return page.evaluate(async (skip) => {
    const items = [...document.querySelectorAll<HTMLLIElement>("#results li")].slice(skip);
    return Promise.all(
      items.map(async (item) => {
        const href = item.querySelector("a")?.href;
        let data: string | null = null;
        let grid: number[] | null = null;
        let transparent = 0;
        if (href) {
          const blob = await (await fetch(href)).blob();
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let text = "";
          for (let i = 0; i < bytes.length; i += 0x8000)
            text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          data = btoa(text);
          const bitmap = await createImageBitmap(blob);
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const context = canvas.getContext("2d");
          context?.drawImage(bitmap, 0, 0);
          const pixels = context?.getImageData(0, 0, bitmap.width, bitmap.height).data;
          if (pixels) {
            grid = [];
            const { width: w, height: h } = bitmap;
            for (let gy = 0; gy < 16; gy++)
              for (let gx = 0; gx < 16; gx++) {
                const sum = [0, 0, 0];
                let n = 0;
                for (let y = Math.floor((gy * h) / 16); y < Math.floor(((gy + 1) * h) / 16); y += 4)
                  for (
                    let x = Math.floor((gx * w) / 16);
                    x < Math.floor(((gx + 1) * w) / 16);
                    x += 4
                  ) {
                    const i = (y * w + x) * 4;
                    for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (pixels[i + c] ?? 0);
                    n++;
                  }
                grid.push(...sum.map((s) => s / n));
              }
            let zero = 0;
            for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 0) zero++;
            transparent = zero / (pixels.length / 4);
          }
        }
        const {
          name = "",
          code = "",
          width = "0",
          height = "0",
          type = "",
          notes = "null",
        } = item.dataset;
        return {
          name,
          code,
          width: Number(width),
          height: Number(height),
          type,
          notes: JSON.parse(notes),
          data,
          grid,
          transparent,
        };
      }),
    );
  }, skip);
}

async function convert(
  page: Page,
  names: readonly string[],
  options: { format?: "jpeg" | "png"; quality?: number } = {},
): Promise<Result[]> {
  return collect(page, await pick(page, names, options));
}

const bytesOf = (result: Result) => new Uint8Array(Buffer.from(result.data ?? "", "base64"));
const gridDiff = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, v, i) => sum + Math.abs(v - (b[i] ?? 0)), 0) / a.length;

test("loads no WASM before the first file, then the decoder once", async ({ page }) => {
  await expectNoWasmBeforeInteraction(page, PREVIEW);
  const wasm: string[] = [];
  const glue: string[] = [];
  // The binary itself, not Vite's dev-only `libheif.wasm?import&url` module (its URL string).
  page.on("response", (response) => {
    const url = response.url();
    if ((response.headers()["content-type"] ?? "").includes("application/wasm")) wasm.push(url);
    else if (/libheif/.test(url) && !/\.wasm/.test(url)) glue.push(url);
  });
  const results = await convert(page, ["orientation-1.heic", "orientation-2.heic"]);
  // One Worker serves both files. Where Workers can't encode, each file fails after the decoder
  // ran (canvas-unavailable) and the client restarts the Worker: one load each.
  const loads = results.every((r) => r.code === "ok") ? 1 : results.length;
  expect(wasm).toHaveLength(loads);
  expect(wasm.every((url) => /libheif[^/]*\.wasm$/.test(url))).toBe(true);
  expect(glue).toHaveLength(loads);
});

test.describe("conversion", () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    test.skip(!(await canEncode(page)), "no OffscreenCanvas in this engine (see the next test)");
  });

  test("turns orientations 1–8 upright, with no metadata left, and no CSP violations", async ({
    page,
    cspViolations,
  }) => {
    const names = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `orientation-${n}.heic`);
    const results = await convert(page, names);
    const reference = results[0]?.grid ?? [];
    for (const result of results) {
      expect(result, result.name).toMatchObject({ code: "ok", width: 1200, height: 800 });
      expect(result.type).toBe("image/jpeg");
      // JPEG noise only: a sideways or mirrored chart differs by tens of levels.
      expect(gridDiff(result.grid ?? [], reference), result.name).toBeLessThan(3);
      expect(verifyClean(readMetadata(bytesOf(result)))).toEqual({ ok: true });
    }
    expect(cspViolations).toEqual([]);
  });

  test("drops the GPS, date and camera data of a HEIC", async ({ page }) => {
    const [result] = await convert(page, ["exif-gps-date.heic"]);
    expect(result?.code).toBe("ok");
    const report = readMetadata(bytesOf(result as Result));
    expect(report.format).toBe("jpeg");
    expect(report.complete).toBe(true);
    expect(report.exif).toBeNull();
    expect(report.xmp).toBeNull();
    expect(report.iptc).toBe(false);
    expect(report.c2pa).toBeNull();
    expect(report.comments).toEqual([]);
    expect(verifyClean(report)).toEqual({ ok: true });
  });

  test("converts the primary image of a burst and notes the image count", async ({ page }) => {
    const [result] = await convert(page, ["multi-image-burst.heic"]);
    expect(result).toMatchObject({ code: "ok", width: 1280, height: 960 });
    expect(result?.notes).toEqual([{ kind: "multi-image", images: 4 }]);
  });

  test("fills transparency white in JPG and keeps it in PNG", async ({ page }) => {
    const [jpg] = await convert(page, ["alpha-transparency.heic"], { format: "jpeg" });
    const [png] = await convert(page, ["alpha-transparency.heic"], { format: "png" });
    expect(jpg).toMatchObject({ code: "ok", type: "image/jpeg", transparent: 0 });
    expect(png).toMatchObject({ code: "ok", type: "image/png" });
    expect(png?.transparent).toBeGreaterThan(0.05);
    expect(verifyClean(readMetadata(bytesOf(png as Result)))).toEqual({ ok: true });
    // Where the PNG is transparent, the JPG is white (grid cells are means, so: brighter).
    const brighter = (jpg?.grid ?? []).filter((v, i) => v > (png?.grid?.[i] ?? 0) + 1).length;
    expect(brighter).toBeGreaterThan(30);
  });

  test("applies the JPG quality", async ({ page }) => {
    const [low] = await convert(page, ["basic-8bit-srgb.heic"], { quality: 0.5 });
    const [high] = await convert(page, ["basic-8bit-srgb.heic"], { quality: 1 });
    expect(bytesOf(low as Result).length).toBeLessThan(bytesOf(high as Result).length * 0.6);
  });

  test("notes HDR and converts P3 and 10-bit files", async ({ page }) => {
    const results = await convert(page, [
      "hdr-pq-10bit-bt2020.heic",
      "display-p3-10bit.heic",
      "camera-style-10bit-422.hif",
    ]);
    expect(results.map((r) => [r.code, r.notes])).toEqual([
      ["ok", [{ kind: "may-look-different", reason: "hdr" }]],
      ["ok", []],
      ["ok", []],
    ]);
  });

  test("refuses non-HEIC by content and reports a damaged file", async ({ page }) => {
    const results = await convert(page, [
      "jpeg-with-heic-extension.heic",
      "av1-image.avif",
      "broken-ftyp.heic",
      "broken-truncated.heic",
      "heic-with-jpg-extension.jpg",
    ]);
    expect(results.map((r) => r.code)).toEqual([
      "not-heic",
      "not-heic",
      "not-heic",
      "damaged",
      "ok",
    ]);
  });

  test("keeps the main thread free during a 12 MP conversion", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Long Tasks API: Chromium only");
    type Observed = { __longTasks: number[]; __longTaskObserver: PerformanceObserver };
    await page.evaluate(() => {
      const w = window as unknown as Observed;
      w.__longTasks = [];
      w.__longTaskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__longTasks.push(entry.duration);
      });
      w.__longTaskObserver.observe({ type: "longtask" });
    });
    // The window: from the pick until the page shows the result, which covers the change event,
    // the Worker start and module loads, every message and the result's Blob, object URL and
    // list item: what the island will do. It ends before `collect`, the test's own read-back
    // (base64 and a 12 MP decode on the main thread: 180–300 ms tasks at 4× throttle, and
    // 235–275 ms on CI run 41521164368). takeRecords() picks up a task that ended but wasn't
    // delivered yet, such as the one that rendered the result.
    const skip = await pick(page, ["grid-12mp-512px-tiles.heic"]);
    const tasks = await page.evaluate(() => {
      const w = window as unknown as Observed;
      for (const entry of w.__longTaskObserver.takeRecords()) w.__longTasks.push(entry.duration);
      w.__longTaskObserver.disconnect();
      return w.__longTasks;
    });
    const [result] = await collect(page, skip);
    expect(result).toMatchObject({ code: "ok", width: 4032, height: 3024 });
    expect(Math.max(0, ...tasks)).toBeLessThanOrEqual(200);
  });

  test(`converts ${LARGE} (local only) at 8064 × 6048`, async ({ page, browserName }) => {
    test.skip(!existsSync(join(DIR, LARGE)), "gitignored; copy it from the heic.fyi pack");
    test.skip(browserName !== "chromium", "48 MP once is enough");
    test.setTimeout(120_000);
    const [result] = await convert(page, [LARGE]);
    expect(result).toMatchObject({ code: "ok", width: 8064, height: 6048 });
  });
});

test("names the missing feature where Workers can't encode", async ({ page }) => {
  await open(page);
  test.skip(await canEncode(page), "this engine has OffscreenCanvas");
  const [result] = await convert(page, ["orientation-1.heic"]);
  expect(result?.code).toBe("canvas-unavailable");
});

test("dist/ ships no preview route; only a live /heic-to-jpg/ can reach the decoder", () => {
  // `pnpm test:e2e` builds dist/ before Playwright starts. The HEIC Worker, the libheif glue and
  // its WASM are separate /_astro/ files. No page names them, and only the HEIC to
  // JPG page loads the JS that can start the Worker; it does so on the first conversion, which
  // heic-to-jpg.spec.ts asserts on the built page.
  expect(existsSync("dist/index.html")).toBe(true);
  expect(existsSync("dist/dev")).toBe(false);
  const files = readdirSync("dist", { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).split(sep).join("/"));
  const decoder = files.filter((file) => /heic-worker|libheif/i.test(file));
  // Not live in this release: no page, and none of the decoder's files ship.
  if (!isBuilt("/heic-to-jpg/")) {
    expect(decoder).toEqual([]);
    return;
  }
  expect(decoder.length).toBeGreaterThanOrEqual(3);
  for (const file of decoder) expect(file).toMatch(/^dist\/_astro\/[^/]+$/);

  const pages = files.filter((file) => file.endsWith(".html"));
  const leaks: string[] = [];
  for (const file of pages) {
    const html = readFileSync(file, "utf8");
    if (/dev\/heic-to-jpg|\(preview\)|heic-worker|libheif/.test(html)) leaks.push(file);
  }
  expect(leaks).toEqual([]);

  // The JS that names the Worker file, and every page that can load it: island components and
  // renderers, scripts and modulepreloads, then their static and dynamic imports, transitively.
  const starters = new Set(
    files.filter(
      (file) =>
        file.endsWith(".js") &&
        !decoder.includes(file) &&
        readFileSync(file, "utf8").includes("heic-worker-"),
    ),
  );
  expect(starters.size).toBeGreaterThan(0);
  const reaching = pages.filter((page) => {
    const queue = [
      ...readFileSync(page, "utf8").matchAll(
        /(?:component-url|renderer-url|src|href)="(\/_astro\/[^"]+\.js)"/g,
      ),
    ].map((match) => `dist${match[1]}`);
    const seen = new Set<string>();
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
      if (seen.has(file) || !existsSync(file)) continue;
      seen.add(file);
      const code = readFileSync(file, "utf8");
      for (const match of code.matchAll(/(?:import|from)\s*\(?\s*["'](\.\/[^"']+\.js)["']/g)) {
        queue.push(
          join(dirname(file), match[1] as string)
            .split(sep)
            .join("/"),
        );
      }
    }
    return [...starters].some((file) => seen.has(file));
  });
  expect(reaching).toEqual(["dist/heic-to-jpg/index.html"]);
});
