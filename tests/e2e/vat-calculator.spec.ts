/// <reference types="node" />
import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import {
  arabicStrings,
  expectArabicPage,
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

// The VAT calculator's built page: the server-rendered default (the worked example), add
// and remove VAT at stored rates in euro, yen, Swiss franc and Bahraini dinar, a custom rate, the
// source and "rates checked" line, a country the dataset lacks reported (never swapped), a
// malformed link replaced, the loading and error states of the rates chunk, the keyboard, the
// share link, the next step, the network check, axe and the narrow layout. Expected figures are
// worked out here from the stored rates: VAT = amount × rate ÷ 100 (add) or amount × rate ÷
// (100 + rate) (remove), rounded half up to the minor unit, independent of src/lib.
const PAGE = "/vat-calculator/";
const RATES_CHUNK = /\/_astro\/rates\.[\w-]+\.js$/;

const amount = (page: Page) => page.getByRole("spinbutton", { name: /amount/ });
const country = (page: Page) => page.getByLabel("Country", { exact: true });
const rateType = (page: Page) => page.getByLabel("Rate", { exact: true });
const customRate = (page: Page) => page.getByRole("spinbutton", { name: "VAT rate (%)" });
const currency = (page: Page) => page.getByLabel("Currency", { exact: true });
/** The currency list holds every currency once focused, as when a visitor opens it. */
async function chooseCurrency(page: Page, code: string): Promise<void> {
  await currency(page).focus();
  await currency(page).selectOption(code);
}
const mode = (page: Page, name: "Add VAT" | "Remove VAT (reverse VAT)") =>
  page.getByRole("radio", { name, exact: true });

/**
 * The VAT on `minor` units at `rate` (a decimal string), rounded half up: rate as num / den, and
 * on a gross amount the rate's share of 100 + rate.
 */
function vatMinor(minor: number, rate: string, remove = false): number {
  const [whole = "", decimals = ""] = rate.split(".");
  const num = BigInt(whole + decimals);
  const den = 100n * 10n ** BigInt(decimals.length);
  const d = remove ? den + num : den;
  const n = BigInt(minor) * num;
  return Number((2n * n + d) / (2n * d));
}

const money = (code: string, minor: number, digits = 2) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(
    minor / 10 ** digits,
  );

test("server-renders the worked example: £100 plus 20% UK VAT is £120", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/data-result="net"[^>]*>£100\.00</);
  expect(html).toMatch(/data-result="vat"[^>]*>£20\.00</);
  expect(html).toMatch(/data-result="gross"[^>]*>£120\.00</);
  expect(html).toContain("£100.00 plus 20% VAT is £120.00.");
  expect(html).toMatch(/data-result="checked"[^>]*>Rates checked [A-Z][a-z]+ \d{1,2}, \d{4}\.</);
  // The rates dataset is never in the page: only the default country's rows are.
  expect(html).not.toContain("Consumption tax (national and local)");
});

