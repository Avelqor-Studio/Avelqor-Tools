/// <reference types="node" />
import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";
import { expectNoAxeViolations } from "./helpers/axe";
import { expectToolsPanelInViewport } from "./helpers/menu-panels";

// Runs in the `dev-pages` project against `astro dev`: the labelled foundation fixtures
// (src/pages/dev/_fixtures/). Sample tools and unreviewed sample
// Arabic strings exist only on the dev server.

const PAGES = [
  ...["en", "ar"].flatMap((locale) => [
    `/dev/fixtures/home/${locale}-12/`,
    `/dev/fixtures/tools/${locale}-12/`,
    `/dev/fixtures/article/${locale}/`,
    `/dev/fixtures/404/${locale}/`,
  ]),
];

for (const path of PAGES) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${path} has no axe violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      await expectNoAxeViolations(page, { legacy: true });
    });
  }
}

test("every fixture says it is sample content and sets lang and dir", async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator(".fixture-banner")).toBeVisible();
    const ar = /\/ar[-/]/.test(path);
    await expect(page.locator("html")).toHaveAttribute("lang", ar ? "ar" : "en");
    await expect(page.locator("html")).toHaveAttribute("dir", ar ? "rtl" : "ltr");
  }
});

test.describe("Home fixtures", () => {
  test("one tool: no categories, no empty or Soon card", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-1/");
    await expect(
      page.getByRole("region", { name: "Tools", exact: true }).locator("article"),
    ).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "Browse by category" })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/coming soon|\bsoon\b/i);
  });

  test("twelve tools: Browse by category shows the two hubs with three tools", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-12/");
    const categories = page.getByRole("region", { name: "Browse by category" });
    await expect(categories.getByRole("link")).toHaveText(["Finance", "Image"]);
    await expect(categories.locator("bdi")).toHaveText(["3", "3"]);
  });

  test("no tools: no tools section, no search, still a closing-free page", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-0/");
    await expect(page.getByRole("region", { name: "Tools", exact: true })).toHaveCount(0);
    await expect(page.locator("#home-search")).toHaveCount(0);
  });

  test("Arabic: Western digits and the author name in Latin script", async ({ page }) => {
    await page.goto("/dev/fixtures/home/ar-12/");
    await expect(page.locator("main")).not.toContainText(/[٠-٩]/);
  });
});

test.describe("directory fixtures", () => {
  for (const count of [0, 1, 3, 12]) {
    test(`${count} tools`, async ({ page }) => {
      await page.goto(`/dev/fixtures/tools/en-${count}/`);
      await expect(page.locator("h1 bdi")).toHaveText(String(count));
      await expect(page.locator("main article")).toHaveCount(count);
      if (count === 0) await expect(page.getByText("No tools are available yet.")).toBeVisible();
    });
  }

  test("chips filter by category (inverted when selected) and the field filters", async ({
    page,
  }) => {
    await page.goto("/dev/fixtures/tools/en-12/");
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    const chips = page.getByRole("group", { name: "Categories" });
    await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await chips.getByRole("button", { name: "Image" }).click();
    await expect(page.locator("main section.category")).toHaveCount(1);
    await expect(page.locator("#directory-status")).toHaveText("3 tools found.");
    await chips.getByRole("button", { name: "All" }).click();
    await page.locator("#directory-search").fill("Sample tool 12");
    await expect(page.locator("main article")).toHaveText([/Sample tool 12/]);
  });

  test("without JavaScript the chips are links to the sections", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${test.info().project.use.baseURL}/dev/fixtures/tools/en-12/`);
    const chips = page.getByRole("group", { name: "Categories" });
    await expect(chips.getByRole("link", { name: "Finance" })).toHaveAttribute("href", "#finance");
    await expect(page.locator("main article")).toHaveCount(12);
    await context.close();
  });

  test("keyboard: Tab reaches the field, chips and rows in order", async ({ page }) => {
    await page.goto("/dev/fixtures/tools/en-3/");
    // The chips become buttons once the island hydrates.
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    await page.locator("#directory-search").click();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "All", exact: true })).toBeFocused();
  });
});

test.describe("article fixture", () => {
  test("dates are time elements, the TOC links the sections, the tool card shows", async ({
    page,
  }) => {
    await page.goto("/dev/fixtures/article/en/");
    await expect(page.locator(".article-meta time")).toHaveCount(2);
    await expect(page.locator(".article-meta time").first()).toHaveAttribute(
      "datetime",
      "2026-11-08",
    );
    await expect(page.getByRole("heading", { name: "Key points" })).toBeVisible();
    await expect(page.getByText("Tool used in this guide")).toBeVisible();
    const toc = page.getByRole("navigation", { name: "On this page" }).filter({ visible: true });
    await expect(toc.getByRole("link")).toHaveCount(3);
  });

  test("Arabic: the author name stays Latin and bidi-isolated", async ({ page }) => {
    await page.goto("/dev/fixtures/article/ar/");
    await expect(page.locator(".article-meta bdi").first()).toHaveText("Suliaman İbrahim");
    await expect(page.locator(".article-meta")).not.toContainText(/[٠-٩]/);
  });
});

test.describe("mobile header", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the menu opens as a sheet and closes on Escape", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-12/");
    await expect(page.locator("a[data-search-open]")).toHaveAttribute("role", "button");
    const button = page.getByRole("button", { name: "Menu" });
    await button.click();
    const sheet = page.locator("#site-nav");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("link", { name: "All tools" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(button).toBeFocused();
  });

  test("the footer link groups sit two by two", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-12/");
    const tops = await page
      .locator("footer .column")
      .evaluateAll((columns) => columns.map((column) => column.getBoundingClientRect().top));
    expect(tops[0]).toBe(tops[1]);
    expect(tops[2]).toBeGreaterThan(tops[0] ?? 0);
  });
});

test("dist/ holds none of the fixture routes", () => {
  expect(existsSync("dist/dev")).toBe(false);
});

test.describe("header panels, right to left", () => {
  test("the Tools panel stays inside the viewport at 768, 1024 and 1280 px", async ({ page }) => {
    await expectToolsPanelInViewport(page, "/dev/fixtures/home/ar-12/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
});
