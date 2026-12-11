import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";
import {
  download,
  expectFitsNarrowScreen,
  expectServerHtmlInUsd,
  expectTrustworthyPage,
  fragment,
  money,
  openTool,
  result,
  saveCsv,
  waitForIsland,
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));

// The dividend calculator's built page: a holding whose dividend and share price grow, paid
// monthly to yearly and reinvested or taken as cash, with an optional tax; the yield worked out
// from a share price and a dividend; the year table, the CSV, the share link, validation, the
// network check, axe and the narrow layout. Expected values come from the month-by-month rule
// written out here, independent of src/lib.
const PAGE = "/dividend-calculator/";
const USD = "#v=1&c=USD";

const years = (page: Page) => field(page, "Years");
const priceGrowth = (page: Page) => field(page, "Yearly share price growth (%, optional)");
const currency = (page: Page) => field(page, "Currency");

interface Plan {
  start: number;
  monthly: number;
  yieldPercent: number;
  dividendGrowth: number;
  priceGrowth: number;
  years: number;
  perYear: number;
  reinvest: boolean;
  tax?: number;
}

const DEFAULTS: Plan = {
  start: 10_000,
  monthly: 100,
  yieldPercent: 4,
  dividendGrowth: 5,
  priceGrowth: 4,
  years: 10,
  perYear: 4,
  reinvest: true,
};

/** Shares counted at a starting price of 1; payments at the end of their month, before buying. */
function simulate(plan: Plan) {
  let shares = plan.start;
  let cash = 0;
  let price = 1;
  let lastYear = 0;
  for (let month = 1; month <= plan.years * 12; month += 1) {
    price = (1 + plan.priceGrowth / 100) ** (month / 12);
    const year = Math.ceil(month / 12);
    const perShare = (plan.yieldPercent / 100) * (1 + plan.dividendGrowth / 100) ** (year - 1);
    if (month % (12 / plan.perYear) === 0) {
      const paid = ((shares * perShare) / plan.perYear) * (1 - (plan.tax ?? 0) / 100);
      if (year === plan.years) lastYear += paid;
      if (plan.reinvest) shares += paid / price;
      else cash += paid;
    }
    shares += plan.monthly / price;
  }
  return { value: shares * price + cash, cash, lastYear };
}

/** The difference of two values as the page shows them, to the cent. */
const shownDifference = (a: number, b: number) => (Math.round(a * 100) - Math.round(b * 100)) / 100;

test("shows the dividend page: sections, computed example, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Dividend Calculator: DRIP, Yield and Income Over Time");
  await expect(page.getByRole("heading", { level: 1, name: "Dividend Calculator" })).toBeVisible();
  for (const name of [
    "How it works",
    "Reinvesting dividends (DRIP) or taking the cash",
    "Dividend yield",
    "The formulas",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  const reinvested = simulate(DEFAULTS);
  const cash = simulate({ ...DEFAULTS, reinvest: false });
  await expect(result(page, "finalValue")).toHaveText(money.format(reinvested.value));
  await expect(result(page, "finalYearDividends")).toHaveText(money.format(reinvested.lastYear));
  await expect(result(page, "totalInvested")).toHaveText("$22,000.00");
  await expect(result(page, "reinvestDifference")).toHaveText(
    money.format(shownDifference(reinvested.value, cash.value)),
  );
  await expect(result(page, "dividendYield")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // The worked example in the copy: the reinvested and the cash run, and the yield of 2 on 50.
  const main = page.locator("main");
  await expect(main).toContainText(money.format(cash.value));
  await expect(main).toContainText("A share priced at $50.00 that pays $2.00 a year yields 4%.");
  await expect(main).toContainText("DRIP calculator");
  await expect(page.locator('[data-section="faq"]')).toContainText("$300,000.00");

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("works out the yield from a share price and a dividend", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await page.getByRole("radio", { name: "A share price and dividend" }).check();
  await expect(field(page, "Dividend yield (%)")).toHaveCount(0);
  await field(page, "Share price").fill("40");
  await field(page, "Annual dividend per share").fill("1.5");
  await expect(result(page, "dividendYield")).toHaveText("3.75%");
  await expect(result(page, "finalValue")).toHaveText(
    money.format(simulate({ ...DEFAULTS, yieldPercent: 3.75 }).value),
  );
  await field(page, "Share price").fill("0");
  await expect(page.getByText("Enter a share price above 0.")).toBeVisible();
  await expect(result(page, "finalValue")).toHaveCount(0);
  await field(page, "Share price").fill("1");
  await expect(page.getByText("Enter a dividend no larger than the share price.")).toBeVisible();
  expect(problems).toEqual([]);
});

test("works by keyboard: fill, switch the dividend source, read the result and download", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await field(page, "Starting amount").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("20000");
  await page.keyboard.press("Tab");
  await expect(field(page, "Monthly contribution")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("0");
  // Tab enters the radio group on its checked option; an arrow key moves and checks.
  await page.keyboard.press("Tab");
  await expect(page.getByRole("radio", { name: "A yield (%)" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const byPrice = page.getByRole("radio", { name: "A share price and dividend" });
  await expect(byPrice).toBeFocused();
  await expect(byPrice).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(field(page, "Share price")).toBeFocused();
  await page.keyboard.type("50");
  await page.keyboard.press("Tab");
  await expect(field(page, "Annual dividend per share")).toBeFocused();
  await page.keyboard.type("2");
  await page.keyboard.press("Tab");
  // 2 on 50 is 4 %, the default yield, on the new amounts.
  await expect(result(page, "dividendYield")).toHaveText("4%");
  await expect(result(page, "finalValue")).toHaveText(
    money.format(simulate({ ...DEFAULTS, start: 20_000, monthly: 0 }).value),
  );
  await expect(page.locator("[data-announcer]")).toContainText("$", { timeout: 5000 });

  await download(page).focus();
  const file = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await file).suggestedFilename()).toBe("dividend-plan.csv");
});

test("reports a result too large to show when a reinvested price collapses", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await priceGrowth(page).fill("-99");
  await expect(
    page.getByText("The result is too large to show. Use fewer years or smaller rates."),
  ).toBeVisible();
  await expect(result(page, "finalValue")).toHaveCount(0);
  // One year stays small enough that both sums agree to the cent.
  await years(page).fill("1");
  await expect(result(page, "finalValue")).toHaveText(
    money.format(simulate({ ...DEFAULTS, priceGrowth: -99, years: 1 }).value),
  );
});

test("takes the dividends as cash, with a tax, and a falling share price", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await page.getByRole("radio", { name: "No, take them as cash" }).check();
  await field(page, "Tax on dividends (%, optional)").fill("15");
  await priceGrowth(page).fill("-3");
  const plan = { ...DEFAULTS, reinvest: false, tax: 15, priceGrowth: -3 };
  const kept = simulate(plan);
  await expect(result(page, "finalValue")).toHaveText(money.format(kept.value));
  await expect(
    page.getByText(`the shares plus ${money.format(kept.cash)} of dividends taken as cash`),
  ).toBeVisible();
  await expect(result(page, "reinvestDifference")).toHaveText(
    money.format(shownDifference(simulate({ ...plan, reinvest: true }).value, kept.value)),
  );
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await years(page).fill("0");
  await expect(page.getByText("Enter a whole number from 1 to 100.")).toBeVisible();
  await expect(years(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "finalValue")).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  await years(page).fill("10");
  await priceGrowth(page).fill("-100");
  await expect(page.getByText("Enter a number from -99 to 100.")).toBeVisible();
  await priceGrowth(page).fill("2");
  await expect(result(page, "finalValue")).toBeVisible();
});

test("the year table and the CSV list every year", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await years(page).fill("3");
  const end = simulate({ ...DEFAULTS, years: 3 });
  await expect(result(page, "finalValue")).toHaveText(money.format(end.value));
  const lines = await saveCsv(page, "dividend-plan.csv");
  expect(lines[0]).toBe("Year,Paid in (USD),Dividends (USD),Value (USD)");
  expect(lines).toHaveLength(5);
  expect(lines[1]?.startsWith("1,11200.00,")).toBe(true);
  expect(lines[3]).toBe(`3,1200.00,${end.lastYear.toFixed(2)},${end.value.toFixed(2)}`);
  await expect(page.locator("[data-announcer]")).toContainText("dividend-plan.csv");
  expect(problems).toEqual([]);
});