test("shows the page: sections, worked example, sources, notice and the default result", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page).toHaveTitle("VAT Calculator: Add or Remove VAT (UK 20% or Any Rate)");
  await expect(page.getByRole("heading", { level: 1, name: "VAT Calculator" })).toBeVisible();
  await expect(page.getByRole("note")).toContainText(
    "It is not financial or tax advice: check which rate applies with your tax authority.",
  );
  for (const name of [
    "How to use the calculator",
    "How it works",
    "How to add VAT to a price",
    "Reverse VAT calculator: remove VAT from a price",
    "Limits",
    "Sources",
    "Your numbers stay on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(mode(page, "Add VAT")).toBeChecked();
  await expect(amount(page)).toHaveValue("100");
  await expect(country(page)).toHaveValue("GB");
  await expect(rateType(page)).toHaveValue("standard");
  await expect(result(page, "gross")).toHaveText("£120.00");
  await expect(result(page, "vat")).toHaveText("£20.00");
  // "Source: <publisher>, <linked title>." The publisher is plain text; only the title is a link.
  await expect(result(page, "source")).toContainText(
    "Value added tax, standard rate: 20%. Source: HM Revenue & Customs (GOV.UK), VAT rates. Rates checked ",
  );
  await expect(result(page, "source").getByRole("link")).toHaveText("VAT rates");
  await expect(result(page, "source").getByRole("link")).toHaveAttribute(
    "href",
    "https://www.gov.uk/vat-rates",
  );
  await expect(result(page, "crosscheck")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);
  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("adds and removes VAT at stored rates in each currency's minor unit", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  // Germany, 19 %: 49.99 → VAT 9.4981, rounded to 9.50. EU rows show the TEDB cross-check.
  await country(page).selectOption("DE");
  await expect(rateType(page)).toHaveValue("standard");
  await amount(page).fill("49.99");
  const de = vatMinor(4999, "19");
  expect(de).toBe(950);
  await expect(result(page, "vat")).toHaveText(money("EUR", de));
  await expect(result(page, "gross")).toHaveText(money("EUR", 4999 + de));
  await expect(result(page, "crosscheck")).toContainText("Taxes in Europe Database (TEDB)");
  await expect(result(page, "source")).toContainText(
    "Value added tax, standard rate: 19%. Source: European Commission (Your Europe), List of VAT rates applied in EU member countries. Rates checked ",
  );
  await expect(result(page, "source").getByRole("link")).toHaveText(
    "List of VAT rates applied in EU member countries",
  );

  // France, super-reduced 2.1 %, remove from 10.00: VAT 1000 × 21 / 1021 = 20.57 cents → 21.
  await mode(page, "Remove VAT (reverse VAT)").check();
  await country(page).selectOption("FR");
  await rateType(page).selectOption("super-reduced");
  await amount(page).fill("10");
  const fr = vatMinor(1000, "2.1", true);
  expect(fr).toBe(21);
  await expect(result(page, "vat")).toHaveText(money("EUR", fr));
  await expect(result(page, "net")).toHaveText(money("EUR", 1000 - fr));
  await expect(result(page, "message")).toHaveText(
    `${money("EUR", 1000)} including 2.1% VAT is ${money("EUR", 1000 - fr)} before VAT.`,
  );

  // Japan: the consumption tax, in whole yen. Remove from ¥1,100 at 10 % → ¥100.
  await country(page).selectOption("JP");
  await expect(page.getByText("Tax: Consumption tax (national and local).")).toBeVisible();
  await amount(page).fill("1100");
  await expect(result(page, "vat")).toHaveText(money("JPY", vatMinor(1100, "10", true), 0));
  await expect(result(page, "net")).toHaveText("¥1,000");
  await expect(result(page, "rounding")).toContainText("The consumption tax amount is rounded");

  // Switzerland, reduced 3.8 % (accommodation), its label as the hint: add on CHF 250.
  await mode(page, "Add VAT").check();
  await country(page).selectOption("CH");
  await rateType(page).selectOption("reduced-2");
  await expect(page.getByText("Special rate: accommodation services")).toBeVisible();
  await amount(page).fill("250");
  await expect(result(page, "vat")).toHaveText(money("CHF", vatMinor(25_000, "3.8")));

  // Bahrain, three decimals: remove from BHD 1.000 at 10 % → 90.9 fils, rounded to 91.
  await mode(page, "Remove VAT (reverse VAT)").check();
  await country(page).selectOption("BH");
  await amount(page).fill("1");
  const bh = vatMinor(1000, "10", true);
  expect(bh).toBe(91);
  await expect(result(page, "vat")).toHaveText(money("BHD", bh, 3));
  await expect(result(page, "net")).toHaveText(money("BHD", 1000 - bh, 3));
  await expect(page.locator("main")).not.toContainText("NaN");
  expect(problems).toEqual([]);
});

test("works out a custom rate in the chosen currency, unchecked against any source", async ({
  page,
}) => {
  await openTool(page, PAGE, "");
  await country(page).selectOption("custom");
  // It starts from the rate and currency shown, so nothing changes yet.
  await expect(customRate(page)).toHaveValue("20");
  await expect(currency(page)).toHaveValue("GBP");
  await expect(result(page, "gross")).toHaveText("£120.00");
  await customRate(page).fill("8.875");
  await chooseCurrency(page, "USD");
  const usd = vatMinor(10_000, "8.875");
  expect(usd).toBe(888);
  await expect(result(page, "vat")).toHaveText(money("USD", usd));
  await expect(result(page, "gross")).toHaveText(money("USD", 10_000 + usd));
  await expect(result(page, "source")).toHaveText(
    "Custom rate: the rate you entered. It is not checked against any source.",
  );
  // A tie: 0.25 at 10 % is 2.5 cents, rounded half up to 3.
  await customRate(page).fill("10");
  await amount(page).fill("0.25");
  await expect(result(page, "vat")).toHaveText("$0.03");
  await expect(result(page, "gross")).toHaveText("$0.28");

  await customRate(page).fill("100.5");
  await expect(page.getByText("Enter a rate from 0 to 100.")).toBeVisible();
  await expect(customRate(page)).toHaveAttribute("aria-invalid", "true");
  await customRate(page).fill("1.23456");
  await expect(page.getByText("Use at most 4 decimal places.")).toBeVisible();
  await expect(result(page, "gross")).toHaveCount(0);
});

test("validates the amount", async ({ page }) => {
  await openTool(page, PAGE, "");
  await amount(page).fill("-5");
  await expect(page.getByText("Enter an amount from 0 to 1,000,000,000.")).toBeVisible();
  await amount(page).fill("10.555");
  await expect(page.getByText("Use at most 2 decimal places.")).toBeVisible();
  await amount(page).fill("");
  await expect(page.getByText("Enter a number.")).toBeVisible();
  await expect(amount(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "gross")).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
});

test("reports a country the rates list lacks, and replaces a malformed link value", async ({
  page,
}) => {
  // Well-formed but not in the dataset: kept, reported, no result, its option disabled.
  await openTool(page, PAGE, "#v=1&k=US");
  await expect(
    page.getByText(
      "United States is not in the rates list. Choose another country or a custom rate.",
    ),
  ).toBeVisible();
  await expect(country(page)).toHaveValue("US");
  await expect(country(page).locator('option[value="US"]')).toBeDisabled();
  await expect(result(page, "gross")).toHaveCount(0);
  await expect(page.getByText("Some values in the link were not valid.")).toHaveCount(0);
  await country(page).selectOption("IE");
  await expect(result(page, "gross")).toHaveText(money("EUR", 10_000 + vatMinor(10_000, "23")));

  // A rate type the country does not have: reported on the rate field.
  await page.goto(`${PAGE}#v=1&k=DK&t=reduced-1`);
  await waitForIsland(page);
  await expect(
    page.getByText("This rate is not in the rates list for Denmark. Choose another rate."),
  ).toBeVisible();

  // Malformed: replaced with the default, and the page says so.
  await page.goto(`${PAGE}#v=1&k=gb&m=both`);
  await waitForIsland(page);
  await expect(page.getByText("Some values in the link were not valid.")).toBeVisible();
  await expect(country(page)).toHaveValue("GB");
  await expect(mode(page, "Add VAT")).toBeChecked();
  await expect(result(page, "gross")).toHaveText("£120.00");
});

test("works with the keyboard and announces the result", async ({ page }) => {
  await openTool(page, PAGE, "");
  await mode(page, "Add VAT").focus();
  await page.keyboard.press("ArrowRight");
  await expect(mode(page, "Remove VAT (reverse VAT)")).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(amount(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("60");
  await page.keyboard.press("Tab");
  await expect(country(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(rateType(page)).toBeFocused();
  await expect(result(page, "net")).toHaveText("£50.00");
  await expect(page.locator("[data-announcer]")).toHaveText("Net amount (excluding VAT): £50.00.");
});

test("the share link restores every input, the next step carries the net amount, Reset clears", async ({
  page,
}) => {
  // Fake timers that still run in real time, so the fragment's sync delay can be run past.
  await page.clock.install();
  await openTool(page, PAGE, "");
  await mode(page, "Remove VAT (reverse VAT)").check();
  await amount(page).fill("120");
  await rateType(page).selectOption("reduced-1");
  await expect
    .poll(() => fragment(page))
    .toEqual({ v: "1", a: "120", m: "remove", t: "reduced-1" });
  const net = money("GBP", 12_000 - vatMinor(12_000, "5", true));
  await expect(result(page, "net")).toHaveText(net);

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(mode(other, "Remove VAT (reverse VAT)")).toBeChecked();
  await expect(amount(other)).toHaveValue("120");
  await expect(rateType(other)).toHaveValue("reduced-1");
  await expect(result(other, "net")).toHaveText(net);
  await other.close();

  // The next step: the profit margin calculator, with the net amount as its price.
  const next = page.locator(".next-step").getByRole("link", { name: "Profit Margin Calculator" });
  await expect(next).toHaveAttribute("href", /^\/profit-margin-calculator\/#.*\bp=114\.29\b/);
  await expect(next).toHaveAttribute("href", /\bc=GBP\b/);

  // A custom rate is shared with its currency; a dataset rate never is.
  await country(page).selectOption("custom");
  await customRate(page).fill("7.25");
  await chooseCurrency(page, "USD");
  await expect
    .poll(() => fragment(page))
    .toEqual({ v: "1", a: "120", m: "remove", k: "custom", r: "7.25", c: "USD" });

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(amount(page)).toHaveValue("100");
  await expect(country(page)).toHaveValue("GB");
  expect(new URL(page.url()).hash).toBe("");
  await page.clock.runFor(1000);
  expect(new URL(page.url()).hash).toBe("");
});

test("shows a loading state while the rates load and an error when they fail", async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(RATES_CHUNK, async (route) => {
    await held;
    await route.continue();
  });
  await openTool(page, PAGE, "#v=1&k=JP");
  await expect(result(page, "status")).toHaveText("Loading the VAT rates…");
  await expect(page.locator("section.results")).toHaveAttribute("aria-busy", "true");
  release();
  await expect(result(page, "vat")).toHaveText("¥10");
  await expect(page.locator("section.results")).toHaveAttribute("aria-busy", "false");

  const failing = await page.context().newPage();
  await failing.route(RATES_CHUNK, (route) => route.abort());
  await openTool(failing, PAGE, "#v=1&k=JP");
  await expect(result(failing, "status")).toHaveText(
    "The VAT rates could not be loaded. Check your connection and reload the page, or enter a custom rate.",
  );
  await expect(failing.locator("section.results")).toHaveAttribute("aria-busy", "false");
  // The UK rows came with the page, so the default still works without the chunk.
  await country(failing).selectOption("GB");
  await expect(result(failing, "gross")).toHaveText("£120.00");
  await expect(failing.locator("main")).not.toContainText("NaN");
  await failing.close();
});

test("makes no request carrying user data; the rates chunk is a plain static file", async ({
  page,
}) => {
  const chunk = page.waitForRequest(RATES_CHUNK);
  await openTool(page, PAGE, "#v=1&a=4321.09&k=DE");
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
    await country(page).selectOption("custom");
    await customRate(page).fill("12.5");
    await expect(result(page, "gross")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "#v=1&k=CH&t=reduced-1");
});

// --- The Arabic page -----------------------------------------------------------------
// /ar/vat-calculator/ in Arabic, right to left: the UAE's standard rate in AED by default (the
// page's worked example), every dataset text the island shows in its reviewed Arabic (tax names,
// rate labels, authorities, source titles marked «(بالإنجليزية)» unless the page is Arabic), a
// share link that leaves the UAE out, a custom rate in SAR, and the related and next-step cards.

const AR_PAGE = "/ar/vat-calculator/";
const ar = arabicStrings("ui.vat.ar.json", "ui.ar.json");
const arText: { names: Record<string, string>; titles: Record<string, string> } = JSON.parse(
  readFileSync("src/tools/vat-calculator/dataset-text.ar.json", "utf8"),
);
/** An amount as the Arabic page writes it: `ar` with Western digits. */
const arMoney = (code: string, value: number) =>
  new Intl.NumberFormat("ar", {
    style: "currency",
    currency: code,
    numberingSystem: "latn",
  }).format(value);
/** An element's text without format characters (LRM, RLM, FSI, PDI): what the reader sees. */
const shown = (locator: Locator) =>
  locator.evaluate((node) =>
    (node.textContent ?? "")
      .replace(/\p{Cf}/gu, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
const plain = (text: string) =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
const arAmount = (page: Page) => page.getByRole("spinbutton", { name: /^المبلغ/ });
const arCountry = (page: Page) => page.getByLabel(ar("vt.country"), { exact: true });
const arRateType = (page: Page) => page.getByLabel(ar("vt.rateType"), { exact: true });

test("server-renders the Arabic worked example: 100 AED plus 5% is 105 AED", async ({
  request,
}) => {
  const html = await (await request.get(AR_PAGE)).text();
  const value = (key: string) =>
    plain(new RegExp(`data-result="${key}"[^>]*>([^<]*)<`).exec(html)?.[1] ?? "");
  expect(value("net")).toBe(plain(arMoney("AED", 100)));
  expect(value("vat")).toBe(plain(arMoney("AED", 5)));
  expect(value("gross")).toBe(plain(arMoney("AED", 105)));
  expect(html).toMatch(/<option value="AE" selected/);
  expect(html).toContain('<meta name="robots" content="noindex">');
});

for (const width of [360, 768, 1280] as const) {
  test.describe(`in Arabic at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test("hydrates in Arabic, matches the AED worked example, keeps hints to two lines, passes axe", async ({
      page,
    }) => {
      const problems = await openTool(page, AR_PAGE, "");
      await expectArabicPage(
        page,
        "حساب الضريبة: إضافة ضريبة القيمة المضافة واستخراجها",
        "حاسبة ضريبة القيمة المضافة",
      );
      for (const count of await hintLineCounts(page)) expect(count).toBeLessThanOrEqual(2);
      await expect(arCountry(page)).toHaveValue("AE");
      await expect.poll(() => shown(result(page, "gross"))).toBe(plain(arMoney("AED", 105)));
      await expect
        .poll(() => shown(result(page, "message")))
        .toBe(
          `المبلغ ${plain(arMoney("AED", 100))} مضافاً إليه ضريبة القيمة المضافة بنسبة 5% يساوي ${plain(arMoney("AED", 105))}`,
        );
      // The source line: the authority in Arabic, then the translated title as the only link.
      const source = result(page, "source");
      await expect
        .poll(() => shown(source))
        .toContain(
          `${ar("vt.source").replace("{authority}", arText.names["Federal Tax Authority (UAE)"] ?? "")} ${arText.titles.VAT}.`,
        );
      await expect(source.getByRole("link")).toHaveText(arText.titles.VAT ?? "");
      const example = page.locator('[data-section="worked-example"]');
      await expect(example).toContainText(`${FSI}${arMoney("AED", 105)}${PDI}`);
      await expect(example).not.toContainText("£");

      // The result labels stay inside their row.
      for (const label of await page.locator(".item dt").all())
        expect(
          await label.evaluate((node) => node.scrollWidth - node.clientWidth),
        ).toBeLessThanOrEqual(0);

      // Related: the Business tools in Arabic, number to words on its English page, marked.
      await expectToolCards(page, "related", [
        "/ar/profit-margin-calculator/",
        "/ar/markup-calculator/",
        "/ar/break-even-calculator/",
        "/number-to-words/",
      ]);
      await expect(page.locator("section.next-step").getByRole("link")).toHaveAttribute(
        "href",
        /^\/ar\/profit-margin-calculator\/#/,
      );
      expect(problems).toEqual([]);
    });
  });
}

test("shows Bahrain, Japan and Oman in Arabic: 3-decimal dinar, consumption tax, rate labels", async ({
  page,
}) => {
  await openTool(page, AR_PAGE, "");
  await page.getByRole("radio", { name: ar("vt.mode.remove"), exact: true }).check();
  await arAmount(page).fill("105");
  await arCountry(page).selectOption("BH");
  // 105 including 10%: VAT 105 × 10 ÷ 110 = 9.545, net 95.455 (fils, three decimals).
  await expect.poll(() => shown(result(page, "vat"))).toBe(plain(arMoney("BHD", 9.545)));
  await expect.poll(() => shown(result(page, "net"))).toBe(plain(arMoney("BHD", 95.455)));
  const source = result(page, "source");
  // The Bahrain page is in Arabic, so its title has no language mark.
  await expect(source.getByRole("link")).toHaveText(arText.titles["VAT FAQs (Arabic)"] ?? "");
  await expect
    .poll(() => shown(source))
    .toContain(arText.names["National Bureau for Revenue (Bahrain)"]);
  await expect.poll(() => shown(source)).not.toContain("(بالإنجليزية)");

  await arCountry(page).selectOption("JP");
  // The country's hint names its tax, isolated inside the sentence.
  await expect
    .poll(() => shown(page.locator("p.hint", { hasText: "ضريبة الاستهلاك" })))
    .toBe("نوع الضريبة: ضريبة الاستهلاك (الوطنية والمحلية)");
  await arRateType(page).selectOption("reduced-1");
  const label =
    "Food and drink excluding alcoholic drink and dining out; newspapers issued twice a week or more, by subscription";
  await expect(page.getByText(arText.names[label] ?? label, { exact: true })).toBeVisible();
  await expect.poll(() => shown(page.locator(".item dt").nth(1))).toBe("ضريبة الاستهلاك بنسبة 8%");

  await arCountry(page).selectOption("OM");
  await arRateType(page).selectOption("zero");
  const zero = "For example, exports, essential goods (513 items) and international transport";
  await expect(page.getByText(arText.names[zero] ?? zero, { exact: true })).toBeVisible();
  // 105 rial at the zero rate: no VAT, in thousandths (baisa).
  await expect.poll(() => shown(result(page, "vat"))).toBe(plain(arMoney("OMR", 0)));
  // No English text anywhere, in the island included.
  await expectArabicPage(
    page,
    "حساب الضريبة: إضافة ضريبة القيمة المضافة واستخراجها",
    "حاسبة ضريبة القيمة المضافة",
  );
});

test("leaves the UAE out of an Arabic share link, restores another country, works out a custom rate in SAR", async ({
  page,
}) => {
  await openTool(page, AR_PAGE, "");
  await arAmount(page).fill("200");
  await expect.poll(() => fragment(page)).toEqual({ v: "1", a: "200" });
  await openTool(page, AR_PAGE, "#v=1&k=GB");
  await expect(arCountry(page)).toHaveValue("GB");
  await expect.poll(() => shown(result(page, "gross"))).toBe(plain(arMoney("GBP", 120)));

  await arCountry(page).selectOption("custom");
  await page.getByRole("spinbutton", { name: labelStart(ar("vt.rate")) }).fill("8.875");
  const currency = page.getByLabel(ar("ln.currency"), { exact: true });
  await currency.focus();
  await currency.selectOption("SAR");
  await expect.poll(() => shown(result(page, "vat"))).toBe(plain(sar.format(8.88)));
  await expect(result(page, "source")).toHaveText(ar("vt.custom"));
  // A custom rate has no tax name: the results call it «الضريبة», never the Latin "VAT".
  await expect
    .poll(() => shown(result(page, "message")))
    .toContain(`مضافاً إليه ${ar("vt.tax")} بنسبة 8.875%`);
  await expect.poll(() => shown(result(page, "rounding"))).toContain(`مبلغ ${ar("vt.tax")}`);
  await expect(page.locator("section.results")).not.toContainText("VAT");
});
