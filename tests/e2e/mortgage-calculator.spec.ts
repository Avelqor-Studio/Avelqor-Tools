import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";
import {
  amortize,
  csvCents,
  download,
  expectFitsNarrowScreen,
  expectServerHtmlInUsd,
  expectTrustworthyPage,
  field,
  fragment,
  money,
  openTool,
  result,
  saveCsv,
  scheduleRows,
  waitForIsland,
  yearShown,
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The mortgage calculator's built page, served by the Pages runtime with _headers applied:
// the loan amount from price and down payment (amount or percentage), monthly costs kept apart
// from principal and interest, the extra payment, validation, the schedule, the CSV, the share
// link, the network check, axe and the narrow layout. Figures come from the independent
// amortization in helpers/loan.ts. No right-to-left run: no Arabic page yet.
const PAGE = "/mortgage-calculator/";
const USD = "#v=1&c=USD&d=2027-01-01";

const price = (page: Page) => page.getByLabel("Home price");
const rate = (page: Page) => page.getByLabel("Annual interest rate (%)");
const years = (page: Page) => page.getByLabel("Term (years)");
const down = (page: Page) => field(page, "Down payment (optional)");
const mode = (page: Page) => field(page, "Down payment entered as");
const extra = (page: Page) => field(page, "Extra payment each month (optional)");
const tax = (page: Page) => field(page, "Property tax per month (optional)");
const insurance = (page: Page) => field(page, "Home insurance per month (optional)");
const other = (page: Page) => field(page, "Other monthly costs (optional)");
const firstDate = (page: Page) => field(page, "First payment date (optional)");
const currency = (page: Page) => field(page, "Currency");

test("shows the mortgage page: sections, computed example, sources, notice, no violations", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Mortgage Calculator: Monthly Payment, Deposit and Schedule");
  await expect(page.getByRole("heading", { level: 1, name: "Mortgage Calculator" })).toBeVisible();
  for (const name of [
    "How it works",
    "The formula",
    "What each figure includes",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  // Defaults: 300,000 with 20 % down borrows 240,000 at 6 % over 25 years; no Calculate button.
  const plan = amortize(240_000, 6, 300);
  await expect(result(page, "totalMonthlyPayment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "loanAmount")).toHaveText("$240,000.00");
  await expect(result(page, "totalInterest")).toHaveText(money.format(plan.interest));
  await expect(result(page, "periods")).toHaveText("300");
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // The worked example (US dollars) is computed at build time: 350,000 with 20 % down at 4.5 %.
  const example = page.locator('[data-section="worked-example"]');
  const withExtra = amortize(280_000, 4.5, 300, 100);
  const base = amortize(280_000, 4.5, 300);
  await expect(example).toContainText("USD");
  await expect(example).toContainText(money.format(base.payment));
  await expect(example).toContainText(money.format(base.payment + 190));
  await expect(example).toContainText(money.format(withExtra.interest));
  await expect(example).toContainText(money.format(base.interest - withExtra.interest));
  await expect(example).toContainText(String(base.periods - withExtra.periods));

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("turns price and down payment into the loan, as a percentage or an amount", async ({
  page,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await price(page).fill("450000");
  await down(page).fill("15");
  await rate(page).fill("5.25");
  await years(page).fill("30");
  const plan = amortize(382_500, 5.25, 360);
  await expect(result(page, "loanAmount")).toHaveText("$382,500.00");
  await expect(result(page, "downPayment")).toHaveText("$67,500.00");
  await expect(page.getByText("85% of the home price (loan-to-value).")).toBeVisible();
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "totalInterest")).toHaveText(money.format(plan.interest));

  // The same down payment as an amount gives the same loan.
  await mode(page).selectOption("amount");
  await down(page).fill("67500");
  await expect(result(page, "loanAmount")).toHaveText("$382,500.00");
  await expect(page.getByText("15% of the home price.")).toBeVisible();
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));

  // A 40-year term and no down payment are allowed.
  await down(page).fill("");
  await years(page).fill("40");
  await expect(result(page, "periods")).toHaveText("480");
  await expect(result(page, "loanAmount")).toHaveText("$450,000.00");
  expect(problems).toEqual([]);
});

test("adds the monthly costs to the total, never to principal and interest", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  const plan = amortize(240_000, 6, 300);
  await tax(page).fill("250");
  await insurance(page).fill("80.5");
  await other(page).fill("120.25");
  await expect(result(page, "monthlyCosts")).toHaveText("$450.75");
  await expect(result(page, "totalMonthlyPayment")).toHaveText(
    money.format((Math.round(plan.payment * 100) + 45_075) / 100),
  );
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "totalInterest")).toHaveText(money.format(plan.interest));
  expect(problems).toEqual([]);
});

