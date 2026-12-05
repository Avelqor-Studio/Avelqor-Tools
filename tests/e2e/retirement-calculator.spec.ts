import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";
import {
  download,
  expectFitsNarrowScreen,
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

// The retirement calculator's built page: saving to the retirement age, then monthly
// withdrawals to the end of the plan, all in today's money; the shortfall and the monthly saving
// that closes it, the age the money runs out, validation, the year table, the CSV, the share link,
// the network check, axe and the narrow layout. Expected values are the closed forms and a
// month-by-month run written out here, independent of src/lib.
const PAGE = "/retirement-calculator/";
const USD = "#v=1&c=USD";

const currentAge = (page: Page) => field(page, "Current age");
const retirementAge = (page: Page) => field(page, "Retirement age");
const planUntil = (page: Page) => field(page, "Plan until age");
const before = (page: Page) => field(page, "Expected annual return before retirement (%)");
const after = (page: Page) => field(page, "Expected annual return in retirement (%)");
const inflation = (page: Page) => field(page, "Inflation rate (%, optional)");
const otherIncome = (page: Page) =>
  field(page, "Pension or other retirement income (monthly, optional)");
const currency = (page: Page) => field(page, "Currency");
const message = (page: Page) => result(page, "message");

/** Returns, inflation and every amount at 0 % real: plain arithmetic. */
async function setFlat(page: Page): Promise<void> {
  await before(page).fill("0");
  await after(page).fill("0");
  await inflation(page).fill("");
}

test("shows the retirement page: sections, computed figures, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Retirement Calculator: How Much Do I Need to Retire?");
  await expect(
    page.getByRole("heading", { level: 1, name: "Retirement Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How it works",
    "The formula",
    "How long your savings last",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  // Defaults: 35 to 65 to 95, 50,000 saved, 500 a month, 6 % then 4 %, 2.5 % inflation,
  // 3,000 a month wanted with a 1,000 pension.
  const i = (1.06 / 1.025) ** (1 / 12) - 1;
  const growth = (1 + i) ** 360;
  const savings = 50_000 * growth + (500 * (growth - 1)) / i;
  const j = (1.04 / 1.025) ** (1 / 12) - 1;
  const needed = 2_000 * ((1 - (1 + j) ** -360) / j) * (1 + j);
  await expect(result(page, "savingsAtRetirement")).toHaveText(money.format(savings));
  await expect(result(page, "neededAtRetirement")).toHaveText(money.format(needed));
  await expect(result(page, "gap")).toHaveText(money.format(needed - savings));
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // The 4% rule answer cites a dated primary source.
  await expect(page.locator('[data-section="faq"]')).toContainText(
    "1994 study of US market history",
  );
  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("adds up a plan at a 0 % real return and says when the money runs out", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await setFlat(page);
  // 50,000 + 500 × 360; (3,000 − 1,000) × 360; 230,000 ÷ 2,000 = 115 months after 65.
  await expect(result(page, "savingsAtRetirement")).toHaveText("$230,000.00");
  await expect(result(page, "neededAtRetirement")).toHaveText("$720,000.00");
  await expect(result(page, "gap")).toHaveText("$490,000.00");
  // 490,000 ÷ 360 = 1,361.11… rounded up, on top of the 500 saved now.
  await expect(result(page, "monthlyNeeded")).toHaveText("$1,861.12");
  await expect(result(page, "runOutAge")).toHaveText("74 years and 7 months");
  await expect(message(page)).toHaveText(
    "On these assumptions, your savings run out when you are 74 years and 7 months old, before the end of your plan at age 95.",
  );

  // A pension that covers the income wanted leaves the savings untouched.
  await otherIncome(page).fill("3000");
  await expect(result(page, "runOutAge")).toHaveText("They never run out");
  await expect(result(page, "surplus")).toHaveText("$230,000.00");
  await expect(result(page, "monthlyNeeded")).toHaveCount(0);

  // Savings that outlast the plan: 780,000 pays 2,000 a month for 390 months, past 95.
  await otherIncome(page).fill("1000");
  await field(page, "Current retirement savings (optional)").fill("600000");
  await expect(result(page, "runOutAge")).toHaveText("After age 95");
  await expect(message(page)).toHaveText(
    "On these assumptions, your savings pay the income you want until age 95, the end of your plan.",
  );
  expect(problems).toEqual([]);
});

test("matches a month-by-month run for how long the money lasts", async ({ page }) => {
  await openTool(page, PAGE, USD);
  const i = (1.06 / 1.025) ** (1 / 12) - 1;
  const growth = (1 + i) ** 360;
  let balance = 50_000 * growth + (500 * (growth - 1)) / i;
  const j = (1.04 / 1.025) ** (1 / 12) - 1;
  let months = 0;
  while (balance >= 2_000) {
    balance = (balance - 2_000) * (1 + j);
    months++;
  }
  const age = 65 * 12 + months;
  const years = Math.floor(age / 12);
  const rest = age % 12;
  const text =
    rest === 0 ? `${years} years` : `${years} years and ${rest} month${rest === 1 ? "" : "s"}`;
  await expect(result(page, "runOutAge")).toHaveText(text);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await retirementAge(page).fill("30");
  await expect(
    page.getByText("Enter a retirement age at or above your current age."),
  ).toBeVisible();
  await expect(retirementAge(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "savingsAtRetirement")).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  await retirementAge(page).fill("65");
  await planUntil(page).fill("65");
  await expect(page.getByText("Enter an age after your retirement age.")).toBeVisible();
  await planUntil(page).fill("95");
  await currentAge(page).fill("35.5");
  await expect(page.getByText("Enter a whole number from 15 to 120.")).toBeVisible();
  await currentAge(page).fill("65");
  // No years left to save: the shortfall stays, the monthly saving is not shown.
  await expect(result(page, "gap")).toBeVisible();
  await expect(result(page, "monthlyNeeded")).toHaveCount(0);
});

test("the year table and the CSV list every year of saving and withdrawing", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await setFlat(page);
  await expect(result(page, "runOutAge")).toHaveText("74 years and 7 months");
  const lines = await saveCsv(page, "retirement-plan.csv");
  expect(lines[0]).toBe("Age,Paid in (USD),Withdrawn (USD),Growth (USD),Balance (USD)");
  // 30 years of saving, then 10 rows of withdrawals ending at 0, and the trailing empty line.
  expect(lines).toHaveLength(42);
  expect(lines[1]).toBe("36,6000.00,0.00,0.00,56000.00");
  expect(lines[31]).toBe("66,0.00,24000.00,0.00,206000.00");
  expect(lines[40]).toBe("75,0.00,14000.00,0.00,0.00");
  await expect(page.locator("[data-announcer]")).toContainText("retirement-plan.csv");
  expect(problems).toEqual([]);
});

test("rounds to the currency's minor unit in three-decimal and zero-decimal currencies", async ({
  page,
}) => {
  const problems = await openTool(page, PAGE, "#v=1&c=KWD&b=0&d=0&i=0");
  // 490,000 ÷ 360 rounded up to the fils, on top of the 500 saved now.
  await expect(result(page, "monthlyNeeded")).toHaveText(/1,861\.112$/);
  // The selector lists every currency from its first focus, as when a person reaches it.
  await currency(page).focus();
  await currency(page).selectOption("JPY");
  await expect(result(page, "monthlyNeeded")).toHaveText(/1,862$/);
  expect(problems).toEqual([]);
});

test("the share link restores every input", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await currentAge(page).fill("42");
  await retirementAge(page).fill("63");
  await planUntil(page).fill("98");
  await field(page, "Current retirement savings (optional)").fill("125000.5");
  await field(page, "Monthly contribution").fill("750");
  await field(page, "Monthly income wanted in retirement").fill("4200");
  await otherIncome(page).fill("1250");
  await before(page).fill("5.5");
  await after(page).fill("3.75");
  await inflation(page).fill("2");
  await currency(page).focus();
  await currency(page).selectOption("NZD");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      a: "42",
      r: "63",
      u: "98",
      s: "125000.5",
      m: "750",
      w: "4200",
      o: "1250",
      b: "5.5",
      d: "3.75",
      i: "2",
      c: "NZD",
    });
  const shown = await result(page, "savingsAtRetirement").innerText();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(planUntil(other)).toHaveValue("98");
  await expect(currency(other)).toHaveValue("NZD");
  await expect(result(other, "savingsAtRetirement")).toHaveText(shown);
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(currentAge(page)).toHaveValue("35");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await field(page, "Current retirement savings (optional)").fill("98765");
    await otherIncome(page).fill("1111");
    await expect(result(page, "savingsAtRetirement")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
    const pending = page.waitForEvent("download");
    await download(page).click();
    await pending;
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});
