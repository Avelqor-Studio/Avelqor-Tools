/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Download, Page } from "@playwright/test";
import { expectToolCards } from "./helpers/arabic";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectNoUserDataRequests } from "./helpers/network";

// The loan calculator's built page, served by the Pages runtime with _headers applied.
// It covers the real route: sections and computed examples, inputs against an independent
// amortization written here (not the engine's code), the extra payment, validation, the schedule's
// year selector, the CSV, the share link, the network check, axe and the keyboard path.
// The Arabic page gets its own right-to-left run at 360, 768 and 1280 px at the end.
const PAGE = "/loan-calculator/";
const USD = "#v=1&c=USD&d=2027-01-15";
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

interface Plan {
  readonly payment: number;
  readonly periods: number;
  readonly interest: number;
  readonly total: number;
  readonly finalPayment: number;
}

/**
 * Amortization in whole cents, independent of src/lib/finance: the level payment
 * P·r / (1 − (1 + r)^−n) rounded up to a cent (one more cent if the last payment would still be
 * larger), interest per period = balance × r rounded to a cent, the payment that clears the balance
 * pays exactly what is owed. The extra is added to each payment.
 */
function amortize(
  principal: number,
  ratePercent: number,
  periods: number,
  perYear: number,
  extra = 0,
): Plan {
  const r = ratePercent / 100 / perYear;
  const cents = Math.round(principal * 100);
  const run = (payment: number, extraCents: number) => {
    let balance = cents;
    let interest = 0;
    let count = 0;
    let last = 0;
    while (balance > 0) {
      count += 1;
      const due = Math.round(balance * r);
      const pay = payment + extraCents;
      const owed = balance + due;
      last = count === periods || pay >= owed ? owed : pay;
      interest += due;
      balance = owed - last;
    }
    return { interest, count, last };
  };
  let payment =
    r === 0 ? Math.ceil(cents / periods) : Math.ceil((cents * r) / (1 - (1 + r) ** -periods));
  if (run(payment, 0).last > payment) payment += 1;
  const { interest, count, last } = run(payment, Math.round(extra * 100));
  return {
    payment: payment / 100,
    periods: count,
    interest: interest / 100,
    total: (cents + interest) / 100,
    finalPayment: last / 100,
  };
}

// Playwright's WebKit reports one style-src-attr violation per <select> under the enforced CSP
// (see compound-interest.spec.ts for the analysis): both tests drop exactly those reports in WebKit
// and check that their count equals the number of <select> elements.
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

const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);
const amount = (page: Page) => page.getByLabel("Loan amount");
const rate = (page: Page) => page.getByLabel("Annual interest rate (%)");
const years = (page: Page) => page.getByLabel("Years", { exact: true });
const months = (page: Page) => page.getByLabel("Extra months (optional)", { exact: true });
const frequency = (page: Page) => page.getByLabel("Payment frequency", { exact: true });
const extra = (page: Page) =>
  page.getByLabel("Extra payment each period (optional)", { exact: true });
const yearShown = (page: Page) => page.getByLabel("Year shown", { exact: true });
const download = (page: Page) => page.getByRole("button", { name: "Download CSV" });

async function expectPlan(page: Page, plan: Plan): Promise<void> {
  await expect(result(page, "payment")).toHaveText(money.format(plan.payment));
  await expect(result(page, "totalInterest")).toHaveText(money.format(plan.interest));
  await expect(result(page, "totalPaid")).toHaveText(money.format(plan.total));
  await expect(result(page, "periods")).toHaveText(String(plan.periods));
}

