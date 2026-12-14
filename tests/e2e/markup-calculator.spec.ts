import type { Page } from "@playwright/test";
import {
  arabicStrings,
  arPercent,
  expectArabicPage,
  expectServerCurrencySar,
  FSI,
  labelStart,
  PDI,
  sar,
} from "./helpers/arabic";
import { expect, test } from "./helpers/fixtures";
import {
  expectFitsNarrowScreen,
  expectServerHtmlInUsd,
  expectTrustworthyPage,
  fragment,
  money,
  openTool,
  result,
  waitForIsland,
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The markup calculator's built page: a selling price from a cost and a markup (rounded
// half up to the minor unit), the markup from a cost and a price, a cost from a price, validation,
// the keyboard, 0- and 3-decimal currencies, the share link, the network check, axe and the narrow
// layout. Expected values are written out here from the formulas, independent of src/lib.
const PAGE = "/markup-calculator/";
const USD = "#v=1&c=USD";

const amount = (page: Page, name: string) =>
  page.getByRole("spinbutton", { name: new RegExp(`^${name}`) });
const cost = (page: Page) => amount(page, "Cost");
const price = (page: Page) => amount(page, "Selling price");
const markup = (page: Page) => amount(page, "Markup \\(%\\)");
const currency = (page: Page) => page.getByLabel("Currency", { exact: true });
const mode = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });

/** `minor × num / den` rounded half up, in whole minor units (all values positive). */
const halfUp = (minor: number, num: number, den: number) =>
  Math.floor((2 * minor * num + den) / (2 * den));

const pct = new Intl.NumberFormat("en-US", {
  style: "unit",
  unit: "percent",
  maximumFractionDigits: 3,
});

test("shows the markup page: sections, computed figures, sources, notice", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Markup Calculator: Selling Price From Cost and Markup");
  await expect(page.getByRole("heading", { level: 1, name: "Markup Calculator" })).toBeVisible();
  for (const name of [
    "How it works",
    "The formulas",
    "Markup vs margin",
    "Limits",
    "Sources",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The worked example, computed at build time: 25 % on 80 is 100, a 20 % margin.
  await expect(page.locator("main")).toContainText("a selling price of $100.00");

  // The conversion table, computed at build time from the frontmatter markups.
  const rows = page
    .locator("h2", { hasText: "Markup vs margin" })
    .locator("xpath=following-sibling::table[2]/tbody/tr");
  expect((await rows.allTextContents()).map((row) => row.replace(/\s+/g, ""))).toEqual([
    "10%9.091%",
    "20%16.667%",
    "25%20%",
    "50%33.333%",
    "75%42.857%",
    "100%50%",
  ]);

  // Defaults: a 25 % markup on a cost of 80.
  await expect(mode(page, "Selling price")).toBeChecked();
  await expect(result(page, "price")).toHaveText("$100.00");
  await expect(result(page, "profit")).toHaveText("$20.00");
  await expect(result(page, "markup")).toHaveText("25%");
  await expect(result(page, "margin")).toHaveText("20%");
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);

  await expectTrustworthyPage(page, cspViolations);
  expect(problems).toEqual([]);
});

test("works out a price, the markup and a cost", async ({ page }) => {
  const problems = await openTool(page, PAGE, USD);
  // 19.99 × 1.333 = 26.64667 → 26.65.
  await cost(page).fill("19.99");
  await markup(page).fill("33.3");
  const cents = halfUp(1999, 1333, 1000);
  expect(cents).toBe(2665);
  await expect(result(page, "price")).toHaveText(money.format(cents / 100));
  await expect(result(page, "markup")).toHaveText(pct.format(((cents - 1999) / 1999) * 100));

  await mode(page, "Markup").check();
  await expect(markup(page)).toHaveCount(0);
  await cost(page).fill("45");
  await price(page).fill("75");
  await expect(result(page, "markup")).toHaveText(pct.format((30 / 45) * 100));
  await expect(result(page, "margin")).toHaveText("40%");

  // A markup above -100 % never reads as -100 %: (0.01 − 2000) / 2000 = -99.9995 % shows -99.999 %.
  await cost(page).fill("2000");
  await price(page).fill("0.01");
  await expect(result(page, "markup")).toHaveText("-99.999%");
  await expect(result(page, "markup")).not.toHaveText("-100%");

  // Cost from a price: 19.99 / 1.3 = 15.3769… → 15.38.
  await mode(page, "Cost").check();
  await price(page).fill("19.99");
  await markup(page).fill("30");
  await expect(result(page, "cost")).toHaveText(money.format(halfUp(1999, 10, 13) / 100));

  // A negative markup is a loss: 0.05 × 0.5 = 0.025 → 0.03, half up.
  await mode(page, "Selling price").check();
  await cost(page).fill("0.05");
  await markup(page).fill("-50");
  await expect(result(page, "price")).toHaveText("$0.03");
  await expect(result(page, "message")).toContainText("makes a loss");
  expect(problems).toEqual([]);
});

