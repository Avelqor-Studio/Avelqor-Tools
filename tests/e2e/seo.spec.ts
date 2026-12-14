/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { INDEXNOW_KEY } from "../../scripts/indexnow";
import { i18nConfig, NOINDEX_PAGES } from "../../src/i18n/config";
import { robotsTxt, sitemapUrls } from "../../src/lib/seo";
import { expect, test } from "./helpers/fixtures";

// SEO on the real build: the sitemap equals the built indexable pages, each page is
// self-canonical with the URL its JSON-LD uses, the 404 is noindex, robots.txt allows all
// crawlers and lists the sitemap, and the IndexNow key and version.txt are served.

const ORIGIN = "https://tools.avelqor.com";

const builtPages = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name === "index.html")
  .map((entry) => relative("dist", join(entry.parentPath, entry.name)).split(sep).join("/"))
  .map((file) => `/${file.slice(0, -"index.html".length)}`)
  .toSorted();

/** The built pages held out of search one by one until approved (`NOINDEX_PAGES`). */
const HELD = NOINDEX_PAGES;

/**
 * A page kept out of search: in a locale of `i18nConfig.noindex`, or one of the
 * pages of `NOINDEX_PAGES`.
 */
const inNoindexLocale = (path: string) =>
  i18nConfig.noindex.some((locale) => path.startsWith(`/${locale}/`)) ||
  HELD.some((page) => path.startsWith(page));

/** The pages published in Arabic, each with its English twin. */
const ARABIC_TWINS: Readonly<Record<string, string>> = {
  "/ar/": "/",
  "/ar/break-even-calculator/": "/break-even-calculator/",
  "/ar/business/": "/business/",
  "/ar/compound-interest-calculator/": "/compound-interest-calculator/",
  "/ar/finance/": "/finance/",
  "/ar/loan-calculator/": "/loan-calculator/",
  "/ar/markup-calculator/": "/markup-calculator/",
  "/ar/profit-margin-calculator/": "/profit-margin-calculator/",
  "/ar/roi-calculator/": "/roi-calculator/",
  "/ar/vat-calculator/": "/vat-calculator/",
};

/** LRM, RLM, ALM, U+202A–U+202E and U+2066–U+2069: never in JSON-LD (src/lib/schema). */
const BIDI_CONTROL = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/u;

/** The hreflang links a page should carry: none while its Arabic twin is noindex. */
function expectedAlternates(path: string): Record<string, string> {
  const english = ARABIC_TWINS[path] ?? path;
  const arabic = Object.keys(ARABIC_TWINS).find((ar) => ARABIC_TWINS[ar] === english);
  if (arabic === undefined || inNoindexLocale(arabic)) return {};
  return {
    en: `${ORIGIN}${english}`,
    ar: `${ORIGIN}${arabic}`,
    "x-default": `${ORIGIN}${english}`,
  };
}

test("the sitemap lists exactly the built indexable pages, the 404 and fixtures excluded", async ({
  request,
}) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("xml");
  const urls = sitemapUrls(await response.text());
  // Every built page, except those of a noindex locale: each of these must be noindex itself.
  expect(urls).toEqual(
    builtPages.filter((path) => !inNoindexLocale(path)).map((path) => `${ORIGIN}${path}`),
  );
  for (const path of builtPages.filter(inNoindexLocale)) {
    const html = readFileSync(join("dist", ...path.split("/"), "index.html"), "utf8");
    expect(html, path).toContain('<meta name="robots" content="noindex">');
  }
  for (const url of urls) {
    expect(url).not.toMatch(/\/dev\/|\/404/);
    expect(url.endsWith("/")).toBe(true);
  }
});

test("builds exactly the reviewed Arabic pages", () => {
  expect(builtPages.filter((path) => path.startsWith("/ar/"))).toEqual(
    Object.keys(ARABIC_TWINS).toSorted(),
  );
});

test("holds a published Arabic page out of search until it is approved", async ({
  page,
  request,
}) => {
  // Only the Arabic VAT calculator may be held, until its review is approved.
  for (const arabic of HELD) expect(arabic).toBe("/ar/vat-calculator/");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const arabic of HELD) {
    const english = arabic.slice("/ar".length);
    expect(builtPages, arabic).toContain(arabic);
    expect(sitemap, arabic).not.toContain(`${ORIGIN}${arabic}<`);
    expect(sitemap, english).toContain(`<loc>${ORIGIN}${english}</loc>`);
    expect((await request.get(arabic)).headers()["x-robots-tag"], arabic).toContain("noindex");
    expect((await request.get(english)).headers()["x-robots-tag"], english).toBeUndefined();
    await page.goto(arabic);
    await expect(page.locator('meta[name="robots"]'), arabic).toHaveAttribute("content", "noindex");
    await expect(page.locator('link[rel="canonical"]'), arabic).toHaveCount(0);
    await expect(page.locator('meta[property="og:url"]'), arabic).toHaveCount(0);
    await expect(page.locator('link[rel="alternate"][hreflang]'), arabic).toHaveCount(0);
    await page.goto(english);
    await expect(page.locator('link[rel="canonical"]'), english).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang]'), english).toHaveCount(0);
  }
});

