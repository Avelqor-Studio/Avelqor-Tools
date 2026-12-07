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

// The investment calculator's built page: a starting amount and monthly contributions at
// an expected annual return, less an optional yearly fee, with the value in today's money; the
// year table, the CSV, the share link, validation, the network check, axe and the narrow layout.
// Expected values are the spreadsheet FV closed form written out here, independent of src/lib.
const PAGE = "/investment-calculator/";
const USD = "#v=1&c=USD";

const years = (page: Page) => field(page, "Years");
const fee = (page: Page) => field(page, "Annual fee (%, optional)");
const inflation = (page: Page) => field(page, "Inflation rate (%, optional)");
const currency = (page: Page) => field(page, "Currency");

/** FV with a monthly rate equivalent to the effective annual return net of a yearly fee. */
function value(start: number, monthly: number, annual: number, months: number, feeRate = 0) {
  const i = ((1 + annual / 100) * (1 - feeRate / 100)) ** (1 / 12) - 1;
  const growth = (1 + i) ** months;
  return start * growth + (monthly * (growth - 1)) / i;
}

test("shows the investment page: sections, computed example, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Investment Calculator: What Your Investment Will Be Worth");
  await expect(
    page.getByRole("heading", { level: 1, name: "Investment Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How it works",
    "The formula",
    "Inflation, fees and yearly increases",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // No H2 claims the compound interest page's keyword (cannibalization guard).
  await expect(page.getByRole("heading", { level: 2, name: /compound interest/i })).toHaveCount(0);

  // Defaults: 10,000 plus 200 a month at 6 % for 20 years, 2.5 % inflation.
  const nominal = value(10_000, 200, 6, 240);
  await expect(result(page, "finalBalance")).toHaveText(money.format(nominal));
  await expect(result(page, "realFinalBalance")).toHaveText(money.format(nominal / 1.025 ** 20));
  await expect(result(page, "totalContributions")).toHaveText("$58,000.00");
  await expect(result(page, "feeCost")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // The worked example's lump-sum line: 10,000 for 25 years at 6 % less a 0.5 % fee.
  const faq = page.locator('[data-section="faq"]');
  await expect(faq).toContainText(money.format(10_000 * (1.06 * 0.995) ** 25));
  // The "in 10 years" answer uses the 10-year run ($70,712.32, $58,008.73 in today's money).
  await expect(faq).toContainText("$70,712.32");
  await expect(faq).toContainText("$58,008.73");
  await expect(page.locator("main")).toContainText("SIP calculator");

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("takes the fee off the growth and shows what it costs", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  await fee(page).fill("1");
  const net = value(10_000, 200, 6, 240, 1);
  await expect(result(page, "finalBalance")).toHaveText(money.format(net));
  await expect(result(page, "feeCost")).toHaveText(money.format(value(10_000, 200, 6, 240) - net));
  await inflation(page).fill("");
  await expect(result(page, "realFinalBalance")).toHaveText(money.format(net));
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await years(page).fill("0");
  await expect(page.getByText("Enter a whole number from 1 to 100.")).toBeVisible();
  await expect(years(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "finalBalance")).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  await years(page).fill("20");
  await fee(page).fill("12");
  await expect(page.getByText("Enter a number from 0 to 10.")).toBeVisible();
  await fee(page).fill("0.25");
  await expect(result(page, "feeCost")).toBeVisible();
});

test("the year table and the CSV list every year with the value in today's money", async ({
  page,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await years(page).fill("5");
  const nominal = value(10_000, 200, 6, 60);
  await expect(result(page, "finalBalance")).toHaveText(money.format(nominal));
  const lines = await saveCsv(page, "investment-growth.csv");
  expect(lines[0]).toBe(
    "Year,Contributions (USD),Growth (USD),Balance (USD),In today's money (USD)",
  );
  expect(lines).toHaveLength(7);
  expect(lines[5]).toBe(
    `5,2400.00,${(nominal - value(10_000, 200, 6, 48) - 2_400).toFixed(2)},${nominal.toFixed(2)},${(nominal / 1.025 ** 5).toFixed(2)}`,
  );
  await expect(page.locator("[data-announcer]")).toContainText("investment-growth.csv");
  expect(problems).toEqual([]);
});

test("formats any ISO 4217 currency with its minor unit and nothing throws", async ({ page }) => {
  const problems = await openTool(page, PAGE, "#v=1&c=JPY&d=1&m=0.4");
  await expect(result(page, "totalContributions")).toHaveText(/^¥\d[\d,]*$/);
  // The selector lists every currency from its first focus, as when a person reaches it.
  await currency(page).focus();
  await currency(page).selectOption("KWD");
  await expect(result(page, "finalBalance")).toHaveText(/\.\d{3}$/);
  expect(problems).toEqual([]);
});

test("the share link restores every input", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await field(page, "Starting amount").fill("2500.5");
  await field(page, "Monthly contribution").fill("150");
  await field(page, "Expected annual return (%)").fill("7.25");
  await years(page).fill("30");
  await field(page, "Contributions are paid").selectOption("start");
  await field(page, "Yearly contribution increase (%, optional)").fill("2");
  await fee(page).fill("0.4");
  await inflation(page).fill("3");
  await currency(page).focus();
  await currency(page).selectOption("CHF");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      d: "2500.5",
      m: "150",
      r: "7.25",
      y: "30",
      t: "start",
      g: "2",
      e: "0.4",
      i: "3",
      c: "CHF",
    });
  const shown = await result(page, "finalBalance").innerText();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(fee(other)).toHaveValue("0.4");
  await expect(currency(other)).toHaveValue("CHF");
  await expect(result(other, "finalBalance")).toHaveText(shown);
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(years(page)).toHaveValue("20");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await field(page, "Starting amount").fill("43210");
    await fee(page).fill("0.75");
    await expect(result(page, "feeCost")).toBeVisible();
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
    result: "totalContributions",
    value: "$58,000.00",
    example: "$10,000.00",
  });
});
