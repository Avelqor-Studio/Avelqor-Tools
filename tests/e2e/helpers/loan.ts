/// <reference types="node" />
// Shared checks for the mortgage, personal loan and car loan pages: an amortization
// written here, independent of src/lib/finance, and the page, CSV and layout checks every one of
// them runs the same way as tests/e2e/loan-calculator.spec.ts.
import { readFileSync } from "node:fs";
import type { APIRequestContext, Download, Page } from "@playwright/test";
import { expectNoAxeViolations } from "./axe";
import type { CspViolation } from "./csp";
import { expect } from "./fixtures";

export interface Plan {
  readonly payment: number;
  readonly periods: number;
  readonly interest: number;
  readonly total: number;
  readonly finalPayment: number;
  /** Every payment in cents. */
  readonly payments: readonly number[];
}

/**
 * Monthly amortization in whole cents: the level payment P·r / (1 − (1 + r)^−n) rounded up to a
 * cent (one more cent if the last payment would still be larger), interest per month = balance × r
 * rounded to a cent, the payment that clears the balance pays exactly what is owed. The extra is
 * added to each payment.
 */
export function amortize(principal: number, ratePercent: number, months: number, extra = 0): Plan {
  const r = ratePercent / 100 / 12;
  const cents = Math.round(principal * 100);
  const run = (payment: number, extraCents: number) => {
    const payments: number[] = [];
    let balance = cents;
    let interest = 0;
    while (balance > 0) {
      const due = Math.round(balance * r);
      const owed = balance + due;
      const pay = payment + extraCents;
      const paid = payments.length + 1 === months || pay >= owed ? owed : pay;
      payments.push(paid);
      interest += due;
      balance = owed - paid;
    }
    return { payments, interest };
  };
  let payment =
    r === 0 ? Math.ceil(cents / months) : Math.ceil((cents * r) / (1 - (1 + r) ** -months));
  if ((run(payment, 0).payments.at(-1) ?? 0) > payment) payment += 1;
  const { payments, interest } = run(payment, Math.round(extra * 100));
  return {
    payment: payment / 100,
    periods: payments.length,
    interest: interest / 100,
    total: (cents + interest) / 100,
    finalPayment: (payments.at(-1) ?? 0) / 100,
    payments,
  };
}

export const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);
export const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
export const download = (page: Page) => page.getByRole("button", { name: "Download CSV" });
export const yearShown = (page: Page) => field(page, "Year shown");
export const scheduleRows = (page: Page) => page.locator('[role="region"] tbody tr');

/**
 * An English finance page's server HTML: the calculator opens in USD (the "en" locale has no
 * region), its default result is in dollars, the worked example is in the same currency, and no
 * amount anywhere on the page is in euros or pounds.
 */
export async function expectServerHtmlInUsd(
  request: APIRequestContext,
  path: string,
  expected: { readonly result: string; readonly value: string; readonly example: string },
): Promise<void> {
  const html = await (await request.get(path)).text();
  expect(html).toMatch(/<option value="USD" selected[^>]*>/);
  expect(html).not.toMatch(/<option value="(?!USD")[A-Z]{3}" selected/);
  expect(html).toContain(`data-result="${expected.result}">${expected.value}<`);
  const example = html.match(/data-section="worked-example"(.*?)<\/section>/s)?.[1] ?? "";
  expect(example).toContain(expected.example);
  expect(example).not.toMatch(/[€£]/);
  expect(html).not.toMatch(/[€£]/);
}

// Playwright's WebKit reports one style-src-attr violation per <select> under the enforced CSP
// (see compound-interest.spec.ts): the checks drop exactly those reports in WebKit and count them.
const WEBKIT_SELECT_REPORT =
  "Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive of the Content Security Policy.";

const isWebkit = (page: Page) => page.context().browser()?.browserType().name() === "webkit";

/** Opens `path` with `hash`, waits for hydration and collects console problems. */
export async function openTool(page: Page, path: string, hash: string): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return;
    if (message.text() === WEBKIT_SELECT_REPORT && isWebkit(page)) return;
    problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(`${path}${hash}`);
  await waitForIsland(page);
  return problems;
}

export const waitForIsland = (page: Page) =>
  page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));

/**
 * Sources are https links, the page notice is there (the finance or tax one unless `notice` is
 * given), axe passes in both modes, CSP is clean.
 */
export async function expectTrustworthyPage(
  page: Page,
  cspViolations: readonly CspViolation[],
  notice: RegExp = /not financial (?:or tax )?advice/,
): Promise<void> {
  const sources = page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]");
  const hrefs = await sources
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(3);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);
  await expect(page.getByRole("note")).toContainText(notice);
  await expect(page.locator("main")).not.toContainText("{{");

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  const webkit = isWebkit(page);
  const selectReports = cspViolations.filter(
    (v) =>
      webkit &&
      v.effectiveDirective === "style-src-attr" &&
      v.blockedURI === "inline" &&
      v.sample === "",
  );
  expect(selectReports.length).toBe(webkit ? await page.locator("select").count() : 0);
  expect(cspViolations.filter((v) => !selectReports.includes(v))).toEqual([]);
}

/** Clicks Download CSV and returns the file's lines (UTF-8 BOM checked and removed). */
export async function saveCsv(page: Page, file: string): Promise<string[]> {
  const pending = page.waitForEvent("download");
  await download(page).click();
  const saved: Download = await pending;
  expect(saved.suggestedFilename()).toBe(file);
  const bytes = readFileSync(await saved.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.subarray(3).toString("utf8").split("\r\n");
  // No currency symbols, "." decimals, ISO dates, whatever the page locale.
  expect(lines.join("\n")).not.toMatch(/[$€£₹]/);
  return lines;
}

/** Sum of one CSV column in cents, header and trailing empty line skipped. */
export function csvCents(lines: readonly string[], column: number): number {
  return lines
    .slice(1, -1)
    .reduce((sum, line) => sum + Math.round(Number(line.split(",")[column]) * 100), 0);
}

/** No sideways page scroll at 360 px; only the schedule scrolls inside its region. */
export async function expectFitsNarrowScreen(
  page: Page,
  path: string,
  hash: string,
): Promise<void> {
  await page.setViewportSize({ width: 360, height: 800 });
  await openTool(page, path, hash);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  const tooWide = await page.evaluate(() =>
    [...document.querySelectorAll("main *")]
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth)
      .filter((el) => !el.closest(".scroll, [role='region']"))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
  );
  expect(tooWide).toEqual([]);
}

/** The fragment as an object. */
export const fragment = (page: Page) =>
  Object.fromEntries(new URLSearchParams(new URL(page.url()).hash.slice(1)));