test("formats any ISO 4217 currency with its minor unit and nothing throws", async ({ page }) => {
  const problems = await openTool(page, PAGE, "#v=1&c=JPY&d=1&m=0.4");
  await expect(result(page, "totalInvested")).toHaveText(/^¥\d[\d,]*$/);
  await currency(page).focus();
  await currency(page).selectOption("KWD");
  await expect(result(page, "finalValue")).toHaveText(/\.\d{3}$/);
  expect(problems).toEqual([]);
});

test("the share link restores every input, and Reset clears it", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await field(page, "Starting amount").fill("2500.5");
  await field(page, "Monthly contribution").fill("50");
  await page.getByRole("radio", { name: "A share price and dividend" }).check();
  await field(page, "Share price").fill("80");
  await field(page, "Annual dividend per share").fill("3.2");
  await field(page, "Dividends are paid").selectOption("monthly");
  await field(page, "Yearly dividend growth (%, optional)").fill("-2");
  await priceGrowth(page).fill("6");
  await years(page).fill("25");
  await page.getByRole("radio", { name: "No, take them as cash" }).check();
  await field(page, "Tax on dividends (%, optional)").fill("30");
  await currency(page).focus();
  await currency(page).selectOption("CHF");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      d: "2500.5",
      m: "50",
      s: "price",
      q: "80",
      k: "3.2",
      f: "monthly",
      g: "-2",
      a: "6",
      y: "25",
      r: "no",
      x: "30",
      c: "CHF",
    });
  const shown = await result(page, "finalValue").innerText();

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(field(restored, "Share price")).toHaveValue("80");
  await expect(currency(restored)).toHaveValue("CHF");
  await expect(result(restored, "finalValue")).toHaveText(shown);
  await restored.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(years(page)).toHaveValue("10");
  await expect(field(page, "Dividend yield (%)")).toHaveValue("4");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await field(page, "Starting amount").fill("43210");
    await priceGrowth(page).fill("1.5");
    await expect(result(page, "finalValue")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
    const pending = page.waitForEvent("download");
    await download(page).click();
    await pending;
  });
});

test("is listed on the Finance hub and linked from the investment calculator", async ({ page }) => {
  await page.goto("/finance/");
  await expect(page.getByRole("link", { name: /Dividend Calculator/ }).first()).toBeVisible();
  await page.goto("/investment-calculator/");
  await expect(
    page.locator("main").getByRole("link", { name: "dividend calculator", exact: true }),
  ).toHaveAttribute("href", PAGE);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});

test("opens in USD in its server HTML, the worked example's currency", async ({ request }) => {
  await expectServerHtmlInUsd(request, PAGE, {
    result: "totalInvested",
    value: "$22,000.00",
    example: "$10,000.00",
  });
});
