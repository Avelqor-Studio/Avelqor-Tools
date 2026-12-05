/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Download, Page } from "@playwright/test";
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
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectNoUserDataRequests } from "./helpers/network";

// The compound interest calculator's built page, served by the Pages runtime with _headers
// applied. The island's edge cases (chart labels at 360 px, maximum inputs, schedule views) run on
// the dev preview (dev-compound-interest.spec.ts); this spec covers the real route: sections and
// computed examples, input to result against independent closed-form values, validation, the share
// link, the CSV downloads, the network check, axe, keyboard use and a 360 px screen.
// The Arabic page runs at the end of this file.
const PAGE = "/compound-interest-calculator/";
const USD = "#v=1&c=USD";
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/**
 * Final balance by the closed forms behind spreadsheet FV, written
 * separately from src/tools/compound-interest/logic.ts, which loops month by month:
 * i = (1 + r/n)^(n/12) − 1; balance = P(1+i)^m + C((1+i)^m − 1)/i, times (1+i) on the
 * contribution part when it is paid at the start of the month.
 */
function futureValue(
  deposit: number,
  monthly: number,
  ratePercent: number,
  perYear: number,
  years: number,
  start = false,
): number {
  const i = (1 + ratePercent / 100 / perYear) ** (perYear / 12) - 1;
  const months = years * 12;
  const growth = (1 + i) ** months;
  const contributions = i === 0 ? monthly * months : (monthly * (growth - 1)) / i;
  return deposit * growth + contributions * (start ? 1 + i : 1);
}

// Playwright's WebKit reports one style-src-attr violation per <select> under the enforced CSP
// (blocked "inline", empty sample, no source file): a bare <select> with the same header does it
// too and nothing in our markup has a style attribute, so it comes from WebKit's own select
// styling. Chromium reports none. Both specs below drop exactly those reports in WebKit and then
// check that their count equals the number of <select> elements, so any other violation fails.
const WEBKIT_SELECT_REPORT =
  "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive of the Content Security Policy.";

async function open(page: Page, hash = USD, path = PAGE): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return;
    if (
      message.text() === WEBKIT_SELECT_REPORT &&
      page.context().browser()?.browserType().name() === "webkit"
    )
      return;
    problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(`${path}${hash}`);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

const final = (page: Page) => page.locator('[data-result="finalBalance"]');
const contributions = (page: Page) => page.locator('[data-result="totalContributions"]');
const interest = (page: Page) => page.locator('[data-result="totalInterest"]');

test("shows the tool page: sections, computed examples, notice, no violations", async ({
  page,
  cspViolations,
}) => {
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const problems = await open(page);

  // The title from the content file; the H1 is the plain tool name.
  await expect(page).toHaveTitle("Compound Interest Calculator with Monthly Contributions");
  await expect(
    page.getByRole("heading", { level: 1, name: "Compound Interest Calculator" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "How it works" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "The formula" })).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "Frequently asked questions" }),
  ).toBeVisible();

  // The first screen holds the tool and its answer (no Calculate button).
  await expect(page.getByLabel("Initial deposit")).toBeVisible();
  await expect(final(page)).toHaveText("$31,998.32");
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // Placeholders are filled at build time from logic.ts: the default case and the lump sum.
  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText("$31,998.32");
  await expect(example).toContainText("$22,000.00");
  await expect(example).toContainText("$9,998.32");
  await expect(page.locator("main")).toContainText("$16,288.95");
  await expect(page.locator("main")).not.toContainText("{{");

  // The YMYL notice sits below the results.
  await expect(page.getByRole("note")).toHaveText(
    "This calculator gives estimates for planning. It is not financial advice.",
  );
  // This tool has no Worker and no WASM.
  expect(workers).toEqual([]);

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  const isWebkit = page.context().browser()?.browserType().name() === "webkit";
  const selectReports = cspViolations.filter(
    (v) =>
      isWebkit &&
      v.effectiveDirective === "style-src-attr" &&
      v.blockedURI === "inline" &&
      v.sample === "",
  );
  expect(selectReports.length).toBe(isWebkit ? await page.locator("select").count() : 0);
  expect(cspViolations.filter((v) => !selectReports.includes(v))).toEqual([]);
  expect(problems).toEqual([]);
});

