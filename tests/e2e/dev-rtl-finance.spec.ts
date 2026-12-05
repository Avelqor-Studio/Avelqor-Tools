/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectNoAxeViolations } from "./helpers/axe";

// Runs in the `dev-pages` project against `astro dev`: the right-to-left audit of the Arabic pilot's
// islands on /dev/fixtures/finance/<tool>/, the Arabic page shell with labelled sample
// strings (src/pages/dev/_fixture-finance-ar.astro). Sample strings exist only on the dev server.

const TOOLS = ["compound-interest", "loan-calculator", "profit-margin-calculator"] as const;
const WIDTHS = [360, 768, 1280] as const;
/** Every generated sample string starts with this ("sample text", island-samples.ts). */
const SAMPLE = "نص تجريبي";
/**
 * The reviewed Arabic strings of every `src/i18n/ui*.ar.json` (the loan calculator's `ln`
 * keys; the profit margin, markup and break-even keys in ui.margin.ar.json and
 * ui.breakeven.ar.json): where one exists, the island shows it instead of the sample, as a
 * published page would.
 */
const REVIEWED: readonly string[] = readdirSync("src/i18n")
  .filter((name) => /^ui(\..+)?\.ar\.json$/.test(name))
  .flatMap((name) =>
    Object.values(JSON.parse(readFileSync(`src/i18n/${name}`, "utf8")) as Record<string, string>),
  );
const ARABIC = /[؀-ۿ]/;