test("indexes the approved Arabic pages, with hreflang both ways", async ({ page, request }) => {
  expect(i18nConfig.noindex).toEqual([]);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const [arabic, english] of Object.entries(ARABIC_TWINS)) {
    if (inNoindexLocale(arabic)) continue;
    // In the sitemap, so IndexNow sends it after the merge: with its copy's `updated` date as
    // lastmod; a home page has no such date, as on `/` (src/pages/sitemap.xml.ts).
    const lastmod = arabic === "/ar/" ? "" : "<lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod>";
    expect(sitemap, arabic).toMatch(new RegExp(`<loc>${ORIGIN}${arabic}</loc>${lastmod}</url>`));
    expect((await request.get(arabic)).headers()["x-robots-tag"], arabic).toBeUndefined();
    const alternates = {
      en: `${ORIGIN}${english}`,
      ar: `${ORIGIN}${arabic}`,
      "x-default": `${ORIGIN}${english}`,
    };
    for (const path of [arabic, english]) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]'), path).toHaveCount(0);
      for (const [hreflang, href] of Object.entries(alternates))
        await expect(
          page.locator(`link[rel="alternate"][hreflang="${hreflang}"]`),
          `${path} ${hreflang}`,
        ).toHaveAttribute("href", href);
    }
  }
  // An English page carries no X-Robots-Tag on a host-less path.
  expect((await request.get("/")).headers()["x-robots-tag"]).toBeUndefined();
});

test("robots.txt names the search and training crawlers, allows all and lists the sitemap", async ({
  request,
}) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const body = await response.text();
  expect(body).toBe(robotsTxt(ORIGIN));
  for (const agent of ["Googlebot", "OAI-SearchBot", "Claude-SearchBot", "GPTBot", "*"])
    expect(body).toContain(`User-agent: ${agent}\nAllow: /\n`);
  expect(body).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  expect(body).not.toMatch(/Disallow/i);
});

test("the IndexNow key file and version.txt are served", async ({ request }) => {
  const key = await request.get(`/${INDEXNOW_KEY}.txt`);
  expect(key.status()).toBe(200);
  expect((await key.text()).trim()).toBe(INDEXNOW_KEY);
  const version = await request.get("/version.txt");
  expect(version.status()).toBe(200);
  expect((await version.text()).trim()).toMatch(/^([0-9a-f]{40}|unknown)$/);
});

for (const path of builtPages.filter((built) => !inNoindexLocale(built))) {
  test(`${path} is self-canonical, matching its JSON-LD url and Open Graph url`, async ({
    page,
  }) => {
    await page.goto(path);
    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveCount(1);
    await expect(canonical).toHaveAttribute("href", `${ORIGIN}${path}`);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      "content",
      `${ORIGIN}${path}`,
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      "content",
      await page.title(),
    );
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    // hreflang only between a page and its indexable twin, plus x-default.
    const alternates = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((links) =>
        Object.fromEntries(
          links.map((link) => [link.getAttribute("hreflang"), link.getAttribute("href")]),
        ),
      );
    expect(alternates).toEqual(expectedAlternates(path));
    // The page's own JSON-LD nodes (their @id is the page URL plus a fragment) name the same URL.
    const own = `${ORIGIN}${path}#`;
    const urls = await page.locator('script[type="application/ld+json"]').evaluateAll(
      (blocks, prefix) =>
        blocks.flatMap((block) => {
          const data = JSON.parse(block.textContent ?? "{}") as {
            "@graph"?: { "@id"?: string; url?: string }[];
          };
          return (data["@graph"] ?? [])
            .filter((node) => node["@id"]?.startsWith(prefix) && node.url !== undefined)
            .map((node) => node.url);
        }),
      own,
    );
    for (const url of urls) expect(url).toBe(`${ORIGIN}${path}`);
    // No invisible bidi controls in structured data, in any locale; the Arabic
    // loan page's FAQ answers isolate their figures on screen.
    const jsonLd = (
      await page.locator('script[type="application/ld+json"]').allTextContents()
    ).join("");
    expect(jsonLd, path).not.toMatch(BIDI_CONTROL);
    // Home (WebSite) and tool pages (WebApplication) carry one; the check is not vacuous there.
    if (path === "/" || path === "/exif-remover/") expect(urls.length).toBeGreaterThan(0);
  });
}

test("the 404 page is noindex, without canonical", async ({ page }) => {
  const response = await page.goto("/no-such-page/");
  expect(response?.status()).toBe(404);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

test("every built page links the default social image, which is served as a PNG", async ({
  page,
  request,
}) => {
  // One visit per built page: the time grows with the site (24 tool pages with the converters).
  test.setTimeout(30_000 + builtPages.length * 2_000);
  const image = `${ORIGIN}/og/default-1200x630.png`;
  for (const path of [...builtPages, "/no-such-page/"]) {
    await page.goto(path);
    await expect(page.locator('meta[property="og:image"]'), path).toHaveAttribute("content", image);
    await expect(page.locator('meta[property="og:image:width"]'), path).toHaveAttribute(
      "content",
      "1200",
    );
    await expect(page.locator('meta[property="og:image:height"]'), path).toHaveAttribute(
      "content",
      "630",
    );
    // The alt text is in the page language (meta.socialImageAlt).
    await expect(page.locator('meta[property="og:image:alt"]'), path).toHaveAttribute(
      "content",
      path.startsWith("/ar/") ? "شعار Avelqor Tools" : "The Avelqor Tools logo",
    );
    await expect(page.locator('meta[name="twitter:card"]'), path).toHaveAttribute(
      "content",
      "summary_large_image",
    );
    await expect(page.locator('meta[name="twitter:image"]'), path).toHaveAttribute(
      "content",
      image,
    );
  }
  const response = await request.get("/og/default-1200x630.png");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
});
