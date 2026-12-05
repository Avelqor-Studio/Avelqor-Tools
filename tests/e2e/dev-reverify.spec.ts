/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { parseTokens, resolve, toHex } from "../../src/styles/contrast";
import { expect, test } from "./fixtures";

// Runs in the `dev-pages` project against `astro dev`. Covers:
// - SkipLink, NextStepCard and RelatedTools against the design direction v2 colors (the
//   components are unchanged; this checks them, it does not restyle them);
// - header v2: the header Theme popover and the category menus share
//   the header's disclosure behavior (Escape, focus return, outside click, one open at a time); the
//   mobile menu is a native popover with the categories as accordions;
// - language-switcher targets for every page type (/dev/fixtures/language/).

const FULL = "/dev/tool-layout/";
const themes = parseTokens(readFileSync("src/styles/tokens.css", "utf8"));
const hex = (scheme: "light" | "dark", name: string) =>
  toHex(resolve(themes[scheme], `var(${name})`));
const rgbToHex = (rgb: string) =>
  `#${(rgb.match(/\d+/g) ?? [])
    .slice(0, 3)
    .map((n) => Number(n).toString(16).padStart(2, "0"))
    .join("")}`;

/** The header script starts when the browser is idle (src/scripts/chrome.ts). */
const chromeReady = (page: Page) =>
  expect(page.locator("a[data-search-open]")).toHaveAttribute("role", "button");

test.describe("re-verification: SkipLink, NextStepCard, RelatedTools", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`colors follow design direction v2 (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(FULL);
      const accent = [hex(scheme, "--accent"), hex(scheme, "--accent-hover")];
      for (const section of ["next-step", "related"]) {
        const root = page.locator(`[data-section="${section}"]`);
        await expect(root).toBeVisible();
        // No petrol anywhere inside: text, borders and fills are neutral tokens.
        const colors = await root.evaluate((el) =>
          [el, ...el.querySelectorAll("*")].flatMap((node) => {
            const style = getComputedStyle(node);
            return [style.color, style.backgroundColor, style.borderTopColor];
          }),
        );
        for (const color of colors) expect(accent).not.toContain(rgbToHex(color));
        // Links are the text color.
        for (const link of await root.locator("a").all()) {
          expect(rgbToHex(await link.evaluate((el) => getComputedStyle(el).color))).toBe(
            hex(scheme, "--ink"),
          );
        }
      }
      // Card surfaces: the card gradient over the solid surface, hairline border.
      const card = page.locator('[data-section="next-step"] .next-step');
      expect(await card.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(
        "linear-gradient",
      );
      expect(rgbToHex(await card.evaluate((el) => getComputedStyle(el).borderTopColor))).toBe(
        hex(scheme, "--hairline"),
      );
    });

    test(`the skip link is inverted and readable when focused (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(FULL);
      await page.keyboard.press("Tab");
      const skip = page.getByRole("link", { name: "Skip to content" });
      await expect(skip).toBeFocused();
      await expect(skip).toBeInViewport();
      const [fg, bg] = await skip.evaluate((el) => [
        getComputedStyle(el).color,
        getComputedStyle(el).backgroundColor,
      ]);
      expect(rgbToHex(fg ?? "")).toBe(hex(scheme, "--paper"));
      expect(rgbToHex(bg ?? "")).toBe(hex(scheme, "--ink"));
    });
  }

  test("keyboard reaches the next-step link and every related tool", async ({ page }) => {
    await page.goto(FULL);
    const targets = page.locator('[data-section="next-step"] a, [data-section="related"] a');
    const count = await targets.count();
    expect(count).toBeGreaterThan(1);
    const reached = new Set<string>();
    for (let i = 0; i < 200 && reached.size < count; i++) {
      await page.keyboard.press("Tab");
      const href = await page.evaluate(() => {
        const el = document.activeElement;
        return el?.closest('[data-section="next-step"], [data-section="related"]')
          ? (el.getAttribute("href") ?? "")
          : null;
      });
      if (href !== null) reached.add(href);
    }
    expect(reached.size).toBe(count);
  });
});

