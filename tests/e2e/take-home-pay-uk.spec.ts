import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";
import {
  expectFitsNarrowScreen,
  expectTrustworthyPage,
  fragment,
  openTool,
  result,
  waitForIsland,
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The UK take-home pay calculator's built page: the server-rendered default (the worked example)
// in pounds only, live results once the rules load, Scotland's bands, the pay period, a student
// loan, a Postgraduate Loan and a pension, input checks, the share link and Reset, the loading and
// error states of the rules chunk, the network check, axe and the narrow layout. Expected figures
// are worked out by hand from the 2026 to 2027 rules the page cites (allowance £12,570; 20% to
// £50,270, then 40%; Scotland 19/20/21/42% bands; NI 8% from £12,570 to £50,270, then 2%; Plan 2
// 9% above £29,385; Postgraduate Loan 6% above £21,000), independent of src/lib.
const PAGE = "/uk-take-home-pay-calculator/";
const RULES_CHUNK = /\/_astro\/uk-loaded\.[\w-]+\.js$/;

const pay = (page: Page) => page.getByRole("spinbutton", { name: "Gross pay", exact: true });
const pension = (page: Page) => page.getByRole("spinbutton", { name: /pension contribution/ });
const region = (page: Page) => page.getByLabel("Where you live", { exact: true });
const loan = (page: Page) => page.getByLabel("Student loan", { exact: true });
const method = (page: Page) => page.getByLabel("How your pension is taken", { exact: true });
const postgraduate = (page: Page) =>
  page.getByRole("checkbox", { name: "I'm also repaying a Postgraduate Loan" });
const per = (page: Page, name: "Year" | "Month" | "Week") =>
  page.getByRole("radio", { name, exact: true });
/** A breakdown row's yearly, monthly and weekly cells. */
const row = (page: Page, key: string) => page.locator(`[data-row="${key}"] td`);

test("server-renders the worked example in pounds: £40,000 a year leaves £32,319.60", async ({
  request,
}) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/data-result="year"[^>]*>£32,319\.60</);
  expect(html).toMatch(/data-result="month"[^>]*>£2,693\.29</);
  expect(html).toMatch(/data-result="week"[^>]*>£621\.53</);
  expect(html).toMatch(/<option value="england-ni" selected/);
  expect(html).toMatch(/<input[^>]*type="number" value="40000"/);
  // The worked example states the same figures.
  const example = html.slice(html.indexOf("Worked example"));
  expect(example).toContain("£40,000.00");
  expect(example).toContain("£5,486.00");
  expect(example).toContain("£2,194.40");
  expect(example).toContain("£32,319.60");
  expect(html).toContain("Tax year 2026 to 2027: 6 April 2026 to 5 April 2027.");
  // Pounds only, whatever the visitor's locale: no other currency anywhere on the page.
  const text = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  expect(text).not.toMatch(/[$€]\s?\d|US\$|\bUSD\b|\bEUR\b/);
  expect(text).toContain("£");
});

