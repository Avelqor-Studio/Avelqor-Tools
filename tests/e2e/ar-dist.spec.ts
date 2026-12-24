/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { expect, test } from "@playwright/test";

// Build-output checks of the Arabic pages in dist/. They read files only, so they run in
// one project. `DIST_DIR` points them at another build, e.g. an older commit's, to show they catch
// the defect.
//
// 1. No doubled period after an amount that ends with one (`ر.س.` + RLM + isolate, then the
//    sentence's period): fillPlaceholders drops the template period, in the visible text and in
//    the FAQPage JSON-LD built from the same strings. The HTML check covers the server-rendered
//    chart description (the SVG <desc>) too; the chart test below names it, so a page that stops
//    rendering it fails. Announcements exist only at run time: src/i18n/index.test.ts checks the
//    strings that fill them, compound-interest.spec.ts one announcement.
// 2. The Person JSON-LD url is the byline's Who built this link, never an unbuilt page.
const DIST = process.env["DIST_DIR"] ?? "dist";
const SITE = "https://tools.avelqor.com";
const FORMAT = /\p{Cf}/gu;
/** `ر.س..` with up to 30 characters of context, so a failure names the sentence. */
const DOUBLED = /.{0,30}ر\.س\.\..{0,10}/gu;
const doubled = (text: string) => [...text.replace(FORMAT, "").matchAll(DOUBLED)].map((m) => m[0]);

// Desktop Chromium only: the built-site projects are Chromium mobile and desktop and WebKit.
test.skip(
  ({ browserName, isMobile }) => browserName !== "chromium" || isMobile,
  "reads dist/ only",
);

const arPages = readdirSync(join(DIST, "ar"), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name === "index.html")
  .map((entry) => relative(DIST, join(entry.parentPath, entry.name)).split(sep).join("/"))
  .toSorted();

const jsonLd = (html: string): unknown[] =>
  [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1] ?? ""),
  );

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

function people(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(people);
  if (!value || typeof value !== "object") return [];
  const node = value as Record<string, unknown>;
  return [...(node["@type"] === "Person" ? [node] : []), ...Object.values(node).flatMap(people)];
}

test("there are Arabic pages to check", () => {
  expect(arPages.length).toBeGreaterThanOrEqual(10);
  expect(arPages).toContain("ar/roi-calculator/index.html");
  expect(arPages).toContain("ar/compound-interest-calculator/index.html");
  expect(arPages).toContain("ar/vat-calculator/index.html");
});

test("ar/compound-interest-calculator/: the chart description has its amounts and no doubled period", () => {
  const html = readFileSync(join(DIST, "ar/compound-interest-calculator/index.html"), "utf8");
  const descriptions = [...html.matchAll(/<desc[^>]*>([^<]*)<\/desc>/g)].map((m) => m[1] ?? "");
  expect(descriptions.length).toBeGreaterThan(0);
  for (const text of descriptions) {
    expect(text).toContain("ر.س.");
    expect(doubled(text)).toEqual([]);
  }
});

for (const file of arPages) {
  test(`${file}: no doubled period after an amount, in the text or the JSON-LD`, () => {
    const html = readFileSync(join(DIST, file), "utf8");
    expect.soft(doubled(html.replace(/<script[\s\S]*?<\/script>/g, "")), "in the HTML").toEqual([]);
    expect(strings(jsonLd(html)).flatMap(doubled), "in the JSON-LD").toEqual([]);
  });

  test(`${file}: the Person url is the byline's Who built this link and is built`, () => {
    const html = readFileSync(join(DIST, file), "utf8");
    const urls = people(jsonLd(html)).map((person) => String(person["url"]));
    for (const url of urls) {
      const path = new URL(url).pathname;
      expect(existsSync(join(DIST, path, "index.html")), `${url} is not built`).toBe(true);
    }
    const byline = html.match(/<a href="([^"]*)"[^>]*rel="author"/)?.[1];
    if (byline) for (const url of urls) expect(url).toBe(new URL(byline, SITE).href);
  });
}

test("no client chunk carries the Arabic rates text or the Arabic VAT strings", () => {
  // Both are read on the server and passed to the island as props, never bundled. The rates
  // data itself quotes official Arabic pages, so a phrase it also holds proves nothing.
  const text = JSON.parse(readFileSync("src/tools/vat-calculator/dataset-text.ar.json", "utf8"));
  const strings = JSON.parse(readFileSync("src/i18n/ui.vat.ar.json", "utf8"));
  const data = readFileSync("src/data/tax-rates/rates.json", "utf8");
  const arabic = [...Object.values(text.names), ...Object.values(strings)].filter(
    (value): value is string => typeof value === "string" && !data.includes(value),
  );
  const chunks = readdirSync(join(DIST, "_astro")).filter((file) => file.endsWith(".js"));
  expect(chunks.length).toBeGreaterThan(0);
  for (const file of chunks) {
    const code = readFileSync(join(DIST, "_astro", file), "utf8");
    const found = arabic.filter(
      (value) => /\p{Script=Arabic}{4}/u.test(value) && code.includes(value),
    );
    expect(found, file).toEqual([]);
  }
});
