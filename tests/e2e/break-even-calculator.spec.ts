import type { Page } from "@playwright/test";
import {
  arabicStrings,
  expectArabicPage,
  expectServerCurrencySar,
  FSI,
  hintLineCounts,
  labelStart,
  PDI,
  sar,
} from "./helpers/arabic";
import { expect, test } from "./helpers/fixtures";
import {
  expectFitsNarrowScreen,
  expectServerHtmlInUsd,
  expectTrustworthyPage,
  fragment,
  openTool,
  result,
  waitForIsland,
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The break-even calculator's built page: the units and sales to cover the fixed costs
// (units rounded up to a whole unit), a target profit, the no-break-even state, validation, the
// keyboard, 0- and 3-decimal currencies, the share link with every input, the network check, axe
// and the narrow layout. Expected values are written out here from the formulas, independent of
// src/lib: units = ceil((fixed + target) / (price − variable)), sales = units × price.
const PAGE = "/break-even-calculator/";
const USD = "#v=1&c=USD";

const amount = (page: Page, name: string) =>
  page.getByRole("spinbutton", { name: new RegExp(`^${name}`) });
const fixed = (page: Page) => amount(page, "Fixed costs");
const price = (page: Page) => amount(page, "Selling price per unit");
const variable = (page: Page) => amount(page, "Variable cost per unit");
const target = (page: Page) => amount(page, "Target profit");
const currency = (page: Page) => page.getByLabel("Currency", { exact: true });

test("shows the break-even page: sections, computed figures, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Break-Even Calculator: Break-Even Point in Units and Sales");
  await expect(
    page.getByRole("heading", { level: 1, name: "Break-Even Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How it works",
    "The formulas",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The worked example, computed at build time: 5,000 / (25 − 15) = 500 units.
  await expect(page.locator("main")).toContainText("you break even at 500 units");

  // Defaults: the worked example.
  await expect(fixed(page)).toHaveValue("5000");
  await expect(target(page)).not.toHaveAttribute("required");
  await expect(result(page, "units")).toHaveText("500");
  await expect(result(page, "sales")).toHaveText("$12,500.00");
  await expect(result(page, "contribution")).toHaveText("$10.00");
  await expect(result(page, "ratio")).toHaveText("40%");
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("rounds the units up, adds a target profit and explains a price below the cost", async ({
  page,
}) => {
  const problems = await openTool(page, PAGE, USD);
  // 5,000 / (30 − 15) = 333.33… → 334 units; 334 × 30 = 10,020.
  await price(page).fill("30");
  await expect(result(page, "units")).toHaveText("334");
  await expect(result(page, "sales")).toHaveText("$10,020.00");
  await expect(result(page, "ratio")).toHaveText("50%");

  // (5,000 + 2,000) / 15 = 466.67 → 467 units.
  await target(page).fill("2000");
  await expect(page.locator(".item", { has: result(page, "units") }).locator("dt")).toHaveText(
    "Units to sell for the target profit",
  );
  await expect(result(page, "units")).toHaveText("467");
  await target(page).fill("");
  await expect(result(page, "units")).toHaveText("334");

  // No break-even: a price below the variable cost.
  await price(page).fill("10");
  await expect(result(page, "message")).toHaveText(
    "The selling price is below the variable cost, so each unit sold adds to the loss. There is no break-even point at this price.",
  );
  await expect(result(page, "units")).toHaveCount(0);
  await expect(result(page, "sales")).toHaveCount(0);
  // Without a headline figure, screen readers hear the sentence itself.
  await expect(page.locator("[data-announcer]")).toHaveText(
    "The selling price is below the variable cost, so each unit sold adds to the loss. There is no break-even point at this price.",
  );
  await expect(result(page, "contribution")).toHaveText("-$5.00");
  await expect(result(page, "ratio")).toHaveText("-50%");
  await price(page).fill("15");
  await expect(result(page, "message")).toContainText("equals the variable cost");
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await price(page).fill("-5");
  await expect(page.getByText("Enter a number from 0 to 1,000,000,000.")).toBeVisible();
  await expect(price(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "units")).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();
  await price(page).fill("25.555");
  await expect(page.getByText("Use at most 2 decimal places.")).toBeVisible();
  await price(page).fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await price(page).fill("25");
  await expect(result(page, "units")).toHaveText("500");

  // Sales too large to hold exactly: a one-cent contribution on a price of 1,000,000,000.
  await fixed(page).fill("1000000000");
  await price(page).fill("1000000000");
  await variable(page).fill("999999999.99");
  await expect(
    page.getByText("The sales needed are too large to show exactly.", { exact: false }),
  ).toBeVisible();
  await expect(result(page, "units")).toHaveCount(0);
});

test("works with the keyboard and announces the result", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await fixed(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("6000");
  await page.keyboard.press("Tab");
  await expect(price(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(variable(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("13");
  await page.keyboard.press("Tab");
  await expect(target(page)).toBeFocused();
  // 6,000 / (25 − 13) = 500 units.
  await expect(result(page, "units")).toHaveText("500");
  await expect(page.locator("[data-announcer]")).toHaveText("Units to sell: 500.");
});

test("rounds to a currency's minor unit: JPY 0 decimals, KWD 3", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await currency(page).focus();
  await currency(page).selectOption("JPY");
  await fixed(page).fill("100000");
  await price(page).fill("1500");
  await variable(page).fill("900");
  // 100,000 / 600 = 166.67 → 167 units; 167 × 1,500 = 250,500 yen.
  await expect(result(page, "units")).toHaveText("167");
  await expect(result(page, "sales")).toHaveText("¥250,500");
  await price(page).fill("1500.5");
  await expect(page.getByText("Enter a whole number from 0 to 1,000,000,000.")).toBeVisible();

  await currency(page).selectOption("KWD");
  await fixed(page).fill("1000.5");
  await price(page).fill("2.125");
  await variable(page).fill("1.5");
  // 1,000.5 / 0.625 = 1,600.8 → 1,601 units; 1,601 × 2.125 = 3,402.125.
  const kwd = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "KWD",
    minimumFractionDigits: 3,
  });
  await expect(result(page, "units")).toHaveText("1,601");
  await expect(result(page, "sales")).toHaveText(kwd.format(3402.125));
});

test("the share link carries and restores every input", async ({ page }) => {
  await openTool(page, PAGE, USD);
  // One change: the link still carries every amount, so a later default can't change it.
  await price(page).fill("30");
  await expect.poll(() => fragment(page)).toMatchObject({ f: "5000", p: "30", u: "15", c: "USD" });

  await fixed(page).fill("1000.5");
  await price(page).fill("2.125");
  await variable(page).fill("1.5");
  await target(page).fill("12.345");
  await currency(page).focus();
  await currency(page).selectOption("KWD");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({ f: "1000.5", p: "2.125", u: "1.5", t: "12.345", c: "KWD" });
  const shown = await result(page, "units").textContent();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(fixed(other)).toHaveValue("1000.5");
  await expect(price(other)).toHaveValue("2.125");
  await expect(variable(other)).toHaveValue("1.5");
  await expect(target(other)).toHaveValue("12.345");
  await expect(currency(other)).toHaveValue("KWD");
  await expect(result(other, "units")).toHaveText(shown ?? "");
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(fixed(page)).toHaveValue("5000");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await fixed(page).fill("23456");
    await price(page).fill("34567");
    await expect(result(page, "units")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("is listed on the Business hub", async ({ page }) => {
  await page.goto("/business/");
  await expect(
    page.locator("main").getByRole("link", { name: "Break-Even Calculator", exact: true }),
  ).toBeVisible();
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});

// --- The Arabic page -----------------------------------------------------------------
// /ar/break-even-calculator/ in Arabic, right to left: the reviewed strings, SAR in the server HTML
// and the worked example, the hints within their two lines (hintLines) and the long target-profit
// labels inside their row, and the ROI card pointing at its Arabic page.

const AR_PAGE = "/ar/break-even-calculator/";
const AR_SAR = "#v=1&c=SAR";
const ar = arabicStrings("ui.breakeven.ar.json", "ui.ar.json");
const arAmount = (page: Page, key: string) =>
  page.getByRole("spinbutton", { name: labelStart(ar(key)) });

test("opens the Arabic island in SAR in its server HTML", async ({ request }) => {
  await expectServerCurrencySar(request, AR_PAGE);
});

for (const width of [360, 768, 1280] as const) {
  test.describe(`in Arabic at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test("hydrates in Arabic, matches the SAR worked example, keeps hints to two lines, passes axe", async ({
      page,
    }) => {
      const problems = await openTool(page, AR_PAGE, AR_SAR);
      await expectArabicPage(
        page,
        "حساب نقطة التعادل: عدد الوحدات وقيمة المبيعات",
        "حاسبة نقطة التعادل",
      );
      const lines = await hintLineCounts(page);
      // The four amounts and the currency selector.
      expect(lines).toHaveLength(5);
      for (const count of lines) expect(count).toBeLessThanOrEqual(2);

      // The worked example's inputs: 500 units, 12,500 in sales, in SAR.
      await arAmount(page, "be.fixed").fill("5000");
      await arAmount(page, "be.price").fill("25");
      await arAmount(page, "be.variable").fill("15");
      await expect(result(page, "units")).toHaveText("500");
      await expect(result(page, "sales")).toHaveText(sar.format(12_500));
      await expect(result(page, "contribution")).toHaveText(sar.format(10));
      const example = page.locator('[data-section="worked-example"]');
      await expect(example).toContainText(`${FSI}${sar.format(12_500)}${PDI}`);
      await expect(example).not.toContainText("€");

      // With a target profit, the long labels stay inside their row, with no sideways scroll.
      await arAmount(page, "be.target").fill("2000");
      await expect(result(page, "units")).toHaveText("700");
      const labels = page.locator(".item dt");
      for (const label of await labels.all())
        expect(
          await label.evaluate((node) => node.scrollWidth - node.clientWidth),
        ).toBeLessThanOrEqual(0);
      await expect(labels.filter({ hasText: ar("be.result.unitsTarget") })).toHaveCount(1);
      await expect(labels.filter({ hasText: ar("be.result.salesTarget") })).toHaveCount(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);

      // Related: the three Arabic pages, ROI's included, none marked as English.
      const related = page
        .locator("section", { has: page.getByRole("heading", { name: "أدوات ذات صلة" }) })
        .getByRole("link");
      await expect(related).toHaveCount(3);
      await expect(related.nth(0)).toHaveAttribute("href", "/ar/profit-margin-calculator/");
      await expect(related.nth(1)).toHaveAttribute("href", "/ar/markup-calculator/");
      await expect(related.nth(2)).toHaveAttribute("href", "/ar/roi-calculator/");
      await expect(related.nth(2)).toContainText("حاسبة العائد على الاستثمار");
      for (const link of await related.all()) {
        await expect(link).not.toHaveAttribute("hreflang", "en");
        await expect(link.locator('[lang="en"]')).toHaveCount(0);
        await expect(link).not.toContainText("(بالإنجليزية)");
      }
      await expect(page.locator('a[href="/roi-calculator/"]')).toHaveCount(0);
      expect(problems).toEqual([]);
    });

    test("explains a price below the variable cost in Arabic", async ({ page }) => {
      await openTool(page, AR_PAGE, AR_SAR);
      await arAmount(page, "be.price").fill("10");
      await arAmount(page, "be.variable").fill("15");
      await expect(result(page, "message")).toHaveText(ar("be.message.below"));
      await expect(result(page, "units")).toHaveCount(0);
    });
  });
}

test("opens in USD in its server HTML, the worked example's currency", async ({ request }) => {
  await expectServerHtmlInUsd(request, PAGE, {
    result: "sales",
    value: "$12,500.00",
    example: "$5,000.00",
  });
});
