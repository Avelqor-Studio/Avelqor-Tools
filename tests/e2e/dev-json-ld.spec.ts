import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// Structured data on the ToolLayout fixtures (dev server only, like dev-tool-layout.spec.ts):
// the page's JSON-LD parses, has the required properties and repeats the visible text exactly.
const FULL = "/dev/tool-layout/";
const MINIMAL = "/dev/tool-layout/minimal/";
const SITE = "https://tools.avelqor.com";

type Node = Record<string, unknown> & { "@type": string };

const LD = 'script[type="application/ld+json"]';

/** The page's JSON-LD: exactly one block, in the head, served without running any script. */
async function jsonLd(page: Page, path: string): Promise<{ raw: string; nodes: Node[] }> {
  await page.goto(path);
  await expect(page.locator(LD)).toHaveCount(1);
  await expect(page.locator(`head > ${LD}`)).toHaveCount(1);
  const raw = (await page.locator(LD).textContent()) ?? "";
  const graph = JSON.parse(raw);
  expect(graph["@context"]).toBe("https://schema.org");
  return { raw, nodes: graph["@graph"] };
}

const byType = (nodes: Node[], type: string): Node => {
  const found = nodes.filter((node) => node["@type"] === type);
  expect(found, type).toHaveLength(1);
  return found[0] as Node;
};

const texts = (page: Page, selector: string): Promise<(string | null)[]> =>
  page.locator(selector).evaluateAll((els) => els.map((el) => el.textContent));

test("has one JSON-LD block with the tool page's nodes and required properties", async ({
  page,
}) => {
  const { nodes } = await jsonLd(page, FULL);
  expect(nodes.map((node) => node["@type"])).toEqual([
    "WebSite",
    "Organization",
    "Person",
    "WebApplication",
    "BreadcrumbList",
    "FAQPage",
  ]);
  expect(byType(nodes, "WebSite")).toMatchObject({ name: "Avelqor Tools", url: `${SITE}/` });
  expect(byType(nodes, "WebApplication")).toMatchObject({
    name: "Demo savings calculator",
    url: `${SITE}/demo-tool/`,
    applicationCategory: "FinanceApplication",
    operatingSystem: "Any (web browser)",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0" },
  });
});

test("repeats the visible FAQ text exactly, placeholders filled", async ({ page }) => {
  const { nodes } = await jsonLd(page, FULL);
  const questions = byType(nodes, "FAQPage")["mainEntity"] as {
    name: string;
    acceptedAnswer: { text: string };
  }[];
  const visible = '[data-section="faq"] [data-faq=';
  const shown = await texts(page, `${visible}"question"]`);
  expect(shown).toHaveLength(4);
  expect(questions.map((question) => question.name)).toEqual(shown);
  expect(questions.map((question) => question.acceptedAnswer.text)).toEqual(
    await texts(page, `${visible}"answer"]`),
  );
  expect(questions[0]?.acceptedAnswer.text).toBe(
    "It doubles the amount you enter: 1,000 becomes 2,000.",
  );
});

test("repeats the visible breadcrumb trail with absolute URLs", async ({ page }) => {
  const { nodes } = await jsonLd(page, FULL);
  const items = byType(nodes, "BreadcrumbList")["itemListElement"] as {
    position: number;
    name: string;
    item: string;
  }[];
  const trail = page.getByRole("navigation", { name: "Breadcrumb" }).locator("ol > li");
  // Ancestors are links; the current page is plain text and keeps the tool's own URL in
  // JSON-LD (here the demo tool's /demo-tool/, not the fixture's /dev/ path).
  const hrefs = await trail
    .locator("a")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
  expect(hrefs).toHaveLength(2);
  await expect(trail).toHaveCount(3);
  await expect(trail.last().locator("a")).toHaveCount(0);
  expect(items.map((item) => item.position)).toEqual([1, 2, 3]);
  expect(items.map((item) => item.name)).toEqual(
    await trail.evaluateAll((els) => els.map((el) => el.textContent?.trim())),
  );
  expect(items.slice(0, 2).map((item) => item.item)).toEqual(
    hrefs.map((href) => new URL(href, SITE).href),
  );
  expect(items[2]?.item).toBe(new URL("/demo-tool/", SITE).href);
});

test("names the byline's author and date: the Person as author, the Organization as publisher", async ({
  page,
}) => {
  const { nodes } = await jsonLd(page, FULL);
  const person = byType(nodes, "Person");
  const byline = page.locator('[data-section="byline"]');
  const href = await byline.getByRole("link").getAttribute("href");
  // The exact name, with İ U+0130.
  expect(person["name"]).toBe("Suliaman İbrahim");
  expect(person["url"]).toBe(new URL(href ?? "", SITE).href);
  const app = byType(nodes, "WebApplication");
  expect(app["author"]).toEqual({ "@id": person["@id"] });
  expect(app["publisher"]).toEqual({ "@id": byType(nodes, "Organization")["@id"] });
  expect(app["dateModified"]).toBe(await byline.locator("time").getAttribute("datetime"));
});

test("names only the production site and no rating or review", async ({ page }) => {
  const { raw } = await jsonLd(page, FULL);
  expect(await page.content()).not.toContain("pages.dev");
  expect(raw).not.toContain("<");
  const urls = raw.match(/[a-z]+:\/\/[^"]*/g) ?? [];
  expect(urls.filter((url) => url !== "https://schema.org").length).toBeGreaterThan(0);
  for (const url of urls.filter((url) => url !== "https://schema.org")) {
    // The Organization is the one node on another host: the studio site.
    expect(url.startsWith(`${SITE}/`) || url.startsWith("https://avelqor.com/"), url).toBe(true);
  }
  expect(raw).not.toMatch(/aggregateRating|"review"|ratingValue|ratingCount/);
});

test("leaves FAQPage out when the FAQ is not on the page", async ({ page }) => {
  const { nodes } = await jsonLd(page, MINIMAL);
  await expect(page.locator("[data-faq]")).toHaveCount(0);
  expect(nodes.map((node) => node["@type"])).toEqual([
    "WebSite",
    "Organization",
    "Person",
    "WebApplication",
    "BreadcrumbList",
  ]);
});

test("adds no client JS: the block is server-rendered and loads no module", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const { nodes } = await jsonLd(page, FULL);
  expect(nodes).toHaveLength(6);
  await context.close();

  const scripted = await browser.newPage();
  const requests: string[] = [];
  scripted.on("request", (request) => requests.push(request.url()));
  await scripted.goto(FULL);
  await scripted.waitForLoadState("networkidle");
  expect(requests.filter((url) => /JsonLd|lib\/schema/.test(url))).toEqual([]);
  await scripted.close();
});