test.describe("header disclosures", () => {
  test("the Theme popover: Escape closes it and returns focus to its summary", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-12/");
    await chromeReady(page);
    const theme = page.locator("header details.theme-menu");
    const summary = theme.locator("summary");
    await summary.click();
    await expect(theme).toHaveAttribute("open", "");
    await theme.getByRole("radio", { name: "Dark", exact: true }).focus();
    await page.keyboard.press("Escape");
    await expect(theme).not.toHaveAttribute("open", "");
    await expect(summary).toBeFocused();
  });

  test("the Theme popover closes on an outside click", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-12/");
    await chromeReady(page);
    const theme = page.locator("header details.theme-menu");
    await theme.locator("summary").click();
    await expect(theme).toHaveAttribute("open", "");
    await page.locator("main h1").click();
    await expect(theme).not.toHaveAttribute("open", "");
  });

  test("one header menu open at a time: a category and Theme", async ({ page }) => {
    await page.goto("/dev/fixtures/home/en-12/");
    await chromeReady(page);
    const tools = page.locator("header details.category").first();
    const theme = page.locator("header details.theme-menu");
    await tools.locator("summary").click();
    await expect(tools).toHaveAttribute("open", "");
    await theme.locator("summary").click();
    await expect(theme).toHaveAttribute("open", "");
    await expect(tools).not.toHaveAttribute("open", "");
    await tools.locator("summary").click();
    await expect(theme).not.toHaveAttribute("open", "");
  });

  test.describe("mobile menu", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("Escape inside a category closes it first, then the menu", async ({ page }) => {
      await page.goto("/dev/fixtures/home/en-12/");
      await chromeReady(page);
      const button = page.getByRole("button", { name: "Menu" });
      const menu = page.locator("#site-nav");
      await button.click();
      const nested = menu.locator("details.category").first();
      await nested.locator("summary").click();
      // Opening a category keeps the menu open.
      await expect(menu).toBeVisible();
      await expect(nested).toHaveAttribute("open", "");
      await nested.getByRole("link").first().focus();
      await page.keyboard.press("Escape");
      await expect(nested).not.toHaveAttribute("open", "");
      await expect(nested.locator("summary")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(button).toBeFocused();
    });

    test("an outside click closes the menu; the theme choice inside it works", async ({ page }) => {
      await page.goto("/dev/fixtures/home/en-12/");
      await chromeReady(page);
      const menu = page.locator("#site-nav");
      await page.getByRole("button", { name: "Menu" }).click();
      await menu.getByRole("radio", { name: "Dark", exact: true }).check();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expect(menu).toBeVisible();
      // The sheet covers the page below the bar; the bar's banner is outside the menu.
      await page.locator(".fixture-banner").click();
      await expect(menu).toBeHidden();
    });
  });
});

test.describe("language switcher targets", () => {
  const CASES: [string, string | null][] = [
    ["tool-both", "/ar/sample-tool/"],
    ["tool-en-only", "/ar/"],
    ["hub-both", "/ar/image/"],
    ["text-both", "/ar/about/"],
    ["text-draft", "/ar/"],
    ["directory-both", "/ar/tools/"],
    ["article-both", "/ar/blog/photo-metadata/"],
    ["article-missing", "/ar/"],
    ["article-from-ar", "/blog/photo-metadata/"],
    ["no-home", null],
  ];

  for (const [id, href] of CASES) {
    test(`${id} → ${href ?? "no link"}`, async ({ page }) => {
      await page.goto("/dev/fixtures/language/");
      const item = page.locator(`[data-case="${id}"]`);
      const links = item.locator("a[hreflang]");
      if (href === null) {
        await expect(links).toHaveCount(0);
        return;
      }
      await expect(links).toHaveCount(1);
      await expect(links).toHaveAttribute("href", href);
      const target = id === "article-from-ar" ? "en" : "ar";
      await expect(links).toHaveAttribute("hreflang", target);
      await expect(links).toHaveAttribute("lang", target);
      await expect(item.locator("[aria-current]")).toHaveCount(1);
    });
  }
});
