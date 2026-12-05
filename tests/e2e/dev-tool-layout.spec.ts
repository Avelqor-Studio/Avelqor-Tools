/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { TOOL_SECTIONS, TOOL_SLOTS } from "../../src/components/layout/tool-sections";
import { expect, test } from "./fixtures";

// Runs in the `dev-pages` project against `astro dev`: the ToolLayout fixtures (src/pages/dev/
// _tool-layout*.astro) exist only on the dev server.
const FULL = "/dev/tool-layout/";
const MINIMAL = "/dev/tool-layout/minimal/";

// The shared dictionary and the server-only one: the layout renders strings from both.
const ui: Record<string, string> = {
  ...JSON.parse(readFileSync("src/i18n/ui.en.json", "utf8")),
  ...JSON.parse(readFileSync("src/i18n/ui.server.en.json", "utf8")),
};

/** The English UI string for `key`; throws when the key is missing. */
function text(key: string): string {
  const value = ui[key];
  if (value === undefined) throw new Error(`No UI string "${key}"`);
  return value;
}

const sections = (page: Page): Promise<string[]> =>
  page
    .locator("[data-section]")
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset["section"] ?? ""));

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
}

test("renders every section in TOOL_SECTIONS order", async ({ page }) => {
  await open(page, FULL);
  expect(await sections(page)).toEqual([...TOOL_SECTIONS]);
});

test("has exactly one h1, the tool name, and no skipped heading levels", async ({ page }) => {
  await open(page, FULL);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator('[data-section="heading"] h1')).toHaveText("Demo savings calculator");
  // Every heading in the document, those of closed disclosures and the closed search dialog too.
  const levels = await page
    .locator("h1, h2, h3, h4, h5, h6")
    .evaluateAll((els) => els.map((el) => Number(el.tagName.slice(1))));
  expect(levels[0]).toBe(1);
  for (let i = 1; i < levels.length; i++) {
    expect(levels[i], `heading ${i}`).toBeLessThanOrEqual((levels[i - 1] ?? 1) + 1);
  }
});

test("renders the breadcrumb as an ordered list ending in the current page", async ({ page }) => {
  await open(page, FULL);
  const nav = page.getByRole("navigation", { name: text("breadcrumb.label") });
  const items = nav.locator("ol > li");
  await expect(items).toHaveCount(3);
  await expect(items).toHaveText([
    text("breadcrumb.home"),
    text("hub.finance"),
    "Demo savings calculator",
  ]);
  // Ancestors are links; the current page is plain text with aria-current.
  const links = nav.locator("ol > li > a");
  expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual([
    "/",
    "/finance/",
  ]);
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
  await expect(items.last().locator("span")).toHaveAttribute("aria-current", "page");
});

test("shows the privacy line, the notice and the byline from the approved wording", async ({
  page,
}) => {
  await open(page, FULL);
  await expect(page.locator('[data-section="privacy"]')).toHaveText(text("privacy.inputs"));
  await expect(page.getByRole("note")).toHaveText(text("notice.finance"));
  // The exact name, with İ U+0130.
  const byline = page.locator('[data-section="byline"]');
  await expect(byline).toHaveText("By Suliaman İbrahim · Updated November 1, 2026");
  await expect(byline.getByRole("link", { name: "Suliaman İbrahim" })).toHaveAttribute(
    "href",
    "/who-built-this/",
  );
  await expect(byline.locator("time")).toHaveAttribute("datetime", "2026-11-01");
});

test("leaves no wrapper for empty or unfilled slots and no notice when the tool has none", async ({
  page,
}) => {
  await open(page, MINIMAL);
  const slots: readonly string[] = TOOL_SLOTS;
  expect(await sections(page)).toEqual(
    TOOL_SECTIONS.filter((name) => !slots.includes(name) && name !== "notice"),
  );
  // The ad slot is passed but renders nothing, as AdSlot does with ADS_ENABLED off. Markup only:
  // ToolLayout's inline CSS names the section in a selector.
  await expect(page.locator('[data-section="ad"]')).toHaveCount(0);
  expect(await page.content()).not.toMatch(/<[^>]+\sdata-section="ad"/);
});

test("hides the next-step card and related tools when no target is live", async ({ page }) => {
  await open(page, MINIMAL);
  await expect(page.locator('[data-section="next-step"]')).toHaveCount(0);
  await expect(page.locator('[data-section="related"]')).toHaveCount(0);
  await expect(page.getByRole("heading", { name: text("nextStep.heading") })).toHaveCount(0);
  expect(await page.content()).not.toContain("demo-later");
});

