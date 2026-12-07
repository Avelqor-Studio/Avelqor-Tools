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
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The personal loan calculator's built page: the upfront fee taken from the money received
// or added to the loan, its effect on the total cost and on the annual rate (checked against an
// internal rate computed here), validation, the schedule, the CSV, the share link, the network
// check, axe and the narrow layout. No right-to-left run: no Arabic page yet.
const PAGE = "/personal-loan-calculator/";
const USD = "#v=1&c=USD&d=2027-01-01";
const dollar = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
// As the page formats rates: percent units, at most two decimals.
const percentFormat = new Intl.NumberFormat("en-US", {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 2,
});
const percent = (value: number) => percentFormat.format(value);

/** Monthly internal rate of receiving `received` cents and paying `payments` cents, by bisection. */
function monthlyRate(received: number, payments: readonly number[]): number {
  const value = (rate: number) =>
    payments.reduce((sum, payment, index) => sum + payment / (1 + rate) ** (index + 1), 0);
  let low = 0;
  let high = 1;
  for (let step = 0; step < 200; step++) {
    const middle = (low + high) / 2;
    if (value(middle) > received) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

const rates = (received: number, payments: readonly number[]) => {
  const rate = monthlyRate(received, payments);
  return { nominal: percent(rate * 1200), effective: percent(((1 + rate) ** 12 - 1) * 100) };
};

const amount = (page: Page) => page.getByLabel("Loan amount");
const rate = (page: Page) => page.getByLabel("Annual interest rate (%)");
const term = (page: Page) => page.getByLabel("Term (months)");
const fee = (page: Page) => field(page, "Upfront fee (optional)");
const feeMode = (page: Page) => field(page, "Fee entered as");
const treatment = (page: Page) => field(page, "How the fee is paid");
const currency = (page: Page) => field(page, "Currency");

async function setLoan(page: Page): Promise<void> {
  await amount(page).fill("10000");
  await rate(page).fill("12");
  await term(page).fill("36");
}

test("shows the personal loan page: sections, computed example, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Personal Loan Calculator: Payment, Fees and True Cost");
  await expect(
    page.getByRole("heading", { level: 1, name: "Personal Loan Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How it works",
    "The rate with the fee",
    "Where the fee goes",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  // Defaults: 10,000 at 10 % over 36 months, no fee, so no rate with the fee.
  const plan = amortize(10_000, 10, 36);
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "totalCost")).toHaveText(money.format(plan.interest));
  await expect(result(page, "annualRateWithFee")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // The worked example (US dollars): 15,000 at 8.9 % over 48 months, a 3 % fee taken from the loan.
  const example = page.locator('[data-section="worked-example"]');
  const loan = amortize(15_000, 8.9, 48);
  const expected = rates(1_455_000, loan.payments);
  await expect(example.locator("dt").first()).toHaveText("Loan amount (US dollars)");
  await expect(example).toContainText("USD");
  await expect(example).toContainText(dollar.format(loan.payment));
  await expect(example).toContainText(dollar.format(14_550));
  await expect(example).toContainText(dollar.format(loan.interest + 450));
  await expect(example).toContainText(expected.nominal);
  await expect(example).toContainText(expected.effective);

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("a fee taken from the money received raises the rate and the total cost", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await setLoan(page);
  await fee(page).fill("5");
  const plan = amortize(10_000, 12, 36);
  const expected = rates(950_000, plan.payments);
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "fee")).toHaveText("$500.00");
  await expect(result(page, "amountReceived")).toHaveText("$9,500.00");
  await expect(result(page, "amountBorrowed")).toHaveText("$10,000.00");
  await expect(result(page, "totalCost")).toHaveText(money.format(plan.interest + 500));
  await expect(result(page, "annualRateWithFee")).toHaveText(expected.nominal);
  await expect(result(page, "effectiveAnnualRate")).toHaveText(expected.effective);
  expect(problems).toEqual([]);
});

test("a fee added to the loan is borrowed and charged interest", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await setLoan(page);
  await feeMode(page).selectOption("amount");
  await fee(page).fill("500");
  await treatment(page).selectOption("added");
  const plan = amortize(10_500, 12, 36);
  const expected = rates(1_000_000, plan.payments);
  await expect(result(page, "amountBorrowed")).toHaveText("$10,500.00");
  await expect(result(page, "amountReceived")).toHaveText("$10,000.00");
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "totalCost")).toHaveText(money.format(plan.interest + 500));
  await expect(result(page, "annualRateWithFee")).toHaveText(expected.nominal);
  await expect(page.getByText("Added to the loan, so it is charged interest too.")).toBeVisible();

  // Removing the fee removes the rates with the fee.
  await fee(page).fill("");
  await expect(result(page, "annualRateWithFee")).toHaveCount(0);
  await expect(result(page, "effectiveAnnualRate")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await fee(page).fill("100");
  await expect(
    page.getByText("A fee taken from the money you receive must be less than the loan amount."),
  ).toBeVisible();
  await expect(fee(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "payment")).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  // Added to the loan, a 100 % fee is allowed.
  await treatment(page).selectOption("added");
  await expect(result(page, "amountBorrowed")).toHaveText("$20,000.00");

  await fee(page).fill("101");
  await expect(page.getByText("Enter a number from 0 to 100.")).toBeVisible();
  await fee(page).fill("");
  await term(page).fill("241");
  await expect(page.getByText("Enter a whole number of months from 1 to 240.")).toBeVisible();
  await term(page).fill("36");
  await expect(result(page, "periods")).toHaveText("36");
});