test("turns inputs into a result as the user types, no button needed", async ({ page }) => {
  const problems = await open(page);
  await expect(final(page)).toHaveText("$31,998.32");

  // 5,000 + 200 a month at 6 % compounded quarterly for 15 years, paid at the start of the month.
  await page.getByLabel("Initial deposit").fill("5000");
  await page.getByLabel("Monthly contribution").fill("200");
  await page.getByLabel("Annual interest rate (%)").fill("6");
  await page.getByLabel("Compounding").selectOption("quarterly");
  await page.getByLabel("Years").fill("15");
  await page.getByLabel("At the start of each month").check();
  const expected = futureValue(5000, 200, 6, 4, 15, true);
  await expect(final(page)).toHaveText(money.format(expected));
  await expect(contributions(page)).toHaveText(money.format(5000 + 200 * 180));
  await expect(interest(page)).toHaveText(money.format(expected - 5000 - 200 * 180));

  // Extra months extend the term: 10 years and 6 months is 126 months.
  await page.getByLabel("At the end of each month").check();
  await page.getByLabel("Compounding").selectOption("daily");
  await page.getByLabel("Initial deposit").fill("10000");
  await page.getByLabel("Monthly contribution").fill("0");
  await page.getByLabel("Annual interest rate (%)").fill("5");
  await page.getByLabel("Years").fill("10");
  await page.getByLabel("Extra months").fill("6");
  const lump = 10000 * (1 + 0.05 / 365) ** (365 * 10.5);
  await expect(final(page)).toHaveText(money.format(lump));

  // 0 % has no interest and no division by zero.
  await page.getByLabel("Annual interest rate (%)").fill("0");
  await page.getByLabel("Monthly contribution").fill("100");
  await expect(final(page)).toHaveText(money.format(10000 + 100 * 126));
  await expect(interest(page)).toHaveText("$0.00");
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await open(page);
  const years = page.getByLabel("Years");
  await years.fill("500");
  await expect(page.getByText("Enter a number from 1 to 100.")).toBeVisible();
  await expect(years).toHaveAttribute("aria-invalid", "true");
  await expect(final(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Download .* CSV/ })).toHaveCount(0);
  await expectNoAxeViolations(page);

  // A fix brings the result back.
  await years.fill("20");
  await expect(page.getByText("Enter a number from 1 to 100.")).toHaveCount(0);
  await expect(years).not.toHaveAttribute("aria-invalid", "true");
  await expect(final(page)).toHaveText(money.format(futureValue(10000, 100, 5, 12, 20)));

  // No negatives, no empty required field, no more than 3 decimals on the rate.
  await page.getByLabel("Initial deposit").fill("-5");
  await expect(page.getByText(/^Enter a number from 0 to/)).toBeVisible();
  await expect(final(page)).toHaveCount(0);
  await page.getByLabel("Initial deposit").fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await page.getByLabel("Initial deposit").fill("10000");
  await page.getByLabel("Annual interest rate (%)").fill("5.1234");
  await expect(page.getByText("Use at most 3 decimal places.")).toBeVisible();
  await page.getByLabel("Annual interest rate (%)").fill("100.5");
  await expect(page.getByText("Enter a number from 0 to 100.")).toBeVisible();
  await page.getByLabel("Annual interest rate (%)").fill("5.125");
  await expect(final(page)).not.toHaveCount(0);
  await expect(page.getByText(/Enter a number|Use at most/)).toHaveCount(0);
});

