import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";

// The text pages' table of contents (TableOfContents.astro, DocumentLayout.astro) and the site's
// scrollbars (base.css). From 1100 px the TOC sits in its own sticky side column and must never
// cover the text while the page scrolls (it once stuck over the prose); below 1100 px it is an
// inline, non-sticky disclosure. Checked in both directions (RTL forced on the English page, as
// Arabic text pages are not built yet) and both color schemes.

const TOC_PAGES = ["/about/", "/contact/", "/methodology/", "/privacy/", "/terms/", "/cookies/"];
const LONGEST = "/privacy/";
const SCROLL_STOPS = [0, 0.25, 0.5, 0.75, 1];
// Below the sticky header: its 64 px bar and 1 px hairline, then var(--space-6).
const STICKY_TOP = 64 + 1 + 24;

type Box = { x: number; y: number; width: number; height: number };

async function box(locator: Locator): Promise<Box> {
  const found = await locator.boundingBox();
  if (!found) throw new Error("element has no box");
  return found;
}

const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function open(page: Page, path: string, dir: "ltr" | "rtl"): Promise<void> {
  await page.goto(path);
  if (dir === "rtl") await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
}

async function scrollToFraction(page: Page, fraction: number): Promise<void> {
  await page.evaluate((f) => {
    window.scrollTo(0, (document.documentElement.scrollHeight - window.innerHeight) * f);
  }, fraction);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

const side = (page: Page) => page.locator('nav[data-toc="side"]');
const inline = (page: Page) => page.locator('nav[data-toc="inline"]');

test.describe("side table of contents (from 1100 px)", () => {
  for (const width of [1100, 1280, 1920]) {
    for (const dir of ["ltr", "rtl"] as const) {
      for (const scheme of ["light", "dark"] as const) {
        test(`never covers the text while scrolling at ${width} px (${dir}, ${scheme})`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 800 });
          await page.emulateMedia({ colorScheme: scheme });
          await open(page, LONGEST, dir);
          await expect(side(page)).toBeVisible();
          await expect(inline(page)).toBeHidden();
          const article = page.locator("article.body");

          for (const stop of SCROLL_STOPS) {
            await scrollToFraction(page, stop);
            const toc = await box(side(page));
            const text = await box(article);
            expect(intersects(toc, text), `overlap at ${stop}`).toBe(false);
            if (dir === "ltr") expect(toc.x).toBeGreaterThanOrEqual(text.x + text.width);
            else expect(toc.x + toc.width).toBeLessThanOrEqual(text.x);
            // Sticky: mid-page it stays in view at the top offset. Near the end the column's end
            // may push it up, which is correct.
            if (stop === 0.25 || stop === 0.5) {
              expect(Math.round(toc.y)).toBe(STICKY_TOP);
              expect(toc.y + toc.height).toBeLessThanOrEqual(800);
            }
          }
        });
      }
    }
  }

  for (const path of TOC_PAGES) {
    test(`${path} lists every section once and each link targets its heading`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(path);
      const headings = await page
        .locator("article.body .prose h2")
        .evaluateAll((els) => els.map((el) => [el.id, el.textContent?.trim() ?? ""]));
      const links = await side(page)
        .getByRole("link")
        .evaluateAll((els) =>
          els.map((el) => [el.getAttribute("href")?.slice(1) ?? "", el.textContent?.trim() ?? ""]),
        );
      expect(links).toEqual(headings);
      expect(headings.length).toBeGreaterThanOrEqual(4);
    });
  }

  test("is a labelled list, not a disclosure, and works from the keyboard", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "WebKit skips links on Tab by default");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(LONGEST);
    const nav = page.getByRole("navigation", { name: "On this page" });
    await expect(nav).toHaveCount(1); // the inline one is display: none, out of the a11y tree
    await expect(side(page).locator("details, summary")).toHaveCount(0);

    const links = side(page).getByRole("link");
    const third = links.nth(2);
    const slug = ((await third.getAttribute("href")) ?? "").slice(1);
    await third.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`#${slug}$`));
    const heading = page.locator(`[id="${slug}"]`);
    await expect(heading).toBeInViewport();
    expect(intersects(await box(side(page)), await box(heading))).toBe(false);
  });

  test("marks the current section where :target-current is supported", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(LONGEST);
    const links = side(page).getByRole("link");
    const supported = await links.first().evaluate((el) => {
      try {
        el.matches(":target-current");
        return true;
      } catch {
        return false;
      }
    });
    test.skip(!supported, "this engine has no :target-current (no link is marked, by design)");
    await links.nth(3).click();
    await expect
      .poll(() => links.evaluateAll((els) => els.map((el) => el.matches(":target-current"))))
      .toEqual(Array.from({ length: await links.count() }, (_, index) => index === 3));
    // The shipped rule styles it (the CSS minifier doesn't know the pseudo-class but keeps it).
    const weight = (index: number) =>
      links.nth(index).evaluate((el) => getComputedStyle(el).fontWeight);
    expect(Number(await weight(3))).toBeGreaterThan(Number(await weight(0)));
  });
});