test("shows specific errors next to the field and hides stale results", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await mode(page, "Markup").check();
  await cost(page).fill("0");
  await expect(
    page.getByText("Enter a cost above 0. There is no markup on a cost of 0."),
  ).toBeVisible();
  await expect(cost(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "markup")).toHaveCount(0);

  await mode(page, "Selling price").check();
  await cost(page).fill("10");
  await markup(page).fill("-100");
  await expect(
    page.getByText(
      "Enter a markup from -99.999 to 100,000. A markup of -100% would mean a selling price of 0.",
    ),
  ).toBeVisible();
  await markup(page).fill("50");
  await cost(page).fill("1000000000");
  await expect(
    page.getByText("This gives an amount over 1,000,000,000. Change the percentage."),
  ).toBeVisible();
  await cost(page).fill("-1");
  await expect(page.getByText("Enter a number from 0 to 1,000,000,000.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
});

test("works with the keyboard and announces the result", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await cost(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("80");
  await page.keyboard.press("Tab");
  await expect(markup(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("50");
  await expect(result(page, "price")).toHaveText("$120.00");
  await expect(page.locator("[data-announcer]")).toHaveText("Selling price: $120.00.");
  // Arrow keys move through the modes.
  await mode(page, "Selling price").focus();
  await page.keyboard.press("ArrowRight");
  await expect(mode(page, "Markup")).toBeChecked();
});

test("rounds to a currency's minor unit: JPY 0 decimals, KWD 3", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await currency(page).focus();
  await currency(page).selectOption("JPY");
  await cost(page).fill("999");
  await markup(page).fill("12.5");
  // 999 × 1.125 = 1123.875 → 1124 yen.
  await expect(result(page, "price")).toHaveText("¥1,124");

  await currency(page).selectOption("KWD");
  await cost(page).fill("0.001");
  await markup(page).fill("50");
  // 1 fils × 1.5 = 1.5 → 2 fils.
  await expect(result(page, "price")).toHaveText(
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "KWD",
      minimumFractionDigits: 3,
    }).format(0.002),
  );
  await cost(page).fill("0.0015");
  await expect(page.getByText("Use at most 3 decimal places.")).toBeVisible();
});

test("the share link restores every input, the mode included", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await mode(page, "Markup").check();
  await cost(page).fill("7.125");
  await price(page).fill("9.5");
  await currency(page).focus();
  await currency(page).selectOption("BHD");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({ w: "percent", k: "7.125", p: "9.5", c: "BHD" });
  const shown = await result(page, "markup").textContent();

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(mode(other, "Markup")).toBeChecked();
  await expect(cost(other)).toHaveValue("7.125");
  await expect(currency(other)).toHaveValue("BHD");
  await expect(result(other, "markup")).toHaveText(shown ?? "");
  await other.close();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(mode(page, "Selling price")).toBeChecked();
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await cost(page).fill("23456");
    await markup(page).fill("37.5");
    await expect(result(page, "price")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, USD);
});

// --- The Arabic page -----------------------------------------------------------------
// /ar/markup-calculator/ in Arabic, right to left: the reviewed strings, SAR in the server HTML and
// the worked example, and the conversion table, whose columns keep their logical order under RTL.

const AR_PAGE = "/ar/markup-calculator/";
const AR_SAR = "#v=1&c=SAR";
const ar = arabicStrings("ui.margin.ar.json", "ui.ar.json");
const arAmount = (page: Page, key: string) =>
  page.getByRole("spinbutton", { name: labelStart(ar(key)) });
/** The frontmatter `chart` of ar.md, as markups in percent; each margin is m / (1 + m). */
const CHART = [10, 20, 25, 50, 75, 100];

test("opens the Arabic island in SAR in its server HTML", async ({ request }) => {
  await expectServerCurrencySar(request, AR_PAGE);
});