test("shows the tool page: sections, computed examples, notice, no violations", async ({
  page,
  cspViolations,
}) => {
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  const problems = await open(page);

  await expect(page).toHaveTitle("Loan Calculator: Payment, Interest and Amortization Schedule");
  await expect(page.getByRole("heading", { level: 1, name: "Loan Calculator" })).toBeVisible();
  for (const name of [
    "How it works",
    "The formula",
    "Payment frequency",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }

  // The first screen holds the tool and its answer (no Calculate button).
  await expect(amount(page)).toBeVisible();
  await expectPlan(page, amortize(20000, 6, 60, 12));
  await expect(result(page, "payment")).toHaveText("$386.66");
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  // The worked example is filled at build time from the frontmatter example, extra payment included.
  const plan = amortize(20000, 6, 60, 12, 100);
  const base = amortize(20000, 6, 60, 12);
  const example = page.locator('[data-section="worked-example"]');
  await expect(example).toContainText(money.format(plan.payment));
  await expect(example).toContainText(money.format(plan.interest));
  await expect(example).toContainText(money.format(plan.total));
  await expect(example).toContainText(money.format(base.interest - plan.interest));
  // The last payment pays the remainder, and the currency is named (ISO code, not a bare symbol).
  await expect(example).toContainText(money.format(plan.finalPayment));
  await expect(example).toContainText("USD");
  await expect(page.locator("main")).toContainText(
    `${money.format(20000)} is repaid in ${base.periods} payments of ${money.format(base.payment)}`,
  );
  await expect(example).toContainText(String(plan.periods));
  await expect(example).toContainText(String(base.periods - plan.periods));
  await expect(page.locator("main")).not.toContainText("{{");

  // Sources are https links; the YMYL notice is present.
  const sources = page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]");
  for (const href of await sources
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href))) {
    expect(href).toMatch(/^https:\/\//);
  }
  await expect(page.getByRole("note")).toContainText("not financial advice");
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

test("turns inputs into results as the user types, for every frequency", async ({ page }) => {
  const problems = await open(page);

  // 12,500 at 7.25 % for 3 years and 6 months: 42 monthly payments.
  await amount(page).fill("12500");
  await rate(page).fill("7.25");
  await years(page).fill("3");
  await months(page).fill("6");
  await expectPlan(page, amortize(12500, 7.25, 42, 12));
  await expect(result(page, "interestSaved")).toHaveCount(0);

  // The same 42 months paid every two weeks (91 payments) and weekly (182).
  await frequency(page).selectOption("biweekly");
  await expectPlan(page, amortize(12500, 7.25, 91, 26));
  await expect(page.getByText("Payment every two weeks", { exact: true })).toBeVisible();
  await frequency(page).selectOption("weekly");
  await expectPlan(page, amortize(12500, 7.25, 182, 52));
  await expect(page.getByText("Weekly payment", { exact: true })).toBeVisible();

  // 0 % has no interest and no division by zero.
  await frequency(page).selectOption("monthly");
  await rate(page).fill("0");
  await expect(result(page, "totalInterest")).toHaveText("$0.00");
  await expect(result(page, "payment")).toHaveText(money.format(12500 / 42));

  // A currency with no minor unit is rounded to whole units and shown without decimals.
  await rate(page).fill("5");
  await page.getByLabel("Currency", { exact: true }).focus();
  await page.getByLabel("Currency", { exact: true }).selectOption("JPY");
  await expect(result(page, "payment")).not.toContainText(".");
  expect(problems).toEqual([]);
});

test("an extra payment shows the interest and payments saved", async ({ page }) => {
  const problems = await open(page);
  await expect(result(page, "interestSaved")).toHaveCount(0);
  await expect(result(page, "periodsSaved")).toHaveCount(0);

  await extra(page).fill("150");
  const base = amortize(20000, 6, 60, 12);
  const plan = amortize(20000, 6, 60, 12, 150);
  await expectPlan(page, plan);
  await expect(result(page, "interestSaved")).toHaveText(
    money.format(base.interest - plan.interest),
  );
  await expect(result(page, "periodsSaved")).toHaveText(String(base.periods - plan.periods));
  expect(plan.periods).toBeLessThan(base.periods);

  // The note says what the saving is measured against; clearing the extra removes the figures.
  await expect(
    page.getByText("Compared with the same loan without the extra payment."),
  ).toBeVisible();
  await extra(page).fill("");
  await expect(result(page, "interestSaved")).toHaveCount(0);
  await expectPlan(page, base);
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await open(page);
  await years(page).fill("101");
  await expect(page.getByText("Enter a term from 1 month to 100 years.")).toBeVisible();
  await expect(years(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "payment")).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();
  await expectNoAxeViolations(page);

  await years(page).fill("5");
  await expect(years(page)).not.toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "payment")).toHaveText("$386.66");

  await amount(page).fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await amount(page).fill("20000");
  await rate(page).fill("5.1234");
  await expect(page.getByText("Use at most 3 decimal places.")).toBeVisible();
  await rate(page).fill("100.5");
  await expect(page.getByText("Enter a number from 0 to 100.")).toBeVisible();
  await rate(page).fill("6");
  await page.getByLabel("First payment date (optional)", { exact: true }).fill("2027-02-30");
  await expect(page.getByText("Enter a real date, or leave it empty.")).toBeVisible();
  await page.getByLabel("First payment date (optional)", { exact: true }).fill("");
  await expect(page.getByText(/Enter a number|Use at most|Enter a real/)).toHaveCount(0);
});