test("the share link restores every input and adds no history entries", async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => history.length);
  await page.getByLabel("Initial deposit").fill("2500.5");
  await page.getByLabel("Monthly contribution").fill("75.25");
  await page.getByLabel("Annual interest rate (%)").fill("4.125");
  await page.getByLabel("Compounding").selectOption("daily");
  await page.getByLabel("Years").fill("30");
  await page.getByLabel("Extra months").fill("6");
  await page.getByLabel("At the start of each month").check();
  await expect(page).toHaveURL(/#v=1&.*d=2500\.5.*f=daily.*m=75\.25.*n=6.*r=4\.125.*t=start.*y=30/);
  expect(await page.evaluate(() => history.length)).toBe(before);
  const shown = await final(page).innerText();
  const link = page.url();

  // A fresh visit to the link shows the same inputs and result.
  const other = await page.context().newPage();
  await other.goto(link);
  await other.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(other.getByLabel("Initial deposit")).toHaveValue("2500.5");
  await expect(other.getByLabel("Monthly contribution")).toHaveValue("75.25");
  await expect(other.getByLabel("Annual interest rate (%)")).toHaveValue("4.125");
  await expect(other.getByLabel("Compounding")).toHaveValue("daily");
  await expect(other.getByLabel("Years")).toHaveValue("30");
  await expect(other.getByLabel("Extra months")).toHaveValue("6");
  await expect(other.getByLabel("At the start of each month")).toBeChecked();
  await expect(final(other)).toHaveText(shown);
  await other.close();

  // A broken link falls back to defaults with a visible notice, not an error.
  await page.goto(`${PAGE}#v=1&c=USD&y=banana&r=-3`);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(page.getByLabel("Years")).toHaveValue("10");
  await expect(page.getByRole("status").filter({ hasText: /link/i }).first()).toBeVisible();
  // A value outside its range is clamped on read: a negative rate becomes 0 %.
  await expect(page.getByLabel("Annual interest rate (%)")).toHaveValue("0");
  await expect(final(page)).toHaveText("$22,000.00");

  // Reset clears the inputs and the fragment.
  await page.getByLabel("Years").fill("20");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByLabel("Years")).toHaveValue("10");
  await expect(final(page)).toHaveText("$31,998.32");
  expect(new URL(page.url()).hash).toBe("");
});

async function csvText(download: Download): Promise<string> {
  const bytes = readFileSync(await download.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  return bytes.subarray(3).toString("utf8");
}

test("downloads the yearly and monthly CSV with no request carrying data", async ({ page }) => {
  const problems = await open(page);
  const files: Record<string, string> = {};
  for (const view of ["yearly", "monthly"]) {
    await expectNoUserDataRequests(page, async () => {
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: `Download ${view} CSV` }).click();
      const file = await download;
      expect(file.suggestedFilename()).toBe(`compound-interest-schedule-${view}.csv`);
      files[view] = await csvText(file);
    });
  }
  const yearly = (files["yearly"] ?? "").split("\r\n");
  const monthly = (files["monthly"] ?? "").split("\r\n");
  expect(yearly[0]).toMatch(/^Year,Contributions \(USD\),/);
  expect(monthly[0]).toMatch(/^Month,Contributions \(USD\),/);
  expect(yearly).toHaveLength(12); // header, 10 years, the empty string after the last CRLF
  expect(monthly).toHaveLength(122);
  // 10,000 plus 100 a month at 5 % monthly for 10 years ends at 31,998.32.
  expect(yearly.at(-2)).toBe("10,1200.00,1525.54,22000.00,9998.32,31998.32");
  expect(monthly.at(-2)).toMatch(/^120,.*,31998\.32$/);
  // No currency symbols and a "." decimal separator, whatever the page locale.
  expect(files["yearly"]).not.toMatch(/[$€£]/);
  expect(problems).toEqual([]);
});