async function open(page: Page, tool: string, width: number, messages: string[]) {
  page.on("console", (message) => messages.push(`${message.type()}: ${message.text()}`));
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/dev/fixtures/finance/${tool}/`);
  const island = page.locator(`[data-fixture-island="${tool}"] astro-island`).first();
  await expect(island).not.toHaveAttribute("ssr", { timeout: 15_000 });
  // The deferred parts and the after-hydration step have run once Reset is there.
  await expect(
    page.locator(`[data-fixture-island="${tool}"] .actions button`).last(),
  ).toBeVisible();
  return page.locator(`[data-fixture-island="${tool}"]`);
}

for (const tool of TOOLS) {
  for (const width of WIDTHS) {
    test(`${tool} in Arabic at ${width} px: hydrates in Arabic, no overflow, no mirrored axes`, async ({
      page,
    }) => {
      const messages: string[] = [];
      const island = await open(page, tool, width, messages);
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.locator(".fixture-banner")).toBeVisible();

      // Hydrated in Arabic: every label, heading and button is a sample or a reviewed string;
      // nothing in the island fell back to English, and hydration logged nothing.
      const names = await island
        .locator("label, legend, h2, h3, button, dt, caption, th")
        .evaluateAll((nodes) =>
          nodes
            .filter((node) => (node as HTMLElement).offsetParent !== null)
            .map((node) => (node.textContent ?? "").trim())
            // Row headers such as a year are numbers, not strings.
            .filter((text) => /\p{L}/u.test(text)),
        );
      expect(names.length).toBeGreaterThan(3);
      const arabic = (text: string) =>
        text.includes(SAMPLE) || REVIEWED.some((value) => text.includes(value));
      expect(names.filter((text) => !arabic(text))).toEqual([]);
      expect(messages.filter((text) => /hydrat|mismatch|svelte/i.test(text))).toEqual([]);

      // No horizontal overflow of the page.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      // Figures: Western digits, "%" not "٪", each figure its own bidi paragraph or isolated, and
      // its digits laid out left to right (the minus sign before them).
      const figures = await island.locator("[data-result], td").evaluateAll((nodes) =>
        nodes
          .filter((node) => /\d/.test(node.textContent ?? ""))
          .map((node) => {
            const style = getComputedStyle(node);
            const isolated =
              style.display !== "inline" ||
              ["isolate", "isolate-override", "plaintext"].includes(style.unicodeBidi) ||
              node.closest("bdi") !== null;
            const text = node.textContent ?? "";
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            const xs: { char: string; x: number }[] = [];
            for (let current = walker.nextNode(); current; current = walker.nextNode()) {
              const value = current.textContent ?? "";
              for (let i = 0; i < value.length; i++) {
                const char = value[i] ?? "";
                if (!/[\d\-−%]/.test(char)) continue;
                const range = document.createRange();
                range.setStart(current, i);
                range.setEnd(current, i + 1);
                const rect = range.getBoundingClientRect();
                if (rect.width > 0) xs.push({ char, x: rect.left });
              }
            }
            const run = xs.filter(({ char }) => /\d/.test(char));
            const minus = xs.find(({ char }) => char === "-" || char === "−");
            const firstDigit = run[0];
            const lastDigit = run.at(-1);
            // A date in `ar` reads right to left by design: day/month/year with RLM marks, or the
            // day, the month's name and the year (24 نوفمبر 2031, the loan's long dates).
            const date = /\d\u200f?\/\d/.test(text) || /\d\s+\p{Script=Arabic}+\s+\d/u.test(text);
            return {
              text,
              isolated,
              ltrDigits:
                date || !firstDigit || !lastDigit || run.length < 2 || firstDigit.x <= lastDigit.x,
              minusFirst: !minus || !firstDigit || minus.x < firstDigit.x,
            };
          }),
      );
      expect(figures.length).toBeGreaterThan(0);
      for (const figure of figures) {
        expect(figure.text, figure.text).not.toMatch(/[٠-٩۰-۹٪]/);
        expect(figure, figure.text).toMatchObject({
          isolated: true,
          ltrDigits: true,
          minusFirst: true,
        });
      }

      // Only forward arrows and chevrons mirror; the select's down chevron does not.
      const icons = await island.locator("svg").evaluateAll((nodes) =>
        nodes.map((node) => ({
          mirrorClass: node.classList.contains("icon-mirror"),
          scale: getComputedStyle(node).scale,
          transform: getComputedStyle(node).transform,
        })),
      );
      for (const icon of icons) {
        if (icon.mirrorClass) expect(icon.scale).toBe("-1 1");
        else {
          expect(icon.scale).not.toMatch(/^-/);
          expect(icon.transform).not.toMatch(/^matrix\(-/);
        }
      }

      // No letter-spacing, uppercase or italics on Arabic text anywhere on the page.
      const styled = await page.locator("body *").evaluateAll(
        (nodes, arabic) =>
          nodes
            .filter((node) =>
              [...node.childNodes].some(
                (child) =>
                  child.nodeType === Node.TEXT_NODE &&
                  new RegExp(arabic).test(child.textContent ?? ""),
              ),
            )
            .flatMap((node) => {
              const style = getComputedStyle(node);
              const spacing = style.letterSpacing;
              const bad =
                (spacing !== "normal" && Number.parseFloat(spacing) !== 0) ||
                style.textTransform !== "none" ||
                style.fontStyle !== "normal";
              return bad
                ? [
                    `${node.tagName}.${node.className}: ${spacing} ${style.textTransform} ${style.fontStyle}`,
                  ]
                : [];
            }),
        ARABIC.source,
      );
      expect(styled).toEqual([]);
    });
  }

  test(`${tool} in Arabic has no axe violations`, async ({ page }) => {
    await open(page, tool, 1280, []);
    await expectNoAxeViolations(page, { legacy: true });
  });
}

test("the compound interest chart runs its time axis left to right in Arabic", async ({ page }) => {
  const island = await open(page, "compound-interest", 1280, []);
  const ticks = island.locator("svg.x-axis text");
  await expect(ticks.first()).toBeVisible();
  const xs = await ticks.evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().left),
  );
  expect(xs.length).toBeGreaterThan(1);
  expect(xs).toEqual(xs.toSorted((a, b) => a - b));
  const bars = await island
    .locator("svg g[data-values]")
    .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left));
  expect(bars).toEqual(bars.toSorted((a, b) => a - b));
});

test("a negative margin keeps its minus sign before the digits in Arabic", async ({ page }) => {
  const island = await open(page, "profit-margin-calculator", 1280, []);
  // A cost above the price: the profit and the margin are negative.
  const fields = island.locator('input[inputmode="decimal"]');
  await fields.nth(0).fill("150");
  await fields.nth(1).fill("100");
  const negative = island.locator("[data-result]").filter({ hasText: /[-−]/ }).first();
  await expect(negative).toBeVisible();
  const order = await negative.evaluate((node) => {
    const text = node.textContent ?? "";
    const range = document.createRange();
    const textNode = [...node.childNodes].find((child) => child.nodeType === Node.TEXT_NODE);
    if (!textNode) return null;
    const at = (index: number) => {
      range.setStart(textNode, index);
      range.setEnd(textNode, index + 1);
      return range.getBoundingClientRect().left;
    };
    const minus = text.search(/[-−]/);
    const digit = text.search(/\d/);
    return { minus: at(minus), digit: at(digit) };
  });
  expect(order).not.toBeNull();
  expect(order?.minus).toBeLessThan(order?.digit ?? 0);
});

// An Arabic page formats as `ar` whatever the browser region, after mount too.
for (const region of ["ar-MA", "ar-SA"] as const) {
  test.describe(`with an ${region} browser`, () => {
    test.use({ locale: region });

    test(`formats figures as ar: "," grouping, "." decimals, "%" (${region})`, async ({ page }) => {
      const ci = await open(page, "compound-interest", 1280, []);
      await expect(ci.locator('[data-result="finalBalance"]')).toHaveText(/\d,\d{3}\.\d{2}/);
      const margin = await open(page, "profit-margin-calculator", 1280, []);
      const percent = margin.locator("[data-result]").filter({ hasText: /%|٪/ }).first();
      await expect(percent).toHaveText(/%/);
      await expect(percent).not.toHaveText(/٪/);
    });
  });
}
