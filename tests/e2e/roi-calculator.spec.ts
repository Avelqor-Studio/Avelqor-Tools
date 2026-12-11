import type { Locator, Page } from "@playwright/test";
import {
  arabicStrings,
  expectArabicPage,
  expectPaintedLeftToRight,
  expectServerCurrencySar,
  expectToolCards,
  FSI,
  hintLineCounts,
  labelStart,
  PDI,
  sar,
} from "./helpers/arabic";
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

// The ROI calculator's built page: the gain, the ROI and the annualized ROI, a loss, an
// amount invested of 0, the annualized ROI hidden under 12 months, validation, the keyboard, 0-
// and 3-decimal currencies, the share link with every input, the network check, axe and the
// narrow layout. Expected values are written out here from the formulas, independent of src/lib:
// ROI = (returned − invested) / invested; annualized = (returned / invested)^(12 / months) − 1.
const PAGE = "/roi-calculator/";
const USD = "#v=1&c=USD";

const field = (page: Page, name: string) =>
  page.getByRole("spinbutton", { name: new RegExp(`^${name}`) });
const invested = (page: Page) => field(page, "Amount invested");
const returned = (page: Page) => field(page, "Amount returned");
const years = (page: Page) => field(page, "Years held");
const months = (page: Page) => field(page, "Extra months");
const currency = (page: Page) => page.getByLabel("Currency", { exact: true });

const pct = new Intl.NumberFormat("en-US", {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 2,
});
/** Half up to 2 decimals on a positive value, as the page rounds. */
const annualized = (ratio: number, span: number) =>
  pct.format(Math.round((ratio ** (12 / span) - 1) * 10_000) / 100);

