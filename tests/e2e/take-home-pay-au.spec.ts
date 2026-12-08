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

// The Australian take-home pay calculator's built page: the server-rendered default (the worked
// example) in Australian dollars only, written A$, with its own canonical and no hreflang; live
// results once the rules load, the low income tax offset, the pay period, a study loan and a
// salary sacrifice, input checks, the share link and Reset, the loading and error states of the
// rules chunk, the network check, axe and the narrow layout. Expected figures are worked out by
// hand from the 2026–27 rules the page cites (tax-free threshold $18,200; 15% to $45,000, then
// $4,020 + 30% to $135,000, then $31,020 + 37%; Medicare levy 2%; low income tax offset $700 to
// $37,500, then 5c a dollar, $325 at $45,000; study loans 15% over $69,528), independent of src/lib.
const PAGE = "/au-take-home-pay-calculator/";
const RULES_CHUNK = /\/_astro\/au-loaded\.[\w-]+\.js$/;

const pay = (page: Page) => page.getByRole("spinbutton", { name: "Gross pay", exact: true });
const sacrifice = (page: Page) =>
  page.getByRole("spinbutton", { name: "Salary sacrifice to super (optional)" });
const loan = (page: Page) =>
  page.getByRole("checkbox", {
    name: "I'm repaying a HELP loan, such as HECS-HELP, or another study and training loan",
  });
const per = (page: Page, name: "Year" | "Month" | "Fortnight" | "Week") =>
  page.getByRole("radio", { name, exact: true });
/** A breakdown row's yearly, monthly, fortnightly and weekly cells. */
const row = (page: Page, key: string) => page.locator(`[data-row="${key}"] td`);

/** Pound, euro or US dollar amounts, or a dollar amount not written A$. */
const OTHER_CURRENCY = /[£€]\s?\d|US\$|\bUSD\b|\bEUR\b|\bGBP\b|(?<!A)\$\s?\d/;

test("server-renders the worked example in A$: $80,000 a year leaves A$63,880.00", async ({
  request,
}) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/data-result="year"[^>]*>A\$63,880\.00</);
  expect(html).toMatch(/data-result="month"[^>]*>A\$5,323\.34</);
  expect(html).toMatch(/data-result="fortnight"[^>]*>A\$2,456\.92</);
  expect(html).toMatch(/data-result="week"[^>]*>A\$1,228\.46</);
  expect(html).toMatch(/<input[^>]*type="number" value="80000"/);
  expect(html).toMatch(/type="radio"[^>]*value="year" checked/);
  // The worked example states the same figures.
  const example = html.slice(html.indexOf("Worked example"));
  expect(example).toContain("A$80,000");
  expect(example).toContain("A$14,520.00");
  expect(example).toContain("A$1,600.00");
  expect(example).toContain("A$63,880.00");
  expect(example).toContain("A$9,600.00");
  expect(html).toContain("Income year 2026–27: 1 July 2026 to 30 June 2027.");
  // Its own canonical, and no alternate language or country versions.
  expect(html).toContain(
    '<link rel="canonical" href="https://tools.avelqor.com/au-take-home-pay-calculator/">',
  );
  expect(html).not.toMatch(/<link[^>]*rel="alternate"[^>]*hreflang/);
  // Australian dollars only, whatever the visitor's locale: no other currency on the page.
  const text = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  expect(text).not.toMatch(OTHER_CURRENCY);
  expect(text).toContain("A$");
});