test("shows the page: sections, worked example, sources, notice and the default result", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page).toHaveTitle("UK Take-Home Pay Calculator: Salary After Tax and NI");
  await expect(
    page.getByRole("heading", { level: 1, name: "UK Take-Home Pay Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How to use the calculator",
    "How it works",
    "Limits",
    "Sources",
    "Your numbers stay on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(pay(page)).toHaveValue("40000");
  await expect(per(page, "Year")).toBeChecked();
  await expect(region(page)).toHaveValue("england-ni");
  await expect(loan(page)).toHaveValue("none");
  await expect(postgraduate(page)).not.toBeChecked();
  await expect(row(page, "gross")).toHaveText(["£40,000.00", "£3,333.33", "£769.23"]);
  await expect(row(page, "incomeTax")).toHaveText(["£5,486.00", "£457.17", "£105.50"]);
  await expect(row(page, "nationalInsurance")).toHaveText(["£2,194.40", "£182.87", "£42.20"]);
  await expect(row(page, "takeHome")).toHaveText(["£32,319.60", "£2,693.29", "£621.53"]);
  await expect(page.locator("[data-row]")).toHaveCount(4);
  // The tax year and every source, with the day it was read, next to the result.
  await expect(result(page, "tax-year")).toHaveText(
    "Tax year 2026 to 2027: 6 April 2026 to 5 April 2027.",
  );
  const sources = result(page, "source").getByRole("link");
  await expect(sources).toHaveCount(9);
  for (const href of await sources.evaluateAll((links) =>
    links.map((link) => (link as HTMLAnchorElement).href),
  ))
    expect(href).toMatch(/^https:\/\/www\.gov\.uk\//);
  await expect(result(page, "source")).toContainText(
    "Rates and thresholds for employers 2026 to 2027 (HM Revenue & Customs (GOV.UK), checked ",
  );
  // UK dates written the British way, day first.
  await expect(result(page, "source").first()).toContainText(/checked \d{1,2} [A-Z][a-z]+ \d{4}\)/);
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);
  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("updates as you type: band edges, Scotland and the pay period", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  // £50,270: 37,700 × 20% = 7,540 of tax and 37,700 × 8% = 3,016 of NI.
  await pay(page).fill("50270");
  await expect(row(page, "incomeTax").first()).toHaveText("£7,540.00");
  await expect(row(page, "nationalInsurance").first()).toHaveText("£3,016.00");
  await expect(result(page, "year")).toHaveText("£39,714.00");
  // Scotland, £40,000: 3,967 × 19% + 12,989 × 20% + 10,474 × 21% = 5,551.07; NI unchanged.
  await pay(page).fill("40000");
  await region(page).selectOption("scotland");
  await expect(row(page, "incomeTax").first()).toHaveText("£5,551.07");
  await expect(row(page, "nationalInsurance").first()).toHaveText("£2,194.40");
  await expect(result(page, "year")).toHaveText("£32,254.53");
  // £3,000 a month is £36,000 a year; the monthly figure becomes the headline.
  // Tax 23,430 × 20% = 4,686.
  await region(page).selectOption("england-ni");
  await per(page, "Month").check();
  await pay(page).fill("3000");
  await expect(row(page, "gross")).toHaveText(["£36,000.00", "£3,000.00", "£692.31"]);
  await expect(row(page, "incomeTax").first()).toHaveText("£4,686.00");
  await expect(page.locator(".item.primary [data-result]")).toHaveAttribute("data-result", "month");
  expect(problems).toEqual([]);
});

test("adds a student loan, a Postgraduate Loan and a pension to the breakdown", async ({
  page,
}) => {
  await openTool(page, PAGE, "");
  await loan(page).selectOption("plan-2");
  await postgraduate(page).check();
  await pension(page).fill("5");
  // Plan 2: 10,615 × 9% = 955.35, £955. Postgraduate: 19,000 × 6% = 1,140. Pension 2,000 before
  // tax: taxable 25,430 × 20% = 5,086. 40,000 − 5,086 − 2,194.40 − 955 − 1,140 − 2,000.
  await expect(row(page, "studentLoan").first()).toHaveText("£955.00");
  await expect(page.locator('[data-row="studentLoan"] th')).toHaveText("Student loan (Plan 2)");
  await expect(row(page, "postgraduateLoan").first()).toHaveText("£1,140.00");
  await expect(row(page, "pension").first()).toHaveText("£2,000.00");
  await expect(row(page, "incomeTax").first()).toHaveText("£5,086.00");
  await expect(result(page, "year")).toHaveText("£28,624.60");
  // Relief at source: 1,600 from pay after tax, 400 claimed by the scheme; tax back to 5,486.
  await method(page).selectOption("relief-at-source");
  await expect(row(page, "pension").first()).toHaveText("£1,600.00");
  await expect(row(page, "incomeTax").first()).toHaveText("£5,486.00");
  await expect(result(page, "note-pension")).toContainText("£400.00 of tax relief at 20%");
});

test("validates the pay and the pension contribution", async ({ page }) => {
  await openTool(page, PAGE, "");
  await pay(page).fill("");
  await expect(pay(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "year")).toHaveCount(0);
  await pay(page).fill("40000");
  await pension(page).fill("100");
  await expect(page.getByText("Your deductions would be more than your pay.")).toBeVisible();
  await expect(result(page, "year")).toHaveCount(0);
  await pension(page).fill("101");
  await expect(page.getByText("Enter a percentage from 0 to 100.")).toBeVisible();
  await pension(page).fill("");
  await expect(result(page, "year")).toHaveText("£32,319.60");
  await expect(page.locator("main")).not.toContainText("NaN");
});

test("the share link restores every input, and Reset clears it", async ({ page }) => {
  await openTool(page, PAGE, "");
  await region(page).selectOption("wales");
  await loan(page).selectOption("plan-1");
  await pay(page).fill("30000");
  await expect.poll(() => fragment(page)).toEqual({ v: "1", p: "30000", r: "wales", s: "plan-1" });
  // Plan 1: 3,100 × 9% = 279. Tax 17,430 × 20% = 3,486. NI 17,430 × 8% = 1,394.40.
  await expect(result(page, "year")).toHaveText("£24,840.60");

  const other = await page.context().newPage();
  await other.goto(`${PAGE}#v=1&p=30000&r=wales&s=plan-1`);
  await waitForIsland(other);
  await expect(region(other)).toHaveValue("wales");
  await expect(loan(other)).toHaveValue("plan-1");
  await expect(result(other, "year")).toHaveText("£24,840.60");
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(pay(page)).toHaveValue("40000");
  await expect(region(page)).toHaveValue("england-ni");
  await expect(result(page, "year")).toHaveText("£32,319.60");
  await expect.poll(() => new URL(page.url()).hash).toBe("");
});

test("shows a loading state while the rules load and an error when they fail", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(RULES_CHUNK, async (route) => {
    await held;
    await route.continue();
  });
  await openTool(page, PAGE, "#v=1&p=30000");
  await expect(result(page, "status")).toHaveText("Loading the tax rules…");
  await expect(page.locator("section.results")).toHaveAttribute("aria-busy", "true");
  release();
  // 30,000: tax 3,486, NI 1,394.40.
  await expect(result(page, "year")).toHaveText("£25,119.60");
  await expect(page.locator("section.results")).toHaveAttribute("aria-busy", "false");

  const failing = await page.context().newPage();
  await failing.route(RULES_CHUNK, (route) => route.abort());
  await openTool(failing, PAGE, "#v=1&p=30000");
  await expect(result(failing, "status")).toHaveText(
    "The tax rules could not be loaded. Check your connection and reload the page.",
  );
  // The defaults' result came with the page, so it still shows without the chunk.
  await pay(failing).fill("40000");
  await expect(result(failing, "year")).toHaveText("£32,319.60");
  await expect(failing.locator("main")).not.toContainText("NaN");
  await failing.close();
});

test("makes no request carrying user data; the rules chunk is a plain static file", async ({
  page,
}) => {
  const chunk = page.waitForRequest(RULES_CHUNK);
  await openTool(page, PAGE, "#v=1&p=43210.98");
  const request = await chunk;
  const url = new URL(request.url());
  expect(request.method()).toBe("GET");
  expect(url.origin).toBe(new URL(page.url()).origin);
  expect(url.search).toBe("");
  expect(request.postData()).toBeNull();
  expect(request.url()).not.toContain("43210");
  await expectNoUserDataRequests(page, async () => {
    await pay(page).fill("87654.32");
    await region(page).selectOption("scotland");
    await pension(page).fill("4");
    await expect(result(page, "year")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "#v=1&p=1000000000&s=plan-2&g=1&c=5&m=relief-at-source");
});