test("paints the Arabic range error's -100% left to right, minus first", async ({ page }) => {
  await openTool(page, AR_PAGE, AR_SAR);
  await arAmount(page, "pr.cost").fill("10");
  await arAmount(page, "mu.percent").fill("-100");
  // The literal negative number sits in LRI…PDI with an ASCII hyphen-minus.
  const error = page.getByText("\u2066-100%\u2069", { exact: false });
  await expect(error).toBeVisible();
  await expect(error).toContainText(ar("mu.error.range").split(" ").slice(0, 2).join(" "));
  const order = await error.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent?.indexOf("\u2066-100%\u2069") ?? -1;
      if (at < 0) continue;
      const rect = (offset: number) => {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        return range.getBoundingClientRect();
      };
      // Left and right edges of "-", "1", "0", "0", "%", in that logical order.
      return [1, 2, 3, 4, 5].map((i) => {
        const { left, right } = rect(at + i);
        return { char: node.textContent?.[at + i], left, right };
      });
    }
    return null;
  });
  expect(order, "no text node holds the isolated -100%").not.toBeNull();
  // Painted "-100%", not "100%-": left edges increase in logical order, minus, digits, percent sign.
  // Left edges only: WebKit's glyph boxes overlap by about 1 px ("-" 248.7–255.7, "1" 254.7–263.7).
  const lefts = (order ?? []).map(({ left }) => left);
  expect(
    lefts.length === 5 && lefts.every((left, i) => i === 0 || left > (lefts[i - 1] ?? left)),
    `glyph edges: ${JSON.stringify(order)}`,
  ).toBe(true);
});

for (const width of [360, 768, 1280] as const) {
  test.describe(`in Arabic at ${width} px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
    });

    test("hydrates in Arabic, matches the SAR worked example, links its siblings, passes axe", async ({
      page,
    }) => {
      const problems = await openTool(page, AR_PAGE, AR_SAR);
      await expectArabicPage(
        page,
        "حساب نسبة الربح من التكلفة: سعر البيع من التكلفة",
        "حاسبة نسبة الربح من التكلفة",
      );
      await expect(
        page.getByRole("radio", { name: ar("pr.mode.price"), exact: true }),
      ).toBeChecked();
      // A 25 % markup on 80 is a price of 100 and a 20 % margin, in SAR.
      await arAmount(page, "pr.cost").fill("80");
      await arAmount(page, "mu.percent").fill("25");
      await expect(result(page, "price")).toHaveText(sar.format(100));
      await expect(result(page, "margin")).toHaveText(arPercent.format(20));
      const example = page.locator('[data-section="worked-example"]');
      await expect(example).toContainText(`${FSI}${sar.format(100)}${PDI}`);
      await expect(example).not.toContainText("€");
      const prose = page.locator('[data-section="how-it-works"]');
      const hrefs = await prose
        .locator("a")
        .evaluateAll((links) =>
          links
            .map((link) => link.getAttribute("href") ?? "")
            .filter((href) => href.startsWith("/")),
        );
      // The margin page first, then break-even, then the hub, then the VAT page from Limits.
      expect(hrefs).toEqual([
        "/ar/profit-margin-calculator/",
        "/ar/break-even-calculator/",
        "/ar/business/",
        "/ar/vat-calculator/",
      ]);
      expect(problems).toEqual([]);
    });

    test("keeps the conversion table's logical column order under RTL", async ({ page }) => {
      await openTool(page, AR_PAGE, AR_SAR);
      const table = page.locator('[data-section="how-it-works"] table').nth(1);
      const headers = table.locator("thead th");
      await expect(headers).toHaveText(["نسبة الربح من التكلفة", "هامش الربح"]);
      // Right to left, the first column (the markup) is the rightmost one, as the text reads.
      const [first, second] = [
        await headers.nth(0).boundingBox(),
        await headers.nth(1).boundingBox(),
      ];
      expect(first && second && first.x > second.x).toBe(true);
      const rows = table.locator("tbody tr");
      await expect(rows).toHaveCount(CHART.length);
      for (const [index, markup] of CHART.entries()) {
        const cells = rows.nth(index).locator("td");
        await expect(cells.nth(0)).toHaveText(`${FSI}${arPercent.format(markup)}${PDI}`);
        await expect(cells.nth(1)).toHaveText(
          `${FSI}${arPercent.format((markup / (100 + markup)) * 100)}${PDI}`,
        );
      }
      // The instruction names the column, with no direction word.
      const instruction = page.getByText("ابدأ من عمود «هامش الربح»", { exact: false });
      await expect(instruction).toBeVisible();
      await expect(instruction).not.toContainText(/اليمين|اليسار/);
    });
  });
}

test("opens in USD in its server HTML, the worked example's currency", async ({ request }) => {
  await expectServerHtmlInUsd(request, PAGE, {
    result: "price",
    value: "$100.00",
    example: "$80.00",
  });
});