test("the schedule and the CSV list every payment, with no extra column", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await setLoan(page);
  await fee(page).fill("5");
  await treatment(page).selectOption("added");
  const plan = amortize(10_500, 12, 36);
  await expect(result(page, "amountBorrowed")).toHaveText("$10,500.00");
  await expect(scheduleRows(page)).toHaveCount(12);
  await expect(page.getByRole("region", { name: /Every payment in year 1/ })).toBeVisible();

  const lines = await saveCsv(page, "personal-loan-schedule.csv");
  expect(lines[0]).toBe("No.,Date,Payment (USD),Principal (USD),Interest (USD),Balance (USD)");
  expect(lines).toHaveLength(38);
  expect(lines.at(-2)?.split(",")[1]).toBe("2029-12-01");
  expect(lines.at(-2)?.split(",")[5]).toBe("0.00");
  expect(csvCents(lines, 3)).toBe(1_050_000);
  expect(csvCents(lines, 4)).toBe(Math.round(plan.interest * 100));
  await expect(page.locator("[data-announcer]")).toContainText("personal-loan-schedule.csv");
  expect(problems).toEqual([]);
});

test("the share link restores every input", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await amount(page).fill("7777.5");
  await rate(page).fill("9.875");
  await term(page).fill("48");
  await feeMode(page).selectOption("amount");
  await fee(page).fill("150");
  await treatment(page).selectOption("added");
  await currency(page).focus();
  await currency(page).selectOption("EUR");
  await expect(result(page, "annualRateWithFee")).toBeVisible();
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      a: "7777.5",
      r: "9.875",
      n: "48",
      f: "150",
      m: "amount",
      t: "added",
      c: "EUR",
    });
  const shown = await result(page, "annualRateWithFee").innerText();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(amount(other)).toHaveValue("7777.5");
  await expect(feeMode(other)).toHaveValue("amount");
  await expect(treatment(other)).toHaveValue("added");
  await expect(currency(other)).toHaveValue("EUR");
  await expect(result(other, "annualRateWithFee")).toHaveText(shown);
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(term(page)).toHaveValue("36");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await amount(page).fill("23456");
    await fee(page).fill("3.5");
    await expect(result(page, "annualRateWithFee")).toBeVisible();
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
    result: "payment",
    value: "$322.68",
    example: "$15,000.00",
  });
});
