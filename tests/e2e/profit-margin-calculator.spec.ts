import type { Page } from "@playwright/test";
import {
  arabicStrings,
  arPercent,
  expectArabicPage,
  expectServerCurrencySar,
  FSI,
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
  money,
  openTool,
  result,
  waitForIsland,
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The profit margin calculator's built page: the margin from a cost and a selling price,
// a price or a cost from a margin (rounded half up to the minor unit, the margin shown from the
// rounded amount), a loss, validation, the keyboard, 0- and 3-decimal currencies, the share link,
// the network check, axe and the narrow layout. Expected values are written out here from the
// formulas, independent of src/lib.
const PAGE = "/profit-margin-calculator/";
const USD = "#v=1&c=USD";

const amount = (page: Page, name: string) =>
  page.getByRole("spinbutton", { name: new RegExp(`^${name}`) });
const cost = (page: Page) => amount(page, "Cost");
const price = (page: Page) => amount(page, "Selling price");
const margin = (page: Page) => amount(page, "Margin \\(%\\)");
const currency = (page: Page) => page.getByLabel("Currency", { exact: true });
const mode = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });

/** `cents × num / den` rounded half up, in whole cents (all values positive). */
const halfUp = (cents: number, num: number, den: number) =>
  Math.floor((2 * cents * num + den) / (2 * den));

const pct = new Intl.NumberFormat("en-US", {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
});

