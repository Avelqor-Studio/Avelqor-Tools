/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { readZip } from "./helpers/zip-reader";

// Runs in `dev-pages` (Chromium) and `dev-pages-webkit` against `astro dev`, on the demo from
// _BatchZipDemo.svelte: real Workers for the batch and the ZIP, under a meta CSP with
// `worker-src 'self'`. ZIP contents are checked with the independent reader, not fflate.
const PREVIEW = "/dev/batch-zip/";
const SYNTHETIC = new URL("../fixtures/images/synthetic/", import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, SYNTHETIC));
const UTF8 = 0x800;

const jpeg = fixture("jpeg-c2pa.jpg");
const png = fixture("png-exif-xmp-icc.png");
const webp = fixture("webp-exif-xmp-icc.webp");

// Flake record: per page, the main frame's navigations and loads, every console message
// (Vite's "[vite] …" lines included) and the test's own steps, in epoch ms. On failure it is
// printed with the demo's record (window.__batchZipTrace, whose timeOrigin is epoch ms too) and
// attached, so the CI log keeps it even when the retry passes.
const pageLogs = new WeakMap<Page, string[]>();
const mark = (page: Page, line: string) => pageLogs.get(page)?.push(`${Date.now()} ${line}`);

async function open(page: Page): Promise<{ workers: string[]; problems: string[] }> {
  const workers: string[] = [];
  const problems: string[] = [];
  pageLogs.set(page, []);
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) mark(page, `navigated ${frame.url()}`);
  });
  page.on("load", () => mark(page, "load"));
  page.on("worker", (worker) => {
    mark(page, `worker ${worker.url()}`);
    workers.push(worker.url());
  });
  page.on("console", (message) => {
    mark(page, `console.${message.type()} ${message.text()}`);
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => {
    mark(page, `pageerror ${error.message}`);
    problems.push(error.message);
  });
  await page.goto(PREVIEW);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  mark(page, "hydrated");
  return { workers, problems };
}

test.afterEach(async ({ page }, testInfo) => {
  const log = pageLogs.get(page);
  if (!log || testInfo.status === testInfo.expectedStatus) return;
  const state = await page
    .evaluate(() => ({
      trace: (window as { __batchZipTrace?: unknown }).__batchZipTrace ?? null,
      url: location.href,
      ssrIslands: document.querySelectorAll("astro-island[ssr]").length,
      announcement: document.querySelector('[data-testid="announcement"]')?.textContent ?? null,
      dropzoneStatus:
        document.querySelector('.dropzone [aria-live="polite"]')?.textContent?.trim() ?? null,
      dropzoneBusy: document.querySelector(".dropzone button")?.getAttribute("aria-busy") ?? null,
      inputFiles: document.querySelector<HTMLInputElement>('input[type="file"]')?.files?.length,
    }))
    .catch((error: unknown) => ({ evaluateError: String(error) }));
  const dump = JSON.stringify(
    { test: testInfo.title, project: testInfo.project.name, retry: testInfo.retry, log, state },
    null,
    2,
  );
  console.log(`[batch-zip record]\n${dump}`);
  await testInfo.attach("batch-zip-record.json", { body: dump, contentType: "application/json" });
});

const fileInput = (page: Page) => page.locator('input[type="file"]');
const announcement = (page: Page) => page.getByTestId("announcement");
const rows = (page: Page) => page.getByTestId("rows").locator("li");

test("runs a batch in a Worker, isolates a failure and downloads a ZIP with the names kept", async ({
  page,
  cspViolations,
}) => {
  const { workers, problems } = await open(page);
  // No Worker before the first file.
  expect(workers).toEqual([]);

  mark(page, "setInputFiles");
  await fileInput(page).setInputFiles([
    { name: "İstanbul-ğüşçı.jpg", mimeType: "image/jpeg", buffer: jpeg },
    { name: "صورة.png", mimeType: "image/png", buffer: png },
    { name: "photo.webp", mimeType: "image/webp", buffer: webp },
    { name: "PHOTO.WEBP", mimeType: "image/webp", buffer: webp },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") },
  ]);
  mark(page, "setInputFiles done");
  await expect(announcement(page)).toHaveText("Finished: 4 processed, 1 failed, 0 cancelled.");
  await expect(rows(page)).toHaveText([
    "İstanbul-ğüşçı.jpg: done",
    "صورة.png: done",
    "photo.webp: done",
    "PHOTO (2).WEBP: done",
    "notes.txt: failed (not-an-image: Not a JPEG, PNG or WebP file.)",
  ]);
  expect(workers).toHaveLength(1);
  await expectNoAxeViolations(page);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ZIP" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("batch-demo.zip");
  await expect(page.getByTestId("zip-status")).toHaveText("ZIP downloaded.");
  // The ZIP Worker started on click, alongside the batch Worker.
  expect(workers).toHaveLength(2);

  const entries = readZip(readFileSync(await file.path()));
  expect(entries.map(({ name }) => name)).toEqual([
    "İstanbul-ğüşçı.jpg",
    "صورة.png",
    "photo.webp",
    "PHOTO (2).WEBP",
  ]);
  expect(entries.map(({ method }) => method)).toEqual([0, 0, 0, 0]);
  expect(entries.map(({ flags }) => Boolean(flags & UTF8))).toEqual([true, true, false, false]);
  expect(entries[0]?.data.equals(jpeg)).toBe(true);
  expect(entries[1]?.data.equals(png)).toBe(true);
  expect(entries[2]?.data.equals(webp)).toBe(true);
  expect(entries[3]?.data.equals(webp)).toBe(true);

  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("cancel stops the running file and every queued one", async ({ page }) => {
  await open(page);
  await page.getByLabel("Slow mode").check();
  await fileInput(page).setInputFiles(
    ["a.png", "b.png", "c.png"].map((name) => ({ name, mimeType: "image/png", buffer: png })),
  );
  await expect(rows(page).first()).toHaveAttribute("data-status", "running");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(announcement(page)).toHaveText("Finished: 0 processed, 0 failed, 3 cancelled.");
  await expect(rows(page)).toHaveText(["a.png: cancelled", "b.png: cancelled", "c.png: cancelled"]);
  await expect(page.getByRole("button", { name: "Download ZIP" })).toBeDisabled();
});

test("the page's CSP blocks blob: Workers, so the checks above would catch one", async ({
  page,
  cspViolations,
}) => {
  await open(page);
  await page.evaluate(() => {
    const url = URL.createObjectURL(new Blob([""], { type: "text/javascript" }));
    try {
      new Worker(url);
    } catch {
      // Some engines throw synchronously; the violation event is what the test asserts.
    }
  });
  await expect
    .poll(() => cspViolations.map(({ effectiveDirective }) => effectiveDirective))
    .toEqual(["worker-src"]);
});

test("dist/ ships neither the demo route nor its Workers", () => {
  // `pnpm test:e2e` builds dist/ before Playwright starts. Live tools ship their own Workers
  // (the EXIF remover's and the ZIP Worker); the demo's Worker must not be among them.
  expect(existsSync("dist/index.html")).toBe(true);
  expect(existsSync("dist/dev/batch-zip")).toBe(false);
  const leaks: string[] = [];
  for (const entry of readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    if (/batch-zip-worker/i.test(entry.name)) leaks.push(file);
    else if (
      /\.(?:html|xml|txt|json|js)$/.test(entry.name) &&
      /dev\/batch-zip|_batch-zip-worker|Batch and ZIP \(preview\)|__batchZipTrace/.test(
        readFileSync(file, "utf8"),
      )
    )
      leaks.push(file);
  }
  expect(leaks).toEqual([]);
});