test("shows the page: sections, worked example, sources, notice and the default result", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page).toHaveTitle("Australia Take-Home Pay Calculator: Salary After Tax");
  await expect(
    page.getByRole("heading", { level: 1, name: "Australia Take-Home Pay Calculator" }),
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
  await expect(pay(page)).toHaveValue("80000");
  await expect(per(page, "Year")).toBeChecked();
  await expect(sacrifice(page)).toHaveValue("0");
  await expect(loan(page)).not.toBeChecked();
  await expect(row(page, "gross")).toHaveText([
    "A$80,000.00",
    "A$6,666.67",
    "A$3,076.92",
    "A$1,538.46",
  ]);
  await expect(row(page, "incomeTax")).toHaveText([
    "A$14,520.00",
    "A$1,210.00",
    "A$558.46",
    "A$279.23",
  ]);
  await expect(row(page, "medicareLevy")).toHaveText([
    "A$1,600.00",
    "A$133.33",
    "A$61.54",
    "A$30.77",
  ]);
  await expect(row(page, "takeHome")).toHaveText([
    "A$63,880.00",
    "A$5,323.34",
    "A$2,456.92",
    "A$1,228.46",
  ]);
  await expect(page.locator("[data-row]")).toHaveCount(4);
  await expect(result(page, "note-super")).toContainText("A$9,600.00 a year of super guarantee");
  // The income year and every source, with the day it was read, next to the result.
  await expect(result(page, "income-year")).toHaveText(
    "Income year 2026–27: 1 July 2026 to 30 June 2027.",
  );
  const sources = result(page, "source").getByRole("link");
  await expect(sources).toHaveCount(16);
  for (const href of await sources.evaluateAll((links) =>
    links.map((link) => (link as HTMLAnchorElement).href),
  ))
    expect(href).toMatch(/^https:\/\/www\.ato\.gov\.au\//);
  await expect(result(page, "source").first()).toContainText(
    /\(Australian Taxation Office, checked \d{1,2} [A-Z][a-z]+ \d{4}\)/,
  );
  await expect(page.getByText("They are not financial or tax advice.")).toBeVisible();
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);
  expect(await page.locator("main").innerText()).not.toMatch(OTHER_CURRENCY);
  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("updates as you type: the offset, a band edge and a fortnightly pay", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  // $45,000: 26,800 × 15% = 4,020, less a $325 offset = 3,695; levy 900.
  await pay(page).fill("45000");
  await expect(row(page, "incomeTax").first()).toHaveText("A$3,695.00");
  await expect(row(page, "medicareLevy").first()).toHaveText("A$900.00");
  await expect(result(page, "year")).toHaveText("A$40,405.00");
  await expect(result(page, "note-tax")).toContainText("less a low income tax offset of A$325.00");
  // $135,000: 4,020 + 90,000 × 30% = 31,020; levy 2,700.
  await pay(page).fill("135000");
  await expect(row(page, "incomeTax").first()).toHaveText("A$31,020.00");
  await expect(result(page, "year")).toHaveText("A$101,280.00");
  // $3,000 a fortnight is $78,000 a year: tax 4,020 + 33,000 × 30% = 13,920, levy 1,560. The
  // fortnightly figure becomes the headline: 3,000 − 535.38 − 60.00.
  await per(page, "Fortnight").check();
  await pay(page).fill("3000");
  await expect(row(page, "gross")).toHaveText([
    "A$78,000.00",
    "A$6,500.00",
    "A$3,000.00",
    "A$1,500.00",
  ]);
  await expect(row(page, "incomeTax").first()).toHaveText("A$13,920.00");
  await expect(result(page, "fortnight")).toHaveText("A$2,404.62");
  await expect(page.locator(".item.primary [data-result]")).toHaveAttribute(
    "data-result",
    "fortnight",
  );
  expect(problems).toEqual([]);
});

test("adds a study loan and a salary sacrifice to the breakdown", async ({ page }) => {
  await openTool(page, PAGE, "");
  // $80,000 of repayment income: 10,472 × 15% = 1,570.80.
  await loan(page).check();
  await expect(row(page, "studyLoan").first()).toHaveText("A$1,570.80");
  await expect(result(page, "year")).toHaveText("A$62,309.20");
  // $5,000 sacrificed: taxable 75,000, tax 4,020 + 30,000 × 30% = 13,020, levy 1,500; the loan
  // repayment stays on 80,000 of repayment income.
  await sacrifice(page).fill("5000");
  await expect(row(page, "salarySacrifice").first()).toHaveText("A$5,000.00");
  await expect(row(page, "incomeTax").first()).toHaveText("A$13,020.00");
  await expect(row(page, "medicareLevy").first()).toHaveText("A$1,500.00");
  await expect(row(page, "studyLoan").first()).toHaveText("A$1,570.80");
  await expect(result(page, "year")).toHaveText("A$58,909.20");
  await expect(result(page, "note-sacrifice")).toContainText("A$75,000.00");
});