test("the schedule shows one loan year at a time and switches years", async ({ page }) => {
  await open(page);
  const rows = page.locator('[role="region"] tbody tr');
  const plan = amortize(20000, 6, 60, 12);

  await expect(yearShown(page).locator("option")).toHaveCount(5);
  await expect(rows).toHaveCount(12);
  await expect(rows.first().locator("th")).toHaveText("1");
  await expect(rows.first().locator("td").first()).toHaveText("Jan 15, 2027");
  await expect(rows.first().locator("td").nth(1)).toHaveText(money.format(plan.payment));

  await yearShown(page).selectOption({ label: "Year 3" });
  await expect(rows).toHaveCount(12);
  await expect(rows.first().locator("th")).toHaveText("25");
  await expect(rows.first().locator("td").first()).toHaveText("Jan 15, 2029");

  // The last year ends at a zero balance, and the final payment absorbs the rounding.
  await yearShown(page).selectOption({ label: "Year 5" });
  await expect(rows.last().locator("th")).toHaveText("60");
  await expect(rows.last().locator("td").nth(1)).toHaveText(money.format(plan.finalPayment));
  await expect(rows.last().locator("td").last()).toHaveText("$0.00");
  await expect(page.getByRole("region", { name: /Every payment in year 5/ })).toBeVisible();

  // Shortening the loan clamps the chosen year to the new last year.
  await years(page).fill("2");
  await expect(yearShown(page).locator("option")).toHaveCount(2);
  await expect(yearShown(page)).toHaveValue("2");
  await expect(rows.last().locator("th")).toHaveText("24");
});

async function csvText(file: Download): Promise<string> {
  const bytes = readFileSync(await file.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  return bytes.subarray(3).toString("utf8");
}

test("downloads a CSV with every payment", async ({ page }) => {
  const problems = await open(page);

  const save = async (): Promise<string[]> => {
    const pending = page.waitForEvent("download");
    await download(page).click();
    const file = await pending;
    expect(file.suggestedFilename()).toBe("loan-schedule.csv");
    return (await csvText(file)).split("\r\n");
  };

  let lines = await save();
  expect(lines[0]).toBe(
    "No.,Date,Payment (USD),Principal (USD),Interest (USD),Extra (USD),Balance (USD)",
  );
  // Header, 60 payments and the empty string after the last CRLF.
  expect(lines).toHaveLength(62);
  const base = amortize(20000, 6, 60, 12);
  expect(lines[1]).toBe("1,2027-01-15,386.66,286.66,100.00,0.00,19713.34");
  const rows = lines.slice(1, -1).map((line) => line.split(","));
  expect(rows.at(-1)?.[1]).toBe("2031-12-15");
  expect(rows.at(-1)?.[6]).toBe("0.00");
  // The columns add up: principal repays the loan, interest is the total interest.
  const cents = (column: number) =>
    rows.reduce((sum, row) => sum + Math.round(Number(row[column]) * 100), 0);
  expect(cents(3)).toBe(2_000_000);
  expect(cents(4)).toBe(Math.round(base.interest * 100));
  expect(cents(2)).toBe(Math.round(base.total * 100));
  // No currency symbols, "." decimals, ISO dates, whatever the page locale.
  expect(lines.join("\n")).not.toMatch(/[$€£]/);

  // An extra payment shortens the file and fills the Extra column.
  await extra(page).fill("100");
  const plan = amortize(20000, 6, 60, 12, 100);
  await expect(result(page, "periods")).toHaveText(String(plan.periods));
  lines = await save();
  expect(lines).toHaveLength(plan.periods + 2);
  expect(lines[1]?.split(",")[5]).toBe("100.00");
  expect(lines.at(-2)?.split(",")[6]).toBe("0.00");
  expect(problems).toEqual([]);
});

test("the share link restores every input and adds no history entries", async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => history.length);
  await amount(page).fill("8750.5");
  await rate(page).fill("4.125");
  await years(page).fill("7");
  await months(page).fill("3");
  await frequency(page).selectOption("biweekly");
  await extra(page).fill("20.25");
  await page.getByLabel("First payment date (optional)", { exact: true }).fill("2027-03-31");
  await page.getByLabel("Currency", { exact: true }).focus();
  await page.getByLabel("Currency", { exact: true }).selectOption("EUR");
  await expect(result(page, "periodsSaved")).toBeVisible();

  const hash = () => new URLSearchParams(new URL(page.url()).hash.slice(1));
  await expect
    .poll(() => Object.fromEntries(hash()))
    .toMatchObject({
      a: "8750.5",
      r: "4.125",
      y: "7",
      n: "3",
      f: "biweekly",
      x: "20.25",
      d: "2027-03-31",
      c: "EUR",
    });
  expect(await page.evaluate(() => history.length)).toBe(before);
  const shown = await result(page, "payment").innerText();
  const interest = await result(page, "totalInterest").innerText();
  const link = page.url();

  // A fresh visit to the link shows the same inputs and results.
  const other = await page.context().newPage();
  await other.goto(link);
  await other.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(amount(other)).toHaveValue("8750.5");
  await expect(rate(other)).toHaveValue("4.125");
  await expect(years(other)).toHaveValue("7");
  await expect(months(other)).toHaveValue("3");
  await expect(frequency(other)).toHaveValue("biweekly");
  await expect(extra(other)).toHaveValue("20.25");
  await expect(other.getByLabel("First payment date (optional)", { exact: true })).toHaveValue(
    "2027-03-31",
  );
  await expect(other.getByLabel("Currency", { exact: true })).toHaveValue("EUR");
  await expect(result(other, "payment")).toHaveText(shown);
  await expect(result(other, "totalInterest")).toHaveText(interest);
  await other.close();

  // A broken link falls back to defaults with a visible notice, not an error; a value outside its
  // range is clamped on read, and an empty first payment date stays empty.
  await page.goto(`${PAGE}#v=1&c=USD&y=banana&r=-3`);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(years(page)).toHaveValue("5");
  await expect(rate(page)).toHaveValue("0");
  await expect(page.getByRole("status").filter({ hasText: /link were not valid/ })).toBeVisible();
  await expect(page.getByLabel("First payment date (optional)", { exact: true })).toHaveValue("");
  // 20,000 / 60 = 333.33…, rounded up to 333.34.
  await expect(result(page, "payment")).toHaveText(
    money.format(amortize(20000, 0, 60, 12).payment),
  );

  // Reset clears the inputs and the fragment.
  await years(page).fill("20");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(years(page)).toHaveValue("5");
  await expect(result(page, "payment")).toHaveText("$386.66");
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing, copying and downloading", async ({
  page,
}) => {
  await open(page);
  await expectNoUserDataRequests(page, async () => {
    await amount(page).fill("123456");
    await rate(page).fill("3.875");
    await years(page).fill("12");
    await extra(page).fill("77");
    await expect(result(page, "periodsSaved")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
    const pending = page.waitForEvent("download");
    await download(page).click();
    await pending;
  });
});