test("shows the profit margin page: sections, computed figures, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Profit Margin Calculator: Margin, Profit and Price");
  await expect(
    page.getByRole("heading", { level: 1, name: "Profit Margin Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How it works",
    "The formulas",
    "Which mode to choose",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The worked example, computed at build time: 45 → 75 is a 40 % margin.
  await expect(page.locator("main")).toContainText("the margin is 40%");

  // Defaults: a cost of 60 and a price of 100.
  await expect(mode(page, "Margin")).toBeChecked();
  await expect(result(page, "margin")).toHaveText("40%");
  await expect(result(page, "profit")).toHaveText("$40.00");
  await expect(result(page, "markup")).toHaveText(pct.format((40 / 60) * 100));
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("works out the margin, a price and a cost, and shows a loss", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await cost(page).fill("45");
  await price(page).fill("75");
  await expect(result(page, "margin")).toHaveText("40%");
  await expect(result(page, "profit")).toHaveText("$30.00");

  // Price from a margin: 10 / (1 − 0.33) = 14.9253… → 14.93; the margin from 14.93 is 33.02 %.
  await mode(page, "Selling price").check();
  await expect(price(page)).toHaveCount(0);
  await cost(page).fill("10");
  await margin(page).fill("33");
  const cents = halfUp(1000, 100, 67);
  expect(cents).toBe(1493);
  await expect(result(page, "price")).toHaveText(money.format(cents / 100));
  await expect(result(page, "margin")).toHaveText(pct.format(((cents - 1000) / cents) * 100));
  await expect(page.getByText("can differ slightly from the 33% you entered")).toBeVisible();

  // Cost from a margin: 0.05 × (1 − 0.5) = 0.025 → 0.03 (half up, not to even).
  await mode(page, "Cost").check();
  await price(page).fill("0.05");
  await margin(page).fill("50");
  await expect(result(page, "cost")).toHaveText("$0.03");

  // A margin below 100 % never reads as 100 %: 99.999 % and 99.9999 % both show 99.999 %.
  await mode(page, "Margin").check();
  await cost(page).fill("1");
  await price(page).fill("100000");
  await expect(result(page, "margin")).toHaveText("99.999%");
  await price(page).fill("1000000");
  await expect(result(page, "margin")).toHaveText("99.999%");
  await expect(result(page, "margin")).not.toHaveText("100%");

  // A price below the cost: a loss, with negative percentages.
  await mode(page, "Margin").check();
  await cost(page).fill("120");
  await price(page).fill("100");
  await expect(result(page, "message")).toHaveText(
    "The selling price is below the cost, so this sale makes a loss.",
  );
  await expect(page.locator(".item", { has: result(page, "profit") }).locator("dt")).toHaveText(
    "Loss",
  );
  await expect(result(page, "profit")).toHaveText("$20.00");
  await expect(result(page, "margin")).toHaveText("-20%");
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await mode(page, "Selling price").check();
  await margin(page).fill("100");
  await expect(
    page.getByText(
      "Enter a margin from -10,000 to 99.999. A margin of 100% would mean a cost of 0.",
    ),
  ).toBeVisible();
  await expect(margin(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "price")).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();
  await margin(page).fill("99.999");
  await expect(result(page, "price")).toBeVisible();

  await mode(page, "Margin").check();
  await price(page).fill("0");
  await expect(
    page.getByText("Enter a selling price above 0. There is no margin at a price of 0."),
  ).toBeVisible();
  await price(page).fill("-5");
  await expect(page.getByText("Enter a number from 0 to 1,000,000,000.")).toBeVisible();
  await price(page).fill("10.555");
  await expect(page.getByText("Use at most 2 decimal places.")).toBeVisible();
  await price(page).fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
});

test("works with the keyboard and announces the result", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await mode(page, "Margin").focus();
  await page.keyboard.press("ArrowRight");
  await expect(mode(page, "Selling price")).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(cost(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("45");
  await page.keyboard.press("Tab");
  await expect(margin(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("40");
  await expect(result(page, "price")).toHaveText("$75.00");
  await expect(page.locator("[data-announcer]")).toHaveText("Selling price: $75.00.");
});

test("rounds to a currency's minor unit: JPY 0 decimals, KWD 3", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await currency(page).focus();
  await currency(page).selectOption("JPY");
  await mode(page, "Selling price").check();
  await cost(page).fill("1234");
  await margin(page).fill("15");
  // 1234 / 0.85 = 1451.76… → 1452 yen.
  await expect(result(page, "price")).toHaveText("¥1,452");
  await cost(page).fill("1234.5");
  await expect(page.getByText("Enter a whole number from 0 to 1,000,000,000.")).toBeVisible();

  await currency(page).selectOption("KWD");
  await cost(page).fill("12.345");
  await margin(page).fill("10");
  // 12345 fils / 0.9 = 13716.66… → 13717 fils.
  const fils = halfUp(12_345, 10, 9);
  const kwd = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "KWD",
    minimumFractionDigits: 3,
  });
  await expect(result(page, "price")).toHaveText(kwd.format(fils / 1000));
});

test("the share link restores every input, the mode included", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await mode(page, "Cost").check();
  await price(page).fill("12.345");
  await margin(page).fill("-12.5");
  await currency(page).focus();
  await currency(page).selectOption("KWD");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({ w: "cost", p: "12.345", r: "-12.5", c: "KWD" });
  const shown = await result(page, "cost").textContent();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(mode(other, "Cost")).toBeChecked();
  await expect(price(other)).toHaveValue("12.345");
  await expect(margin(other)).toHaveValue("-12.5");
  await expect(currency(other)).toHaveValue("KWD");
  await expect(result(other, "cost")).toHaveText(shown ?? "");
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(mode(page, "Margin")).toBeChecked();
  await expect(cost(page)).toHaveValue("60");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await cost(page).fill("23456");
    await price(page).fill("34567");
    await expect(result(page, "margin")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("opens the Business hub, listed in the sitemap", async ({ page }) => {
  await page.goto("/business/");
  await expect(page.getByRole("heading", { level: 1, name: "Business calculators" })).toBeVisible();
  const main = page.locator("main");
  await expect(
    main.getByRole("link", { name: "Profit Margin Calculator", exact: true }),
  ).toBeVisible();
  await expect(main.getByRole("link", { name: "Markup Calculator", exact: true })).toBeVisible();
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  for (const path of ["/business/", PAGE, "/markup-calculator/"]) expect(sitemap).toContain(path);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});

// --- The Arabic page -----------------------------------------------------------------
// /ar/profit-margin-calculator/ in Arabic, right to left, with the reviewed strings
// (ui.margin.ar.json and the shell's keys in ui.ar.json), SAR in the server HTML and the worked
// example, figures in `ar` with Western digits whatever the browser region.

const AR_PAGE = "/ar/profit-margin-calculator/";
const AR_SAR = "#v=1&c=SAR";
const ar = arabicStrings("ui.margin.ar.json", "ui.ar.json");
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

    test("hydrates in Arabic, matches the SAR worked example, links its siblings, passes axe", async ({
      page,
    }) => {
      const problems = await openTool(page, AR_PAGE, AR_SAR);
      await expectArabicPage(
        page,
        "حساب هامش الربح: الربح وسعر البيع من التكلفة",
        "حاسبة هامش الربح",
      );
      await expect(page.getByRole("radiogroup", { name: ar("pr.mode") })).toBeVisible();
      await expect(
        page.getByRole("radio", { name: ar("pm.mode.percent"), exact: true }),
      ).toBeChecked();
      await expect(page.getByLabel("Cost")).toHaveCount(0);

      // The worked example's inputs give its figures, in SAR, in the island and in the copy.
      await arAmount(page, "pr.cost").fill("45");
      await arAmount(page, "pr.price").fill("75");
      await expect(result(page, "margin")).toHaveText(arPercent.format(40));
      await expect(result(page, "profit")).toHaveText(sar.format(30));
      await expect(result(page, "markup")).toHaveText(arPercent.format((30 / 45) * 100));
      const example = page.locator('[data-section="worked-example"]');
      await expect(example).toContainText(`${FSI}${sar.format(30)}${PDI}`);
      await expect(example).toContainText(`${FSI}${sar.format(75)}${PDI}`);
      await expect(example).not.toContainText("€");

      // The first paragraph's one link to the loan page, and the siblings in Arabic.
      const prose = page.locator('[data-section="how-it-works"]');
      await expect(prose.locator('a[href="/ar/loan-calculator/"]')).toHaveCount(1);
      for (const href of ["/ar/markup-calculator/", "/ar/break-even-calculator/", "/ar/business/"])
        await expect(prose.locator(`a[href="${href}"]`).first()).toBeVisible();
      const related = page
        .locator("section", { has: page.getByRole("heading", { name: "أدوات ذات صلة" }) })
        .getByRole("link");
      // The two Arabic siblings, then the VAT calculator, English only: its Arabic
      // name, hreflang="en" and «(بالإنجليزية)».
      await expect(related).toHaveCount(3);
      for (const link of (await related.all()).slice(0, 2)) {
        await expect(link).toHaveAttribute("href", /^\/ar\//);
        await expect(link).not.toContainText("(بالإنجليزية)");
      }
      const vat = related.nth(2);
      await expect(vat).toHaveAttribute("href", "/vat-calculator/");
      await expect(vat).toHaveAttribute("hreflang", "en");
      await expect(vat).toContainText("حاسبة ضريبة القيمة المضافة (بالإنجليزية)");
      expect(problems).toEqual([]);
    });

    test("shows Arabic errors and the isolated note, and restores the share link", async ({
      page,
    }) => {
      await openTool(page, AR_PAGE, AR_SAR);
      await arAmount(page, "pr.price").fill("0");
      await expect(page.getByText(ar("pr.error.zeroPrice"))).toBeVisible();
      await expect(result(page, "margin")).toHaveCount(0);
      // A price from a margin: the rounded price moves the margin, and the note isolates it.
      await page.getByRole("radio", { name: ar("pr.mode.price"), exact: true }).check();
      await arAmount(page, "pr.cost").fill("10");
      await arAmount(page, "pm.percent").fill("33");
      await expect(result(page, "price")).toHaveText(sar.format(14.93));
      await expect(page.locator("main")).toContainText(`${FSI}${arPercent.format(33)}${PDI}`);
      await expect
        .poll(() => fragment(page))
        .toMatchObject({ w: "price", k: "10", r: "33", c: "SAR" });
      const other = await page.context().newPage();
      await other.setViewportSize({ width, height: 900 });
      await other.goto(page.url());
      await waitForIsland(other);
      await expect(result(other, "price")).toHaveText(sar.format(14.93));
      await other.close();
    });
  });
}

test("opens in USD in its server HTML, the worked example's currency", async ({ request }) => {
  await expectServerHtmlInUsd(request, PAGE, {
    result: "profit",
    value: "$40.00",
    example: "$45.00",
  });
});
