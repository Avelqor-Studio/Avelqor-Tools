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

// The inflation calculator's built page: the default result from the page's own values,
// one happy path per currency on months the browser loads with the CPI dataset, going back in
// time, the USD gap month and an out-of-range month rejected (never replaced), the loading and
// error states of the dataset chunk, the keyboard, the share link, the network check, axe and the
// narrow layout. Expected values are written out here from the stored index values and the
// formula value = amount × I(to) / I(from), rounded half up, independent of src/lib.
const PAGE = "/inflation-calculator/";
const USD = "#v=1&c=USD";
const CPI_CHUNK = /\/_astro\/cpi\.[\w-]+\.js$/;

const amount = (page: Page) => page.getByRole("spinbutton", { name: /^Amount/ });
const currency = (page: Page) => page.getByLabel("Currency", { exact: true });
const group = (page: Page, name: "From" | "To") => page.getByRole("group", { name, exact: true });
const month = (page: Page, name: "From" | "To") =>
  group(page, name).getByLabel("Month", { exact: true });
const year = (page: Page, name: "From" | "To") =>
  group(page, name).getByLabel("Year", { exact: true });

async function choose(page: Page, name: "From" | "To", period: string): Promise<void> {
  await year(page, name).selectOption(period.slice(0, 4));
  await month(page, name).selectOption(period.slice(5, 7));
}

/** `cents × num / den` rounded half up, in whole cents (all values positive). */
const halfUp = (cents: number, num: number, den: number) =>
  Math.floor((2 * cents * num + den) / (2 * den));