test("works by keyboard: fill, choose, read the result and download", async ({ page }) => {
  await open(page);
  await amount(page).focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("9000");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("8");
  await page.keyboard.press("Tab");
  await expect(years(page)).toBeFocused();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("4");
  await expectPlan(page, amortize(9000, 8, 48, 12));
  // The announcer tells screen-reader users the new payment once typing pauses.
  await expect(page.locator("[data-announcer]")).toContainText("$", { timeout: 5000 });

  // The year selector is reachable and works from the keyboard.
  await yearShown(page).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('[role="region"] tbody tr').first().locator("th")).toHaveText("13");

  await download(page).focus();
  const pending = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await pending).suggestedFilename()).toBe("loan-schedule.csv");
  await expect(page.locator("[data-announcer]")).toContainText("loan-schedule.csv");
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  // The wide schedule scrolls inside its own region.
  const tooWide = await page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth)
      .filter((el) => !el.closest(".scroll, [role='region']"))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
  );
  expect(tooWide).toEqual([]);
});

// --- The Arabic page -----------------------------------------------------------------
// /ar/loan-calculator/ in Arabic, right to left, with the reviewed strings (src/i18n/ui*.ar.json),
// figures in `ar` with Western digits whatever the browser region, and the worked example in SAR.

const AR_PAGE = "/ar/loan-calculator/";
const SAR = "#v=1&c=SAR&d=2027-01-15";
const AR: Readonly<Record<string, string>> = JSON.parse(
  readFileSync("src/i18n/ui.ar.json", "utf8"),
);
/** The Latin words allowed in Arabic copy (docs/i18n/ar-allowlist.txt), and the author's name. */
const ALLOWED_LATIN = new Set([
  ...readFileSync("docs/i18n/ar-allowlist.txt", "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .flatMap((line) => line.split(" ")),
  "Suliaman",
  "İbrahim",
]);
const FSI = "⁨";
const PDI = "⁩";
const sar = new Intl.NumberFormat("ar", {
  style: "currency",
  currency: "SAR",
  numberingSystem: "latn",
});
const arLabel = (page: Page, key: string, exact = true) =>
  page.getByLabel(AR[key] ?? key, { exact });
// Required fields' names end with their required mark, as in English (getByLabel above).
const arAmount = (page: Page) => arLabel(page, "ln.amount", false);
const arRate = (page: Page) => arLabel(page, "ln.annualRate", false);
const arYears = (page: Page) => arLabel(page, "ln.years");
const arExtra = (page: Page) => arLabel(page, "ln.extra");
const arFirstDate = (page: Page) => arLabel(page, "ln.firstDate");
const arFrequency = (page: Page) => arLabel(page, "ln.frequency");
const text = async (page: Page, key: string) =>
  ((await result(page, key).textContent()) ?? "").trim();

for (const width of [360, 768, 1280] as const) {
  test.describe(`in Arabic at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test("hydrates in Arabic in SAR, matches the worked example, fits and passes axe", async ({
      page,
    }) => {
      const problems = await open(page, SAR, AR_PAGE);
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page).toHaveTitle("حاسبة القرض والتمويل: القسط الشهري وجدول السداد");
      await expect(
        page.getByRole("heading", { level: 1, name: "حاسبة القرض والتمويل" }),
      ).toBeVisible();
      await expect(arAmount(page)).toBeVisible();
      await expect(page.getByLabel("Loan amount")).toHaveCount(0);
      // No hydration warning, no error.
      expect(problems).toEqual([]);

      // No Latin UI text outside the allowlist, apart from what is marked as English (lang="en":
      // the language switcher and the related tools' English pages) and code (the formula).
      const latin = await page.evaluate(() => {
        const words: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (!parent || parent.closest('[lang]:not([lang="ar"]), script, style, template, code'))
            continue;
          const found = (node.textContent ?? "").match(
            /\p{Script=Latin}+(?:['’-]\p{Script=Latin}+)*/gu,
          );
          words.push(...(found ?? []));
        }
        return words;
      });
      expect(latin.filter((word) => !ALLOWED_LATIN.has(word))).toEqual([]);

      // The island's figures for the worked example's inputs equal the worked example (SAR).
      await arExtra(page).fill("100");
      await expect(result(page, "interestSaved")).toBeVisible();
      const plan = amortize(20000, 6, 60, 12, 100);
      await expect(result(page, "payment")).toHaveText(sar.format(plan.payment));
      await expect(result(page, "totalInterest")).toHaveText(sar.format(plan.interest));
      await expect(result(page, "periods")).toHaveText(String(plan.periods));
      const example = page.locator('[data-section="worked-example"]');
      for (const key of ["payment", "totalInterest", "totalPaid", "interestSaved", "payoffDate"])
        await expect(example, key).toContainText(`${FSI}${await text(page, key)}${PDI}`);

      // Dates with Arabic month names in ar with Western digits, not digit dates.
      await expect(result(page, "payoffDate")).toHaveText("15 نوفمبر 2030");
      const firstRow = page.locator('[role="region"] tbody tr').first();
      await expect(firstRow.locator("td").first()).toHaveText("15 يناير 2027");

      // Related tools without an Arabic page link their English page, named in Arabic and marked
      // as English; compound interest links its Arabic page, unmarked.
      await expectToolCards(page, "related", [
        "/mortgage-calculator/",
        "/personal-loan-calculator/",
        "/car-loan-calculator/",
        "/ar/compound-interest-calculator/",
      ]);
      const related = page
        .locator("section", { has: page.getByRole("heading", { name: "أدوات ذات صلة" }) })
        .getByRole("link");
      await expect(related.filter({ hasText: "حاسبة الفائدة المركبة" })).toHaveAttribute(
        "href",
        "/ar/compound-interest-calculator/",
      );

      // No horizontal page scroll.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      await expectNoAxeViolations(page);
    });

    test("typing, errors, the keyboard path and the share link work in Arabic", async ({
      page,
    }) => {
      await open(page, SAR, AR_PAGE);
      const before = await page.evaluate(() => history.length);

      // Happy path, by keyboard: amount, rate and years in DOM order.
      await arAmount(page).focus();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("9000");
      await page.keyboard.press("Tab");
      await expect(arRate(page)).toBeFocused();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("8");
      await page.keyboard.press("Tab");
      await expect(arYears(page)).toBeFocused();
      await page.keyboard.press("Control+A");
      await page.keyboard.type("4");
      const plan = amortize(9000, 8, 48, 12);
      await expect(result(page, "payment")).toHaveText(sar.format(plan.payment));
      await expect(result(page, "periods")).toHaveText(String(plan.periods));
      // The announcement names the payment; each filled-in value is isolated. No
      // sentence period after the amount, which ends with its own: «ر.س..».
      const announcer = page.locator("[data-announcer]");
      await expect(announcer).toContainText(
        `${FSI}${AR["ln.payment.monthly"]}${PDI}: ${FSI}${sar.format(plan.payment)}${PDI}`,
        { timeout: 5000 },
      );
      expect(await announcer.textContent()).not.toMatch(/ر\.س\.\p{Cf}*\./u);

      // Invalid input: the Arabic message next to the field, its figures isolated.
      await arYears(page).fill("101");
      await expect(page.getByText(AR["ln.error.term"] ?? "")).toBeVisible();
      await expect(arYears(page)).toHaveAttribute("aria-invalid", "true");
      await expect(result(page, "payment")).toHaveCount(0);
      await expect(page.getByText(AR["ln.invalid"] ?? "")).toBeVisible();
      await arYears(page).fill("4");
      await arRate(page).fill("100.5");
      await expect(page.getByText(`أدخل رقماً من ${FSI}0${PDI} إلى ${FSI}100${PDI}.`)).toBeVisible();
      await arRate(page).fill("8");
      await expect(result(page, "payment")).toHaveText(sar.format(plan.payment));

      // The share link carries the inputs and restores them on a fresh visit.
      await arFrequency(page).selectOption("biweekly");
      await arExtra(page).fill("20.25");
      await arFirstDate(page).fill("2027-03-31");
      await expect(result(page, "periodsSaved")).toBeVisible();
      const hash = () => Object.fromEntries(new URLSearchParams(new URL(page.url()).hash.slice(1)));
      await expect
        .poll(hash)
        .toMatchObject({ a: "9000", r: "8", y: "4", f: "biweekly", x: "20.25", c: "SAR" });
      expect(hash()["d"]).toBe("2027-03-31");
      expect(await page.evaluate(() => history.length)).toBe(before);
      const shown = await text(page, "payment");
      const other = await page.context().newPage();
      await other.setViewportSize({ width, height: 900 });
      await other.goto(page.url());
      await other.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
      await expect(arAmount(other)).toHaveValue("9000");
      await expect(arFrequency(other)).toHaveValue("biweekly");
      await expect(arFirstDate(other)).toHaveValue("2027-03-31");
      await expect(result(other, "payment")).toHaveText(shown);
      await other.close();
    });
  });
}

test("keeps each Arabic word of the frequency table whole, and the source dates in order, at 360 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await open(page, SAR, AR_PAGE);
  // «أسبوعين» once split between its letters at 360 px: every word of every cell is on one line.
  const split = await page
    .locator('[data-section="how-it-works"] :is(th, td)')
    .evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const text = cell.textContent ?? "";
        return [...text.matchAll(/\p{L}+/gu)].flatMap((match) => {
          const node = [...cell.childNodes].find((child) => child.textContent?.includes(match[0]));
          if (!node || node.nodeType !== Node.TEXT_NODE) return [];
          const start = (node.textContent ?? "").indexOf(match[0]);
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + match[0].length);
          const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
          return tops.size > 1 ? [match[0]] : [];
        });
      }),
    );
  expect(split).toEqual([]);
  // The sources' ISO dates are isolated, so they read 2026-11-27 and not 27-11-2026.
  const dates = page.locator('[data-section="how-it-works"] li bdi[dir="ltr"]');
  expect(await dates.count()).toBeGreaterThan(0);
  for (const date of await dates.all()) await expect(date).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
});

test("the Arabic CSV keeps ISO dates, so the file stays machine-readable", async ({ page }) => {
  await open(page, SAR, AR_PAGE);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: AR["ln.schedule.download"] ?? "" }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe("loan-schedule.csv");
  const csv = readFileSync((await file.path()) ?? "", "utf8");
  expect(csv.split(/\r?\n/)[1]).toMatch(/^1,2027-01-15,/);
  await expect(page.locator("[data-announcer]")).toContainText(`${FSI}loan-schedule.csv${PDI}`);
});