test.describe("inline table of contents (below 1100 px)", () => {
  for (const width of [360, 390, 768, 1099]) {
    for (const dir of ["ltr", "rtl"] as const) {
      test(`stays in the flow and clear of the text at ${width} px (${dir})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await open(page, LONGEST, dir);
        await expect(inline(page)).toBeVisible();
        await expect(side(page)).toBeHidden();
        expect(await inline(page).evaluate((el) => getComputedStyle(el).position)).toBe("static");
        const prose = page.locator("article.body .prose");
        for (const stop of SCROLL_STOPS) {
          await scrollToFraction(page, stop);
          const toc = await box(inline(page));
          const text = await box(prose);
          expect(intersects(toc, text), `overlap at ${stop}`).toBe(false);
          expect(toc.y + toc.height).toBeLessThanOrEqual(text.y);
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, "horizontal overflow").toBeLessThanOrEqual(0);
      });
    }
  }

  test("can be closed and opened, and its links still lead to their sections", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(LONGEST);
    const summary = inline(page).locator("summary");
    const list = inline(page).locator("ol");
    await expect(list).toBeVisible();
    await summary.click();
    await expect(list).toBeHidden();
    await summary.press("Enter");
    await expect(list).toBeVisible();
    const link = inline(page).getByRole("link").last();
    const slug = ((await link.getAttribute("href")) ?? "").slice(1);
    await link.click();
    await expect(page.locator(`[id="${slug}"]`)).toBeInViewport();
  });
});

test.describe("scrollbars", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`use the input-border thumb on a transparent track (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1280, height: 400 });
      await page.goto(LONGEST);
      const result = await page.evaluate(() => {
        if (!CSS.supports("scrollbar-color", "red blue")) return null;
        const probe = document.createElement("div");
        probe.style.color = "var(--border-input)";
        document.body.append(probe);
        const thumb = getComputedStyle(probe).color;
        probe.remove();
        const toc = document.querySelector('nav[data-toc="side"]');
        // The width is checked in the site's CSS, not as a computed value: Playwright's Firefox
        // computes scrollbar-width "none" on every element, even on a page without any CSS.
        const widthRules: string[] = [];
        const scan = (rules: CSSRuleList) => {
          for (const rule of rules) {
            if (rule instanceof CSSStyleRule && rule.style.getPropertyValue("scrollbar-width"))
              widthRules.push(rule.selectorText);
            if ("cssRules" in rule) scan((rule as CSSGroupingRule).cssRules);
          }
        };
        for (const sheet of document.styleSheets) scan(sheet.cssRules);
        return {
          thumb,
          root: getComputedStyle(document.documentElement).scrollbarColor,
          toc: toc ? getComputedStyle(toc).scrollbarColor : "",
          widthRules,
        };
      });
      test.skip(result === null, "this engine has no scrollbar-color");
      if (!result) return;
      expect(result.root).toBe(`${result.thumb} rgba(0, 0, 0, 0)`);
      expect(result.toc, "inner scroll areas inherit it").toBe(result.root);
      expect(result.widthRules, "default width: hit area unchanged").toEqual([]);
    });
  }

  test("keep the browser's scrollbar width, so the gutter doesn't change", async ({ page }) => {
    await page.goto(LONGEST);
    const widths = await page.evaluate(() => {
      const make = (auto: boolean) => {
        const el = document.createElement("div");
        el.style.cssText = "overflow: scroll; inline-size: 100px; block-size: 100px;";
        if (auto) el.style.scrollbarColor = "auto";
        document.body.append(el);
        const width = el.offsetWidth - el.clientWidth;
        el.remove();
        return width;
      };
      return { styled: make(false), native: make(true) };
    });
    expect(widths.styled).toBe(widths.native);
  });
});