test("shows the ROI page: sections, computed figures, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("ROI Calculator: Return on Investment, Total and Per Year");
  await expect(page.getByRole("heading", { level: 1, name: "ROI Calculator" })).toBeVisible();
  for (const name of [
    "How it works",
    "The formulas",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The worked example, computed at build time: 13,500 / 10,000 − 1 = 35 %.
  await expect(page.locator("main")).toContainText("an ROI of 35%");

  // Defaults: the worked example, 10,000 to 13,500 over 3 years.
  await expect(years(page)).toHaveValue("3");
  await expect(months(page)).not.toHaveAttribute("required");
  await expect(result(page, "roi")).toHaveText("35%");
  await expect(result(page, "gain")).toHaveText("$3,500.00");
  await expect(result(page, "annual")).toHaveText(annualized(1.35, 36));
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("opens in USD in its server HTML, the worked example's currency", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/<option value="USD" selected[^>]*>/);
  expect(html).not.toMatch(/<option value="(?!USD")[A-Z]{3}" selected/);
  expect(html).toContain('data-result="gain">$3,500.00<');
  const example = html.match(/data-section="worked-example"(.*?)<\/section>/s)?.[1] ?? "";
  expect(example).toContain("$3,500.00");
  expect(html).not.toContain("€");
});

test("shows a loss, hides the annualized ROI under 12 months and rejects 0 invested", async ({
  page,
}) => {
  const problems = await openTool(page, PAGE, USD);
  // A loss: 10,000 to 8,000 over 2 years is −20 %, (0.8)^(1/2) − 1 = −10.56 % a year.
  await returned(page).fill("8000");
  await years(page).fill("2");
  await expect(result(page, "message")).toHaveText(
    "You got back less than you put in, so this investment made a loss.",
  );
  await expect(page.locator(".item", { has: result(page, "gain") }).locator("dt")).toHaveText(
    "Loss",
  );
  await expect(result(page, "gain")).toHaveText("$2,000.00");
  await expect(result(page, "roi")).toHaveText("-20%");
  await expect(result(page, "annual")).toHaveText("-10.56%");
  // The headline figure, then the loss sentence.
  await expect(page.locator("[data-announcer]")).toHaveText(
    "ROI: -20%. You got back less than you put in, so this investment made a loss.",
  );

  // 11 months: no yearly figure, and a note says why; 12 months: shown.
  await returned(page).fill("11000");
  await years(page).fill("0");
  await months(page).fill("11");
  await expect(result(page, "roi")).toHaveText("10%");
  await expect(result(page, "annual")).toHaveText("Not shown");
  await expect(page.getByText("Shown for 12 months or more.", { exact: false })).toBeVisible();
  await years(page).fill("1");
  await months(page).fill("0");
  await expect(result(page, "annual")).toHaveText("10%");

  // Nothing invested: ROI is not defined.
  await invested(page).fill("0");
  await expect(
    page.getByText("Enter an amount above 0. ROI is not defined when nothing was invested."),
  ).toBeVisible();
  await expect(invested(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "roi")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await years(page).fill("2.5");
  await expect(page.getByText("Enter a whole number from 0 to 100.")).toBeVisible();
  await expect(years(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "roi")).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();
  await years(page).fill("3");
  await months(page).fill("12");
  await expect(page.getByText("Enter a whole number from 0 to 11.")).toBeVisible();
  await months(page).fill("");
  await returned(page).fill("-1");
  await expect(page.getByText("Enter a number from 0 to 1,000,000,000.")).toBeVisible();
  await returned(page).fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await returned(page).fill("13500");
  await expect(result(page, "roi")).toHaveText("35%");
});

test("works with the keyboard and announces the result", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await invested(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("2000");
  await page.keyboard.press("Tab");
  await expect(returned(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("2600");
  await page.keyboard.press("Tab");
  await expect(years(page)).toBeFocused();
  // 600 / 2,000 = 30 %.
  await expect(result(page, "roi")).toHaveText("30%");
  await expect(page.locator("[data-announcer]")).toHaveText("ROI: 30%.");
});

test("rounds to a currency's minor unit: JPY 0 decimals, KWD 3", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await currency(page).focus();
  await currency(page).selectOption("JPY");
  await invested(page).fill("150000");
  await returned(page).fill("172500");
  await expect(result(page, "gain")).toHaveText("¥22,500");
  await expect(result(page, "roi")).toHaveText("15%");
  await invested(page).fill("150000.5");
  await expect(page.getByText("Enter a whole number from 0 to 1,000,000,000.")).toBeVisible();

  await currency(page).selectOption("KWD");
  await invested(page).fill("8");
  await returned(page).fill("8.001");
  // 0.001 / 8 = 0.0125 % → 0.01 %; the gain to the fils.
  const kwd = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "KWD",
    minimumFractionDigits: 3,
  });
  await expect(result(page, "gain")).toHaveText(kwd.format(0.001));
  await expect(result(page, "roi")).toHaveText("0.01%");
});

test("the share link carries and restores every input", async ({ page }) => {
  await openTool(page, PAGE, USD);
  // One change: the link still carries every input, so a later default can't change it.
  await returned(page).fill("14000");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({ i: "10000", r: "14000", y: "3", c: "USD" });

  await invested(page).fill("1.234");
  await returned(page).fill("2.468");
  await years(page).fill("0");
  await months(page).fill("6");
  await currency(page).focus();
  await currency(page).selectOption("KWD");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({ i: "1.234", r: "2.468", y: "0", m: "6", c: "KWD" });

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(invested(other)).toHaveValue("1.234");
  await expect(returned(other)).toHaveValue("2.468");
  await expect(years(other)).toHaveValue("0");
  await expect(months(other)).toHaveValue("6");
  await expect(currency(other)).toHaveValue("KWD");
  await expect(result(other, "roi")).toHaveText("100%");
  await expect(result(other, "annual")).toHaveText("Not shown");
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(invested(page)).toHaveValue("10000");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await invested(page).fill("23456");
    await returned(page).fill("34567");
    await expect(result(page, "roi")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});

// --- The Arabic page -----------------------------------------------------------------
// /ar/roi-calculator/ in Arabic, right to left: the reviewed strings, SAR in the server HTML and
// the worked example, the hints within their two lines and the result labels inside their row,
// the negative figures painted minus first (Chromium and WebKit), and the related cards: compound
// interest and break-even in Arabic, investment and inflation on their English pages, marked.

const AR_PAGE = "/ar/roi-calculator/";
const AR_SAR = "#v=1&c=SAR";
const ar = arabicStrings("ui.roi.ar.json", "ui.ar.json");
const arAmount = (page: Page, key: string) =>
  page.getByRole("spinbutton", { name: labelStart(ar(key)) });
/** An element's text without format characters (LRM, FSI, PDI): what the reader sees. */
const shown = (locator: Locator) =>
  locator.evaluate((node) => (node.textContent ?? "").replace(/\p{Cf}/gu, "").trim());

test("opens the Arabic island in SAR in its server HTML", async ({ request }) => {
  await expectServerCurrencySar(request, AR_PAGE);
});

test("paints the Arabic page's negative figures minus first: -20%, -7.17%, -100%", async ({
  page,
}) => {
  await openTool(page, AR_PAGE, AR_SAR);
  // The worked example's loss: 10,000 back as 8,000 over 3 years.
  await arAmount(page, "ri.invested").fill("10000");
  await arAmount(page, "ri.returned").fill("8000");
  await arAmount(page, "ri.years").fill("3");
  await expect(result(page, "message")).toHaveText(ar("ri.message.loss"));
  expect(await shown(result(page, "roi"))).toBe("-20%");
  expect(await shown(result(page, "annual"))).toBe("-7.17%");
  await expectPaintedLeftToRight(result(page, "roi"), "-20%");
  await expectPaintedLeftToRight(result(page, "annual"), "-7.17%");
  // The FAQ's literal -100%, isolated LRI…PDI with an ASCII hyphen-minus.
  const answer = page.locator('[data-faq="answer"]', { hasText: "\u2066-100%\u2069" });
  await expect(answer).toHaveCount(1);
  await expectPaintedLeftToRight(answer, "-100%");
  // The same answer's loss figures, filled in at build time, read the same way.
  await expectPaintedLeftToRight(answer, "-20%");
  await expectPaintedLeftToRight(answer, "-7.17%");
});

for (const width of [360, 768, 1280] as const) {
  test.describe(`in Arabic at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test("hydrates in Arabic, matches the SAR worked example, keeps hints to two lines, passes axe", async ({
      page,
    }) => {
      const problems = await openTool(page, AR_PAGE, AR_SAR);
      await expectArabicPage(
        page,
        "حساب العائد على الاستثمار: العائد الكلي والسنوي",
        "حاسبة العائد على الاستثمار",
      );
      const lines = await hintLineCounts(page);
      // The four fields and the currency selector.
      expect(lines).toHaveLength(5);
      for (const count of lines) expect(count).toBeLessThanOrEqual(2);

      // The worked example's inputs: 10,000 to 13,500 over 3 years, in SAR.
      await arAmount(page, "ri.invested").fill("10000");
      await arAmount(page, "ri.returned").fill("13500");
      await arAmount(page, "ri.years").fill("3");
      await expect(result(page, "gain")).toHaveText(sar.format(3500));
      expect(await shown(result(page, "roi"))).toBe("35%");
      expect(await shown(result(page, "annual"))).toBe("10.52%");
      const example = page.locator('[data-section="worked-example"]');
      await expect(example).toContainText(`${FSI}${sar.format(3500)}${PDI}`);
      await expect(example).not.toContainText("€");

      // The longest result label, «العائد على الاستثمار سنوياً», stays inside its row.
      const labels = page.locator(".item dt");
      await expect(labels.filter({ hasText: ar("ri.result.annual") })).toHaveCount(1);
      for (const label of await labels.all())
        expect(
          await label.evaluate((node) => node.scrollWidth - node.clientWidth),
        ).toBeLessThanOrEqual(0);

      // Related: compound interest and break-even in Arabic; investment, inflation and dividend on
      // their English pages, named in Arabic and marked.
      await expectToolCards(page, "related", [
        "/investment-calculator/",
        "/ar/compound-interest-calculator/",
        "/inflation-calculator/",
        "/dividend-calculator/",
        "/ar/break-even-calculator/",
      ]);
      // No next-step card: the ROI calculator has none.
      await expect(page.getByRole("heading", { name: "الخطوة التالية" })).toHaveCount(0);
      expect(problems).toEqual([]);
    });
  });
}
