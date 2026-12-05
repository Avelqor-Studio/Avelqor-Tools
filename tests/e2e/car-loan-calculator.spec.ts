import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";
import {
  amortize,
  csvCents,
  download,
  expectFitsNarrowScreen,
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

// The car loan calculator's built page: vehicle price, down payment, trade-in and sales
// tax (on the full price or the price minus the trade-in) give the amount financed, repaid over a
// term in months; validation, the schedule, the CSV, the share link, the network check, axe and
// the narrow layout. No right-to-left run: no Arabic page yet.
const PAGE = "/car-loan-calculator/";
const USD = "#v=1&c=USD&d=2027-01-01";

const price = (page: Page) => page.getByLabel("Vehicle price");
const rate = (page: Page) => page.getByLabel("Annual interest rate (%)");
const term = (page: Page) => page.getByLabel("Term (months)");
const down = (page: Page) => field(page, "Down payment (optional)");
const tradeIn = (page: Page) => field(page, "Trade-in value (optional)");
const tax = (page: Page) => field(page, "Sales tax (%, optional)");
const taxBase = (page: Page) => field(page, "Sales tax is charged on");
const currency = (page: Page) => field(page, "Currency");

/** 30,000 car, 3,000 down, 5,000 trade-in, 8 % tax on the price minus the trade-in. */
async function setCar(page: Page): Promise<void> {
  await price(page).fill("30000");
  await down(page).fill("3000");
  await tradeIn(page).fill("5000");
  await tax(page).fill("8");
  await taxBase(page).selectOption("afterTradeIn");
}

test("shows the car loan page: sections, computed example, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Car Loan Calculator: Auto Loan Payment with Trade-In and Tax");
  await expect(page.getByRole("heading", { level: 1, name: "Car Loan Calculator" })).toBeVisible();
  for (const name of [
    "How it works",
    "The formula",
    "Sales tax and the trade-in",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  // Defaults: 30,000 with 3,000 down and no tax finances 27,000 at 7 % over 60 months.
  const plan = amortize(27_000, 7, 60);
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "amountFinanced")).toHaveText("$27,000.00");
  await expect(result(page, "salesTax")).toHaveText("$0.00");
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // The worked example: 32,000, 4,000 down, 6,000 trade-in, 6.5 % tax on 26,000 = 1,690.
  const example = page.locator('[data-section="worked-example"]');
  const loan = amortize(23_690, 7.5, 60);
  await expect(example).toContainText("$1,690.00");
  await expect(example).toContainText("$23,690.00");
  await expect(example).toContainText(money.format(loan.payment));
  await expect(example).toContainText(money.format(loan.interest));
  await expect(example).toContainText(money.format(32_000 + 1_690 + loan.interest));

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("turns price, down payment, trade-in and tax into the amount financed", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await setCar(page);
  const plan = amortize(24_000, 7, 60);
  await expect(result(page, "salesTax")).toHaveText("$2,000.00");
  await expect(result(page, "amountFinanced")).toHaveText("$24,000.00");
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "totalInterest")).toHaveText(money.format(plan.interest));
  await expect(result(page, "totalCost")).toHaveText(money.format(32_000 + plan.interest));

  // Taxing the full price adds tax on the trade-in's share too.
  await taxBase(page).selectOption("price");
  await expect(result(page, "salesTax")).toHaveText("$2,400.00");
  await expect(result(page, "amountFinanced")).toHaveText("$24,400.00");

  // A shorter term raises the payment and lowers the interest.
  await term(page).fill("36");
  const shorter = amortize(24_400, 7, 36);
  await expect(result(page, "payment")).toHaveText(money.format(shorter.payment));
  await expect(result(page, "periods")).toHaveText("36");
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await down(page).fill("30000");
  await expect(
    page.getByText(
      "The down payment and trade-in leave too little to finance. Make them smaller than the price plus tax.",
    ),
  ).toBeVisible();
  await expect(down(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "payment")).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  await down(page).fill("3000");
  await term(page).fill("121");
  await expect(page.getByText("Enter a whole number of months from 1 to 120.")).toBeVisible();
  await term(page).fill("60");
  await tax(page).fill("8.12345");
  await expect(page.getByText("Use at most 3 decimal places.")).toBeVisible();
  await tax(page).fill("");
  await expect(result(page, "amountFinanced")).toHaveText("$27,000.00");
});

test("the schedule and the CSV list every payment, with no extra column", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await setCar(page);
  const plan = amortize(24_000, 7, 60);
  await expect(result(page, "amountFinanced")).toHaveText("$24,000.00");
  await expect(yearShown(page).locator("option")).toHaveCount(5);
  await yearShown(page).selectOption({ label: "Year 5" });
  await expect(scheduleRows(page).last().locator("th")).toHaveText("60");
  await expect(scheduleRows(page).last().locator("td").nth(1)).toHaveText(
    money.format(plan.finalPayment),
  );

  const lines = await saveCsv(page, "car-loan-schedule.csv");
  expect(lines[0]).toBe("No.,Date,Payment (USD),Principal (USD),Interest (USD),Balance (USD)");
  expect(lines).toHaveLength(62);
  expect(lines[1]).toBe(
    `1,2027-01-01,${plan.payment.toFixed(2)},${(plan.payment - 140).toFixed(2)},140.00,${(24_000 - plan.payment + 140).toFixed(2)}`,
  );
  expect(csvCents(lines, 3)).toBe(2_400_000);
  expect(csvCents(lines, 4)).toBe(Math.round(plan.interest * 100));
  await expect(page.locator("[data-announcer]")).toContainText("car-loan-schedule.csv");
  expect(problems).toEqual([]);
});

test("the share link restores every input", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await price(page).fill("41250.5");
  await down(page).fill("5000");
  await tradeIn(page).fill("7500");
  await tax(page).fill("8.875");
  await taxBase(page).selectOption("afterTradeIn");
  await rate(page).fill("6.49");
  await term(page).fill("72");
  // The selector lists every currency from its first focus, as when a person reaches it.
  await currency(page).focus();
  await currency(page).selectOption("AUD");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      p: "41250.5",
      q: "5000",
      t: "7500",
      s: "8.875",
      b: "afterTradeIn",
      r: "6.49",
      n: "72",
      c: "AUD",
    });
  const shown = await result(page, "payment").innerText();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(price(other)).toHaveValue("41250.5");
  await expect(tradeIn(other)).toHaveValue("7500");
  await expect(taxBase(other)).toHaveValue("afterTradeIn");
  await expect(currency(other)).toHaveValue("AUD");
  await expect(result(other, "payment")).toHaveText(shown);
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(term(page)).toHaveValue("60");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await price(page).fill("38765");
    await tradeIn(page).fill("4321");
    await tax(page).fill("7.25");
    await expect(result(page, "salesTax")).not.toHaveText("$0.00");
    await page.getByRole("button", { name: "Copy link" }).click();
    const pending = page.waitForEvent("download");
    await download(page).click();
    await pending;
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});