const format = (code: string, cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(cents / 100);

test("shows the page: sections, worked example, sources, notice and the default result", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Inflation Calculator: What Money Was Worth Then and Now");
  await expect(page.getByRole("heading", { level: 1, name: "Inflation Calculator" })).toBeVisible();
  for (const name of [
    "How to use the calculator",
    "How it works",
    "How to calculate inflation from the CPI",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // Defaults are the worked example: 100 from January 2000 to October 2026 (CPI-U 168.8 → 337.511).
  const cents = halfUp(10_000, 337_511, 168_800);
  expect(cents).toBe(19_995);
  await expect(amount(page)).toHaveValue("100");
  await expect(result(page, "value")).toHaveText(format("USD", cents));
  await expect(result(page, "change")).toHaveText("+99.95%");
  await expect(result(page, "annual")).toHaveText("2.62%");
  await expect(page.locator("main")).toContainText(
    `had the same buying power as ${format("USD", cents)} in October 2026`,
  );
  await expect(result(page, "through")).toHaveText(
    "USD data through October 2026. Source: U.S. Bureau of Labor Statistics, CPI-U (series CUUR0000SA0)",
  );
  // The attribution block, with Eurostat's derived-data note and the OGL statement.
  const sources = page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]");
  await expect(sources).toContainText("Source: Eurostat, HICP (dataset PRC_HICP_MINR)");
  await expect(sources).toContainText("The results on this page are calculated from Eurostat");
  await expect(sources).toContainText(
    "Contains public sector information licensed under the Open Government Licence v3.0.",
  );
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("works out each currency on its own index, after the dataset loads", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  // USD: January 1929 → January 1933, CPI-U 17.1 → 12.9: prices fell.
  await choose(page, "From", "1929-01");
  await choose(page, "To", "1933-01");
  await expect(result(page, "value")).toHaveText(format("USD", halfUp(10_000, 129, 171)));
  await expect(result(page, "change")).toHaveText("-24.56%");
  await expect(result(page, "annual")).toHaveText("-6.80%");

  // EUR: 6.89 from January 1996 to September 2025, HICP 55.12 → 100.52: an exact tie, half up.
  await currency(page).selectOption("EUR");
  await amount(page).fill("6.89");
  await choose(page, "From", "1996-01");
  await choose(page, "To", "2025-09");
  const euroCents = halfUp(689, 10_052, 5_512);
  expect(euroCents).toBe(1257);
  await expect(result(page, "value")).toHaveText(format("EUR", euroCents));
  await expect(result(page, "through")).toContainText("EUR data through October 2026.");
  await expect(result(page, "euro")).toContainText("The euro started in January 1999");

  // GBP: 250.55 from January to October 2026, CPI 139.5 → 144.9: no yearly rate under 12 months.
  await currency(page).selectOption("GBP");
  await amount(page).fill("250.55");
  await choose(page, "From", "2026-01");
  await choose(page, "To", "2026-10");
  await expect(result(page, "value")).toHaveText(format("GBP", halfUp(25_055, 1449, 1395)));
  await expect(result(page, "change")).toHaveText("+3.87%");
  await expect(result(page, "annual")).toHaveCount(0);
  await expect(result(page, "euro")).toHaveCount(0);
  await expect(result(page, "through")).toContainText(
    "GBP data through October 2026. Source: Office for National Statistics",
  );
  await expect(result(page, "gbp")).toHaveCount(0);

  // Before the UK CPI started, the pound result notes the ONS historical estimates.
  await choose(page, "From", "1990-01");
  await expect(result(page, "gbp")).toContainText(
    "The UK consumer price index started in January 1996",
  );
  await expect(result(page, "euro")).toHaveCount(0);
  await choose(page, "From", "1996-01");
  await expect(result(page, "gbp")).toHaveCount(0);
  await currency(page).selectOption("USD");
  await choose(page, "From", "1990-01");
  await expect(result(page, "value")).toBeVisible();
  await expect(result(page, "gbp")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("goes back in time: a To month before the From month", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await choose(page, "From", "2026-10");
  await choose(page, "To", "2000-01");
  await expect(result(page, "value")).toHaveText(format("USD", halfUp(10_000, 168_800, 337_511)));
  await expect(result(page, "change")).toHaveText("-49.99%");
  await expect(result(page, "annual")).toHaveText("2.62%");
  await expect(page.getByText("From October 2026 to January 2000.")).toBeVisible();
  await expect(result(page, "message")).toHaveText(
    "$100.00 in October 2026 had the same buying power as $50.01 in January 2000.",
  );
});

test("rejects the USD gap month and months outside the series, never a neighbor", async ({
  page,
}) => {
  // The gap from a link: kept, reported, no result.
  await openTool(page, PAGE, "#v=1&c=USD&t=2025-10");
  await expect(year(page, "To")).toHaveValue("2025");
  await expect(month(page, "To")).toHaveValue("10");
  await expect(
    page.getByText(
      "There is no index value for October 2025 (BLS: Data unavailable due to the 2025 lapse in appropriations). Choose another month.",
    ),
  ).toBeVisible();
  await expect(month(page, "To")).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "value")).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();
  // It can't be chosen: the option is disabled; its neighbors are not.
  await expect(month(page, "To").locator('option[value="10"]')).toBeDisabled();
  await expect(month(page, "To").locator('option[value="09"]')).toBeEnabled();
  await month(page, "To").selectOption("11");
  await expect(result(page, "value")).toBeVisible();

  // Before the euro area index starts: reported on the field, from a link and after a switch.
  await page.goto(`${PAGE}#v=1&c=EUR&f=1990-01`);
  await waitForIsland(page);
  await expect(year(page, "From")).toHaveValue("1990");
  // The year is what is out of range, so its select is invalid too; the message is on the month.
  await expect(year(page, "From")).toHaveAttribute("aria-invalid", "true");
  await expect(year(page, "To")).not.toHaveAttribute("aria-invalid");
  await expect(
    page.getByText(
      "EUR data runs from January 1996 to October 2026. Choose a month in that range.",
    ),
  ).toBeVisible();
  await currency(page).selectOption("USD");
  await expect(result(page, "value")).toBeVisible();
  await expect(year(page, "From").locator('option[value="1990"]')).toBeEnabled();
  await expect(year(page, "From")).not.toHaveAttribute("aria-invalid");
  // GBP's series starts in January 1988, so 1990 is in range there.
  await currency(page).selectOption("GBP");
  await expect(result(page, "value")).toBeVisible();

  // After the last month.
  await page.goto(`${PAGE}#v=1&c=USD&t=2026-12`);
  await waitForIsland(page);
  await expect(page.getByText("USD data runs from January 1913 to October 2026.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
});

test("validates the amount", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await amount(page).fill("-5");
  await expect(page.getByText("Enter an amount from 0.01 to 1,000,000,000.")).toBeVisible();
  await amount(page).fill("10.555");
  await expect(page.getByText("Use at most 2 decimal places.")).toBeVisible();
  await amount(page).fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await expect(amount(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "value")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("NaN");
});

test("works with the keyboard and announces the result", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await amount(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("50");
  await page.keyboard.press("Tab");
  await expect(currency(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(month(page, "From")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(year(page, "From")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(month(page, "To")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(year(page, "To")).toBeFocused();
  const cents = halfUp(5_000, 337_511, 168_800);
  await expect(result(page, "value")).toHaveText(format("USD", cents));
  await expect(page.locator("[data-announcer]")).toHaveText(
    `Value in October 2026: ${format("USD", cents)}.`,
  );
});

test("the share link restores every input; Reset clears it", async ({ page }) => {
  // Fake timers that still run in real time, so the fragment's sync delay can be run past on
  // demand below instead of waited out.
  await page.clock.install();
  await openTool(page, PAGE, USD);
  await currency(page).selectOption("GBP");
  await amount(page).fill("250.55");
  await choose(page, "From", "2026-01");
  await expect
    .poll(() => fragment(page))
    .toEqual({
      v: "1",
      a: "250.55",
      c: "GBP",
      f: "2026-01",
      // Always written, so the link keeps its result when the default To month moves.
      t: "2026-10",
    });
  const shown = await result(page, "value").textContent();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(currency(other)).toHaveValue("GBP");
  await expect(amount(other)).toHaveValue("250.55");
  await expect(year(other, "From")).toHaveValue("2026");
  await expect(month(other, "From")).toHaveValue("01");
  await expect(result(other, "value")).toHaveText(shown ?? "");
  await other.close();

  // A malformed month is replaced with the default, and the page says so.
  await page.goto(`${PAGE}#v=1&c=USD&f=2000-13`);
  await waitForIsland(page);
  await expect(page.getByText("Some values in the link were not valid.")).toBeVisible();
  await expect(month(page, "From")).toHaveValue("01");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(amount(page)).toHaveValue("100");
  expect(new URL(page.url()).hash).toBe("");
  // The default results are not written back: the fragment stays empty past the debounce
  // (120 ms) and the fragment sync delay (300 ms).
  await page.clock.runFor(1000);
  expect(new URL(page.url()).hash).toBe("");
});

test("shows a loading state while the dataset loads and an error when it fails", async ({
  page,
}) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(CPI_CHUNK, async (route) => {
    await held;
    await route.continue();
  });
  await openTool(page, PAGE, USD);
  // The default months come with the page, so their result shows at once.
  await expect(result(page, "value")).toBeVisible();
  await choose(page, "From", "1990-01");
  await expect(result(page, "status")).toHaveText("Loading the price index data…");
  await expect(page.locator("section.results")).toHaveAttribute("aria-busy", "true");
  release();
  await expect(result(page, "value")).toBeVisible();

  const failing = await page.context().newPage();
  await failing.route(CPI_CHUNK, (route) => route.abort());
  await openTool(failing, PAGE, "#v=1&c=USD&f=1990-01");
  await expect(result(failing, "status")).toHaveText(
    "The price index data could not be loaded. Check your connection and reload the page.",
  );
  await expect(failing.locator("main")).not.toContainText("NaN");
  await failing.close();
});

test("makes no request carrying user data; the CPI chunk is a plain static file", async ({
  page,
}) => {
  const chunk = page.waitForRequest(CPI_CHUNK);
  await openTool(page, PAGE, "#v=1&a=4321.09&c=EUR");
  const request = await chunk;
  const url = new URL(request.url());
  expect(request.method()).toBe("GET");
  expect(url.origin).toBe(new URL(page.url()).origin);
  expect(url.search).toBe("");
  expect(url.hash).toBe("");
  expect(request.postData()).toBeNull();
  expect(request.url()).not.toContain("4321");
  await expectNoUserDataRequests(page, async () => {
    await amount(page).fill("98765.43");
    await choose(page, "From", "1999-02");
    await expect(result(page, "value")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});