test("validates the pay and the salary sacrifice", async ({ page }) => {
  await openTool(page, PAGE, "");
  await pay(page).fill("");
  await expect(pay(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "year")).toHaveCount(0);
  await pay(page).fill("80000");
  await sacrifice(page).fill("90000");
  await expect(
    page.getByText("Enter a salary sacrifice up to the amount of your pay."),
  ).toBeVisible();
  await expect(result(page, "year")).toHaveCount(0);
  // All of it sacrificed with a study loan: the repayment is more than what is left.
  await sacrifice(page).fill("80000");
  await loan(page).check();
  await expect(page.getByText("Your deductions would be more than your pay.")).toBeVisible();
  await expect(result(page, "year")).toHaveCount(0);
  await sacrifice(page).fill("");
  await loan(page).uncheck();
  await expect(result(page, "year")).toHaveText("A$63,880.00");
  await expect(page.locator("main")).not.toContainText("NaN");
});

test("the share link restores every input, and Reset clears it", async ({ page }) => {
  await openTool(page, PAGE, "");
  await loan(page).check();
  await pay(page).fill("90000");
  await expect.poll(() => fragment(page)).toEqual({ v: "1", p: "90000", l: "1" });
  // Tax 4,020 + 45,000 × 30% = 17,520; levy 1,800; loan 20,472 × 15% = 3,070.80.
  await expect(result(page, "year")).toHaveText("A$67,609.20");

  const other = await page.context().newPage();
  await other.goto(`${PAGE}#v=1&p=90000&l=1`);
  await waitForIsland(other);
  await expect(loan(other)).toBeChecked();
  await expect(result(other, "year")).toHaveText("A$67,609.20");
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(pay(page)).toHaveValue("80000");
  await expect(loan(page)).not.toBeChecked();
  await expect(result(page, "year")).toHaveText("A$63,880.00");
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
  // $30,000: tax 11,800 × 15% = 1,770, less the $700 offset; levy 600.
  await expect(result(page, "year")).toHaveText("A$28,330.00");
  await expect(result(page, "note-medicare")).toContainText("A$28,011.00");
  await expect(page.locator("section.results")).toHaveAttribute("aria-busy", "false");

  const failing = await page.context().newPage();
  await failing.route(RULES_CHUNK, (route) => route.abort());
  await openTool(failing, PAGE, "#v=1&p=30000");
  await expect(result(failing, "status")).toHaveText(
    "The tax rules could not be loaded. Check your connection and reload the page.",
  );
  // The defaults' result came with the page, so it still shows without the chunk.
  await pay(failing).fill("80000");
  await expect(result(failing, "year")).toHaveText("A$63,880.00");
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
    await sacrifice(page).fill("1234.56");
    await loan(page).check();
    await expect(result(page, "year")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test.describe("in an Australian English browser", () => {
  test.use({ locale: "en-AU" });

  test("still writes A$, the same as the server render, with no flash", async ({ page }) => {
    await openTool(page, PAGE, "");
    await expect(result(page, "year")).toHaveText("A$63,880.00");
    // One dollar more: 30c of tax and 2c of levy on it.
    await pay(page).fill("80001");
    await expect(result(page, "year")).toHaveText("A$63,880.68");
    expect(await page.locator("main").innerText()).not.toMatch(OTHER_CURRENCY);
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "#v=1&p=1000000000&f=fortnight&l=1&s=5000");
});