test("links the next step to the live target with the current values", async ({ page }) => {
  await open(page, FULL);
  const card = page.locator('[data-section="next-step"]');
  await expect(card.getByRole("heading", { level: 2 })).toHaveText(text("nextStep.heading"));
  await expect(card).toContainText("Shows the monthly payment of a loan.");
  await expect(card).toContainText(text("nextStep.inputs"));
  const link = card.getByRole("link", { name: "Demo loan calculator" });
  await expect(link).toHaveAttribute("href", "/demo-loan/#v=1&p=1000");
  const box = await link.boundingBox();
  await page.locator('[data-section="tool"]').getByLabel("Amount").fill("2500");
  await expect(link).toHaveAttribute("href", "/demo-loan/#v=1&p=2500");
  expect(await link.boundingBox()).toEqual(box);
});

test("renders the worked example computed at build time from the tool's logic", async ({
  page,
}) => {
  await open(page, FULL);
  const example = page.locator('[data-section="worked-example"]');
  await expect(example.getByRole("heading", { level: 2 })).toHaveText(
    text("workedExample.heading"),
  );
  await expect(example.getByRole("heading", { level: 3 })).toHaveText([
    text("workedExample.inputs"),
    text("workedExample.results"),
  ]);
  await expect(example.locator("dt")).toHaveText(["Amount", "Doubled"]);
  await expect(example.locator("dd.figures")).toHaveText(["1,000", "2,000"]);
  // The island shows the same text for the same input: same logic, same Intl options.
  const tool = page.locator('[data-section="tool"]');
  await expect(tool.getByLabel("Amount")).toHaveValue("1000");
  await expect(example.locator("dd").last()).toHaveText(
    (await tool.locator("output").textContent()) ?? "",
  );
});

test("fills the placeholders in the copy and leaves none on the page", async ({ page }) => {
  await open(page, FULL);
  await expect(page.locator('[data-section="direct-answer"]')).toContainText(
    "so 1,000 becomes 2,000.",
  );
  await expect(page.locator("main")).not.toContainText("{{", { useInnerText: true });
});

test("renders the FAQ as plain headings and answers with the exact text", async ({ page }) => {
  await open(page, FULL);
  const faq = page.locator('[data-section="faq"] section#faq');
  await expect(faq.getByRole("heading", { level: 2 })).toHaveText(text("faq.heading"));
  await expect(faq.locator('h3[data-faq="question"]')).toHaveText([
    "What does this demo tool do?",
    "Is this page published?",
    "Why does it have a notice?",
    "Where do these answers come from?",
  ]);
  await expect(faq.locator('p[data-faq="answer"]')).toHaveText([
    // Filled from the example and the computed result, so FAQPage JSON-LD matches.
    "It doubles the amount you enter: 1,000 becomes 2,000.",
    "No. It exists only on the development server.",
    "It is in the finance hub, which shows one.",
    "From the demo fixture, not real content.",
  ]);
  // Each answer directly follows its question.
  const pairs = await faq
    .locator('[data-faq="question"]')
    .evaluateAll((els) => els.map((el) => el.nextElementSibling?.getAttribute("data-faq")));
  expect(pairs).toEqual(["answer", "answer", "answer", "answer"]);
});

test("lists only the live related tools", async ({ page }) => {
  await open(page, FULL);
  const related = page.locator('[data-section="related"]');
  await expect(related.getByRole("heading", { level: 2 })).toHaveText(text("related.heading"));
  const links = related.getByRole("listitem").getByRole("link");
  await expect(links).toHaveText([
    "Demo loan calculator",
    "Demo budget planner",
    "Demo savings goal",
  ]);
  expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual([
    "/demo-loan/",
    "/demo-budget/",
    "/demo-goal/",
  ]);
  await expect(related.locator('svg[aria-hidden="true"]')).toHaveCount(3);
  expect(await page.content()).not.toContain("demo-later");
});

test("hydrates without console warnings or errors", async ({ page }) => {
  const messages: string[] = [];
  page.on("console", (message) => {
    if (["warning", "error"].includes(message.type())) messages.push(message.text());
  });
  page.on("pageerror", (error) => messages.push(error.message));
  await open(page, FULL);
  await page.locator('[data-section="tool"]').getByLabel("Amount").fill("2500");
  await expect(page.locator('[data-section="next-step"] a')).toHaveAttribute("href", /p=2500$/);
  expect(messages).toEqual([]);
});