test("an extra payment shows the interest and payments saved", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(result(page, "interestSaved")).toHaveCount(0);
  await extra(page).fill("200");
  const base = amortize(240_000, 6, 300);
  const plan = amortize(240_000, 6, 300, 200);
  await expect(result(page, "periods")).toHaveText(String(plan.periods));
  await expect(result(page, "interestSaved")).toHaveText(
    money.format(base.interest - plan.interest),
  );
  await expect(result(page, "periodsSaved")).toHaveText(String(base.periods - plan.periods));
  await extra(page).fill("");
  await expect(result(page, "interestSaved")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await down(page).fill("100");
  await expect(
    page.getByText(
      "The down payment leaves too little to borrow. Make it smaller than the home price.",
    ),
  ).toBeVisible();
  await expect(down(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "totalMonthlyPayment")).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();

  await down(page).fill("100.5");
  await expect(page.getByText("Enter a number from 0 to 100.")).toBeVisible();
  await down(page).fill("20");
  await years(page).fill("41");
  await expect(page.getByText("Enter a whole number of years from 1 to 40.")).toBeVisible();
  await years(page).fill("25");
  await price(page).fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await price(page).fill("300000");
  await expect(result(page, "loanAmount")).toHaveText("$240,000.00");
});

test("the schedule shows one year at a time and the CSV has every payment", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  const plan = amortize(240_000, 6, 300);
  await expect(yearShown(page).locator("option")).toHaveCount(25);
  await expect(scheduleRows(page)).toHaveCount(12);
  await expect(scheduleRows(page).first().locator("td").first()).toHaveText("Jan 1, 2027");
  await yearShown(page).selectOption({ label: "Year 25" });
  await expect(scheduleRows(page).last().locator("th")).toHaveText("300");
  await expect(scheduleRows(page).last().locator("td").last()).toHaveText("$0.00");

  // Monthly costs are not in the schedule: it repays the loan amount only.
  await tax(page).fill("300");
  await expect(result(page, "monthlyCosts")).toHaveText("$300.00");
  const lines = await saveCsv(page, "mortgage-schedule.csv");
  expect(lines[0]).toBe(
    "No.,Date,Payment (USD),Principal (USD),Interest (USD),Extra (USD),Balance (USD)",
  );
  expect(lines).toHaveLength(302);
  expect(lines[1]?.split(",").slice(0, 3)).toEqual(["1", "2027-01-01", plan.payment.toFixed(2)]);
  expect(lines.at(-2)?.split(",")[1]).toBe("2051-12-01");
  expect(csvCents(lines, 3)).toBe(24_000_000);
  expect(csvCents(lines, 4)).toBe(Math.round(plan.interest * 100));
  expect(csvCents(lines, 2)).toBe(Math.round(plan.total * 100));
  await expect(page.locator("[data-announcer]")).toContainText("mortgage-schedule.csv");
  expect(problems).toEqual([]);
});

test("the share link restores every input and adds no history entries", async ({ page }) => {
  await openTool(page, PAGE, USD);
  const before = await page.evaluate(() => history.length);
  await price(page).fill("525000.5");
  await mode(page).selectOption("amount");
  await down(page).fill("105000");
  await rate(page).fill("3.875");
  await years(page).fill("35");
  await tax(page).fill("410");
  await insurance(page).fill("95.5");
  await other(page).fill("60");
  await extra(page).fill("150");
  await firstDate(page).fill("2027-03-31");
  await currency(page).focus();
  await currency(page).selectOption("CAD");
  await expect(result(page, "periodsSaved")).toBeVisible();
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      h: "525000.5",
      m: "amount",
      q: "105000",
      r: "3.875",
      y: "35",
      t: "410",
      i: "95.5",
      o: "60",
      x: "150",
      d: "2027-03-31",
      c: "CAD",
    });
  expect(await page.evaluate(() => history.length)).toBe(before);
  const shown = await result(page, "totalMonthlyPayment").innerText();

  const other2 = await page.context().newPage();
  await other2.goto(page.url());
  await waitForIsland(other2);
  await expect(price(other2)).toHaveValue("525000.5");
  await expect(mode(other2)).toHaveValue("amount");
  await expect(down(other2)).toHaveValue("105000");
  await expect(years(other2)).toHaveValue("35");
  await expect(other(other2)).toHaveValue("60");
  await expect(currency(other2)).toHaveValue("CAD");
  await expect(result(other2, "totalMonthlyPayment")).toHaveText(shown);
  await other2.close();

  // A broken link falls back with a notice; Reset clears the inputs and the fragment.
  await page.goto(`${PAGE}#v=1&c=USD&y=banana&m=share`);
  await waitForIsland(page);
  await expect(years(page)).toHaveValue("25");
  await expect(mode(page)).toHaveValue("percent");
  await expect(page.getByRole("status").filter({ hasText: /link were not valid/ })).toBeVisible();
  await years(page).fill("10");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(years(page)).toHaveValue("25");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await price(page).fill("612345");
    await down(page).fill("17.5");
    await tax(page).fill("333");
    await extra(page).fill("77");
    await expect(result(page, "periodsSaved")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
    const pending = page.waitForEvent("download");
    await download(page).click();
    await pending;
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});

test("opens in USD in its server HTML, the worked example's currency", async ({ request }) => {
  await expectServerHtmlInUsd(request, PAGE, {
    result: "loanAmount",
    value: "$240,000.00",
    example: "$350,000.00",
  });
});
