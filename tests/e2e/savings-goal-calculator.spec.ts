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

// The savings goal calculator's built page: the monthly amount that reaches a goal by a set
// time (rounded up to the minor unit), or the time a monthly amount takes; the goal already met,
// out of reach, validation, the year table, the CSV, the share link, the network check, axe and
// the narrow layout. Expected values are spreadsheet PMT and a month-by-month run written out
// here, independent of src/lib.
const PAGE = "/savings-goal-calculator/";
const USD = "#v=1&c=USD";

const goal = (page: Page) => field(page, "Savings goal");
const saved = (page: Page) => field(page, "Already saved (optional)");
const years = (page: Page) => field(page, "Years to reach the goal");
const months = (page: Page) => field(page, "Extra months (optional)");
const rate = (page: Page) => field(page, "Annual interest rate (%, optional)");
const monthly = (page: Page) => field(page, "Monthly saving");
const currency = (page: Page) => field(page, "Currency");
const timeMode = (page: Page) => page.getByRole("radio", { name: "How long it will take" });

/** PMT with a future value, payments at the end of the month, rounded up to the cent. */
function perMonth(target: number, start: number, monthlyRate: number, count: number): number {
  const growth = (1 + monthlyRate) ** count;
  const exact = ((target - start * growth) * monthlyRate) / (growth - 1);
  return Math.ceil(Number((exact * 100).toPrecision(12))) / 100;
}

test("shows the savings goal page: sections, computed figures, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Savings Goal Calculator: How Much to Save Each Month");
  await expect(
    page.getByRole("heading", { level: 1, name: "Savings Goal Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How it works",
    "The formula",
    "Saving for a home or a car",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  // Defaults: 10,000 in 3 years from 1,000 saved at 4 % compounded monthly.
  const amount = perMonth(10_000, 1_000, 0.04 / 12, 36);
  await expect(result(page, "monthlyAmount")).toHaveText(money.format(amount));
  await expect(page.getByText(`About ${money.format((amount * 12) / 52)} a week`)).toBeVisible();
  await expect(result(page, "totalContributions")).toHaveText(money.format(1_000 + amount * 36));
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("solves Microsoft's PMT example and rounds up so the goal is reached", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  // =PMT(6%/12, 18*12, 0, 50000) is 129.08 rounded; 129.0816… rounds up to 129.09.
  await goal(page).fill("50000");
  await saved(page).fill("");
  await years(page).fill("18");
  await rate(page).fill("6");
  await expect(result(page, "monthlyAmount")).toHaveText("$129.09");
  await expect(result(page, "finalBalance")).not.toHaveText(/^\$49,/);

  // With no interest the goal is divided evenly: 50,000 ÷ 216, rounded up.
  await rate(page).fill("");
  await expect(result(page, "monthlyAmount")).toHaveText("$231.49");
  await expect(result(page, "totalInterest")).toHaveText("$0.00");
  expect(problems).toEqual([]);
});

test("finds how long a monthly amount takes, month by month", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await timeMode(page).check();
  await expect(years(page)).toHaveCount(0);
  await monthly(page).fill("250");
  let balance = 1_000;
  let count = 0;
  while (balance < 10_000) {
    balance = balance * (1 + 0.04 / 12) + 250;
    count++;
  }
  const y = Math.floor(count / 12);
  const m = count % 12;
  const text = m === 0 ? `${y} years` : `${y} years and ${m} month${m === 1 ? "" : "s"}`;
  await expect(result(page, "timeToGoal")).toHaveText(text);
  await expect(result(page, "finalBalance")).toHaveText(money.format(balance));

  // Out of reach: nothing saved each month and no interest.
  await monthly(page).fill("0");
  await rate(page).fill("0");
  await expect(result(page, "timeToGoal")).toHaveText("More than 100 years");
  await expect(result(page, "message")).toContainText("not reached within 100 years");
  await expect(download(page)).toHaveCount(0);

  // Met already: the message alone, no "0 months" figure.
  await saved(page).fill("10000");
  await expect(result(page, "message")).toHaveText(
    "You have already saved enough to reach this goal.",
  );
  await expect(result(page, "timeToGoal")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("says when the goal is met already or interest alone reaches it", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await saved(page).fill("10000");
  await expect(result(page, "message")).toHaveText(
    "You have already saved enough to reach this goal.",
  );
  await expect(result(page, "monthlyAmount")).toHaveText("$0.00");
  // 9,000 × (1 + 0.04 / 12)^36 = 10,145 is above the goal.
  await saved(page).fill("9000");
  await expect(result(page, "message")).toContainText("with interest alone");
  await expect(result(page, "monthlyAmount")).toHaveText("$0.00");
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await years(page).fill("0");
  await months(page).fill("");
  await expect(page.getByText("Enter a time of at least 1 month.")).toBeVisible();
  await expect(years(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "monthlyAmount")).toHaveCount(0);
  await months(page).fill("6");
  await expect(result(page, "monthlyAmount")).toBeVisible();
  // The goal is at least one minor unit of the currency: 1 yen.
  // The selector lists every currency from its first focus, as when a person reaches it.
  await currency(page).focus();
  await currency(page).selectOption("JPY");
  await goal(page).fill("0.4");
  await expect(page.getByText("Enter a number from 1 to 1,000,000,000.")).toBeVisible();
  await goal(page).fill("1");
  await saved(page).fill("");
  await expect(result(page, "monthlyAmount")).toHaveText("¥1");
});

test("the year table and the CSV list every year to the goal", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await rate(page).fill("");
  // 9,000 more over 36 months at 0 %: exactly 250 a month.
  await expect(result(page, "monthlyAmount")).toHaveText("$250.00");
  const lines = await saveCsv(page, "savings-goal-plan.csv");
  expect(lines[0]).toBe("Year,Paid in (USD),Interest (USD),Balance (USD)");
  expect(lines).toEqual([
    lines[0],
    "1,4000.00,0.00,4000.00",
    "2,3000.00,0.00,7000.00",
    "3,3000.00,0.00,10000.00",
    "",
  ]);
  await expect(page.locator("[data-announcer]")).toContainText("savings-goal-plan.csv");
  expect(problems).toEqual([]);
});

test("the share link restores every input, the mode included", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await timeMode(page).check();
  await goal(page).fill("25000.5");
  await saved(page).fill("3000");
  await monthly(page).fill("420");
  await rate(page).fill("3.25");
  await field(page, "Compounding").selectOption("daily");
  await field(page, "Savings are paid in").selectOption("start");
  await currency(page).focus();
  await currency(page).selectOption("SGD");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      w: "time",
      g: "25000.5",
      s: "3000",
      m: "420",
      r: "3.25",
      f: "daily",
      t: "start",
      c: "SGD",
    });
  const shown = await result(page, "timeToGoal").innerText();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(timeMode(other)).toBeChecked();
  await expect(monthly(other)).toHaveValue("420");
  await expect(currency(other)).toHaveValue("SGD");
  await expect(result(other, "timeToGoal")).toHaveText(shown);
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(years(page)).toHaveValue("3");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await goal(page).fill("23456");
    await saved(page).fill("1234");
    await expect(result(page, "monthlyAmount")).toBeVisible();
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
    result: "monthlyAmount",
    value: "$232.39",
    example: "$15,000.00",
  });
});