test("makes no request carrying user data while typing and downloading", async ({ page }) => {
  await open(page);
  await expectNoUserDataRequests(page, async () => {
    await page.getByLabel("Initial deposit").fill("123456");
    await page.getByLabel("Monthly contribution").fill("789");
    await page.getByLabel("Years").fill("25");
    await expect(final(page)).toHaveText(money.format(futureValue(123456, 789, 5, 12, 25)));
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("works by keyboard: fill, choose, read the result and download", async ({ page }) => {
  await open(page);
  await page.getByLabel("Initial deposit").focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("2000");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("50");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("4");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Compounding")).toBeFocused();
  await expect(final(page)).toHaveText(money.format(futureValue(2000, 50, 4, 12, 10)));
  // The announcer tells screen-reader users the new balance once typing pauses.
  await expect(page.locator("[data-announcer]")).toContainText("$", { timeout: 5000 });

  await page.getByRole("button", { name: "Download yearly CSV" }).focus();
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toBe("compound-interest-schedule-yearly.csv");
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page);
  await page.getByText("Show the data as a table").click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  // Wide tables scroll inside their own region.
  const tooWide = await page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth)
      .filter((el) => !el.closest(".scroll, [role='region']"))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
  );
  expect(tooWide).toEqual([]);
});

// --- The Arabic page -----------------------------------------------------------------
// /ar/compound-interest-calculator/ in Arabic, right to left: the reviewed strings, SAR in the
// server HTML and the worked example (the same figures as English, in SAR), the worked example's
// choices in Arabic, the hints within two lines, no «ر.س..» in the screen-reader announcement or
// the chart description, the related cards (the loan calculator in Arabic, the rest on their
// English pages, marked), and the next step to the English-only investment calculator: a plain
// link marked as English (tool-links.ts), never an unmarked English href.

const AR_PAGE = "/ar/compound-interest-calculator/";
const AR_SAR = "#v=1&c=SAR";
const ar = arabicStrings("ui.ar.json");
/** `ر.س.` followed by a sentence period, format characters ignored. */
const DOUBLED = /ر\.س\.\p{Cf}*\./u;

test("opens the Arabic island in SAR in its server HTML", async ({ request }) => {
  await expectServerCurrencySar(request, AR_PAGE);
});

test("links the English-only investment calculator as the next step, marked as English", async ({
  page,
}) => {
  await open(page, AR_SAR, AR_PAGE);
  const card = page.locator("section.next-step");
  await expect(card.getByRole("heading", { name: "الخطوة التالية" })).toBeVisible();
  // The Arabic name and «(بالإنجليزية)», hreflang="en", no English subtitle.
  await expectToolCards(page, "next-step", ["/investment-calculator/"]);
  // A plain link: no island carries the values across locales, and its note says so.
  await expect(card.locator("astro-island")).toHaveCount(0);
  await expect(card).toContainText(ar("nextStep.inputsPlain"));
  // Every English href in the page's content is marked: hreflang="en" and «(بالإنجليزية)» after
  // it. The byline's Who built this link (rel=author) is the chrome's, as on every Arabic page.
  const unmarked = await page
    .locator("main a[href^='/']:not([href^='/ar/']):not([rel~='author'])")
    .evaluateAll((links) =>
      links
        .filter(
          (a) =>
            a.getAttribute("hreflang") !== "en" ||
            !/\(بالإنجليزية\)/.test(a.parentElement?.textContent ?? ""),
        )
        .map((a) => a.getAttribute("href")),
    );
  expect(unmarked).toEqual([]);
});

for (const width of [360, 768, 1280] as const) {
  test.describe(`in Arabic at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test("hydrates in Arabic, matches the SAR worked example, keeps hints to two lines, passes axe", async ({
      page,
    }) => {
      const problems = await open(page, AR_SAR, AR_PAGE);
      await expectArabicPage(
        page,
        "حاسبة الفائدة المركبة مع الإيداع الشهري",
        "حاسبة الفائدة المركبة",
      );
      for (const count of await hintLineCounts(page)) expect(count).toBeLessThanOrEqual(2);

      // The defaults are the worked example: 10,000 plus 100 a month at 5 % for 10 years, in SAR.
      const balance = futureValue(10_000, 100, 5, 12, 10);
      await expect(final(page)).toHaveText(sar.format(balance));
      await expect(contributions(page)).toHaveText(sar.format(22_000));
      await expect(interest(page)).toHaveText(sar.format(balance - 22_000));
      const example = page.locator('[data-section="worked-example"]');
      await expect(example).toContainText(`${FSI}${sar.format(balance)}${PDI}`);
      await expect(example).toContainText(`${FSI}${ar("ci.compounding.monthly")}${PDI}`);
      await expect(example).toContainText(`${FSI}${ar("ci.timing.end")}${PDI}`);
      await expect(example).not.toContainText("$");
      await expect(example).not.toContainText("monthly");

      // Related: the loan calculator in Arabic, the other five on their English pages, named in
      // Arabic and marked, in declared order.
      await expectToolCards(page, "related", [
        "/investment-calculator/",
        "/savings-goal-calculator/",
        "/retirement-calculator/",
        "/ar/loan-calculator/",
        "/mortgage-calculator/",
        "/personal-loan-calculator/",
      ]);
      await expectToolCards(page, "next-step", ["/investment-calculator/"]);
      expect(problems).toEqual([]);
    });
  });
}

test("announces and describes the Arabic balance with no doubled period after ر.س.", async ({
  page,
}) => {
  await open(page, AR_SAR, AR_PAGE);
  await page
    .getByRole("spinbutton", { name: labelStart(ar("ci.monthlyContribution")) })
    .fill("200");
  const balance = sar.format(futureValue(10_000, 200, 5, 12, 10));
  await expect(final(page)).toHaveText(balance);
  const announcer = page.locator("[data-announcer]");
  await expect(announcer).toContainText(balance, { timeout: 5000 });
  const announced = (await announcer.textContent()) ?? "";
  expect(announced).not.toMatch(DOUBLED);
  expect(announced.replace(/\p{Cf}/gu, "")).toBe(
    `${ar("ci.announce").replace("{value}", balance)}`.replace(/\p{Cf}/gu, ""),
  );
  const description = (await page.locator("svg desc").first().textContent()) ?? "";
  expect(description).toContain(balance);
  expect(description).not.toMatch(DOUBLED);
});

// A visitor outside Saudi Arabia (here en-US, so the region's USD) sees "US$" whole on the
// Arabic page, not "$US": Intl writes the symbol after the amount in `ar`, and the symbol's sign
// took the paragraph's right-to-left direction. The format isolates it (src/i18n/index.ts), so the
// glyphs of "US$", "CA$" and "R$" are painted left to right, in every figure and the announcement.
test.describe("Latin currency symbols on the Arabic page", () => {
  test.use({ locale: "en-US" });

  for (const [hash, symbol] of [
    ["", "US$"],
    ["#v=1&c=CAD", "CA$"],
    ["#v=1&c=BRL", "R$"],
  ] as const) {
    test(`paints ${symbol} left to right`, async ({ page }) => {
      await open(page, hash, AR_PAGE);
      await expect(final(page)).toContainText(symbol);
      for (const figure of [final(page), contributions(page), interest(page)])
        await expectPaintedLeftToRight(figure, symbol);
      const cell = page.locator('[role="region"] tbody tr').first().locator("td").last();
      // Off screen, WebKit lays out no glyph boxes (content-visibility); bring the table in first.
      await cell.scrollIntoViewIfNeeded();
      await expectPaintedLeftToRight(cell, symbol);
    });
  }

  test("announces the USD balance with the template unchanged", async ({ page }) => {
    await open(page, "", AR_PAGE);
    await page
      .getByRole("spinbutton", { name: labelStart(ar("ci.monthlyContribution")) })
      .fill("200");
    const announcer = page.locator("[data-announcer]");
    await expect(announcer).toContainText("US$", { timeout: 5000 });
    const shown = (await final(page).textContent()) ?? "";
    expect((await announcer.textContent())?.replace(/\p{Cf}/gu, "")).toBe(
      ar("ci.announce")
        .replace("{value}", shown)
        .replace(/\p{Cf}/gu, ""),
    );
  });
});