test("serves the island's markup and every section before any script runs", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(FULL);
  expect(await sections(page)).toEqual([...TOOL_SECTIONS]);
  const tool = page.locator('[data-section="tool"]');
  await expect(tool.getByLabel("Amount")).toHaveValue("1000");
  await expect(tool.locator("output")).toHaveText("2,000");
  // Before hydration the next-step link goes to the plain target path.
  await expect(page.locator('[data-section="next-step"] a')).toHaveAttribute("href", "/demo-loan/");
  await context.close();
});

for (const colorScheme of ["light", "dark"] as const) {
  for (const path of [FULL, MINIMAL]) {
    test(`has no axe violations (${path}, ${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await open(page, path);
      const { violations } = await new AxeBuilder({ page }).exclude("astro-dev-toolbar").analyze();
      expect(violations).toEqual([]);
    });
  }
}

// The site chrome's own scripts (header and search, theme toggle): small same-origin
// modules, the only component scripts on a tool page.
const CHROME_SCRIPTS = [
  "/src/components/layout/Header.astro",
  "/src/components/layout/ThemeToggle.astro",
];

test("the layout components emit no JS; islands sit only in the tool and next step", async ({
  page,
}) => {
  await open(page, FULL);
  // Under astro dev every component's CSS arrives as a `type=style` module; a component <script>
  // arrives as `?astro&type=script`. Only the chrome's two scripts may.
  const srcs = await page
    .locator("script[src]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("src") ?? ""));
  const layoutSrcs = srcs.filter((src) => src.startsWith("/src/components/layout/"));
  expect(layoutSrcs.length).toBeGreaterThan(0);
  const scripts = srcs.filter((src) => src.includes("type=script"));
  expect(new Set(scripts.map((src) => src.split("?")[0]))).toEqual(new Set(CHROME_SCRIPTS));
  // Inline scripts are Astro's island loaders and directives, emitted next to the first island
  // rendered with each. Named slots render before the default slot, so the loader sits in the
  // next step. The JSON-LD data block in the head is not a script that runs
  // (dev-json-ld.spec.ts).
  const section = (els: Element[]) =>
    els.map((el) => el.closest<HTMLElement>("[data-section]")?.dataset["section"] ?? "");
  // Also not counted: the theme bootstrap in <head> and the search index data
  // block (type=application/json), which never runs.
  const inline = await page
    .locator(
      'body script:not([src]):not([type="application/ld+json"]):not([type="application/json"])',
    )
    .evaluateAll(section);
  expect(new Set(inline)).toEqual(new Set(["tool", "next-step"]));
  expect(await page.locator("astro-island").evaluateAll(section)).toEqual(["tool", "next-step"]);
  await expect(page.locator('[data-section="next-step"] astro-island')).toHaveAttribute(
    "component-url",
    /NextStepLink\.svelte/,
  );
});

test("does not shift layout through load and hydration (CLS ≈ 0)", async ({ page }) => {
  await page.addInitScript(() => {
    const store = window as unknown as { cls: number };
    store.cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[]) {
        if (!entry.hadRecentInput) store.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await open(page, FULL);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const cls = await page.evaluate(() => (window as unknown as { cls: number }).cls);
  expect(cls).toBeLessThanOrEqual(0.005);
});

// The full fixture forces AdSlot on (`enabled`), as it renders with ADS_ENABLED=true.
const AD_SIZES = [
  { viewport: { width: 360, height: 800 }, box: { width: 300, height: 250 } },
  { viewport: { width: 1440, height: 900 }, box: { width: 728, height: 90 } },
];

for (const { viewport, box } of AD_SIZES) {
  test(`reserves a ${box.width}×${box.height} ad box at ${viewport.width} px that never shifts`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      type Shift = PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
        sources: { node: Node | null }[];
      };
      const store = window as unknown as { cls: number; adCls: number; adSizes: string[] };
      store.cls = 0;
      store.adCls = 0;
      store.adSizes = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Shift[]) {
          if (entry.hadRecentInput) continue;
          store.cls += entry.value;
          const ad = document.querySelector('[data-section="ad"]');
          if (entry.sources.some(({ node }) => node !== null && ad?.contains(node))) {
            store.adCls += entry.value;
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
      // Every size the box takes, from its first layout on.
      document.addEventListener("DOMContentLoaded", () => {
        const adBox = document.querySelector(".ad-box");
        if (adBox === null) return;
        new ResizeObserver((entries) => {
          for (const { borderBoxSize } of entries) {
            const size = borderBoxSize[0];
            store.adSizes.push(`${size?.inlineSize}×${size?.blockSize}`);
          }
        }).observe(adBox);
      });
    });
    await open(page, FULL);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const ad = page.locator('[data-section="ad"]');
    await expect(ad.locator(".ad-label")).toHaveText(text("ad.label"));
    await expect(ad.locator(".ad-box")).toHaveCount(1);
    const { cls, adCls, adSizes } = await page.evaluate(() => {
      const { cls, adCls, adSizes } = window as unknown as {
        cls: number;
        adCls: number;
        adSizes: string[];
      };
      return { cls, adCls, adSizes };
    });
    console.log(`Whole-page CLS at ${viewport.width} px: ${cls}`);
    expect(adSizes).toEqual([`${box.width}×${box.height}`]);
    expect(adCls).toBe(0);
  });
}

test("keeps the ad 150 px from the tool and from any Download, Export, Generate or Copy control", async ({
  page,
}) => {
  for (const { viewport } of AD_SIZES) {
    await page.setViewportSize(viewport);
    await open(page, FULL);
    const ad = await page.locator('[data-section="ad"]').boundingBox();
    const tool = await page.locator('[data-section="tool"]').boundingBox();
    if (ad === null || tool === null) throw new Error("No ad or tool section");
    expect(ad.y - (tool.y + tool.height)).toBeGreaterThanOrEqual(150);
    const controls = page
      .locator("button, a, [role=button]")
      .filter({ hasText: /download|export|generate|copy/i });
    for (const control of await controls.all()) {
      const rect = await control.boundingBox();
      if (rect === null) continue;
      const dx = Math.max(ad.x - (rect.x + rect.width), rect.x - (ad.x + ad.width), 0);
      const dy = Math.max(ad.y - (rect.y + rect.height), rect.y - (ad.y + ad.height), 0);
      expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(150);
    }
  }
});

test("loads no ad code and makes no third-party request with the ad slot on", async ({
  page,
  baseURL,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await open(page, FULL);
  await page.waitForLoadState("networkidle");
  expect(requests.length).toBeGreaterThan(0);
  const origin = new URL(baseURL ?? "").origin;
  expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  expect(
    requests.filter((url) => /adsbygoogle|googlesyndication|doubleclick|adservice/.test(url)),
  ).toEqual([]);
  expect(await page.content()).not.toMatch(/adsbygoogle|<ins\b/);
});

test("puts the tool's first control above the fold on a 360×640 screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, FULL);
  const box = await page.locator('[data-section="tool"]').getByLabel("Amount").boundingBox();
  expect(box).not.toBeNull();
  expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(640);
});

test("dist/ ships no ToolLayout fixture route", () => {
  // `pnpm test:e2e` builds dist/ before Playwright starts.
  expect(existsSync("dist/index.html")).toBe(true);
  for (const route of ["dist/dev/tool-layout", "dist/demo-tool"]) {
    expect(existsSync(route), route).toBe(false);
  }
  // Pages, sitemaps and scripts alike: no file names a fixture route or the demo island.
  const demo = /dev\/tool-layout|demo-(?:tool|loan|budget|goal|later)|ToolLayoutDemo/;
  const leaks: string[] = [];
  for (const entry of readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:html|xml|txt|json|js|css)$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    if (demo.test(readFileSync(file, "utf8"))) {
      leaks.push(file);
    }
  }
  expect(leaks).toEqual([]);
});

test("dist/ has no ad slot markup or ad code with ADS_ENABLED off", () => {
  // The e2e build runs with the default flag. This guards the tool routes.
  // Markup only for the slot: a page that imports AdSlot still ships its CSS.
  expect(existsSync("dist/index.html")).toBe(true);
  const markup =
    /<[^>]+\s(?:data-section="ad"|class="[^"]*\bad-(?:slot|box|label)\b)|>Advertisement</;
  const adCode = /adsbygoogle|googlesyndication|doubleclick/;
  const found: string[] = [];
  for (const entry of readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:html|js|css)$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    const code = readFileSync(file, "utf8");
    if (adCode.test(code) || (file.endsWith(".html") && markup.test(code))) found.push(file);
  }
  expect(found).toEqual([]);
});
