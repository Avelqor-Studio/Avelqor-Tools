import type { Locator, Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectToolsPanelInViewport } from "./helpers/menu-panels";
import { expectNoUserDataRequests } from "./helpers/network";

// The average calculator's built page: the default result in the server HTML, a list typed and
// pasted, the decimal places, the comma note, the weighted average with rows edited, added and
// removed, the messages, Copy result, the share link and Reset, the keyboard, the network check,
// axe, the School hub, the grade and GPA pages' links, the header's Tools panel and the narrow
// layout. Expected figures are worked out by hand (the same numbers as the unit tests).
const PAGE = "/average-calculator/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const numbers = (page: Page) => field(page, "Numbers");
const cell = (page: Page, column: "Value" | "Weight", row: number) =>
  page.getByLabel(`${column}, row ${row}`, { exact: true });
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const isWebkit = (page: Page) => page.context().browser()?.browserType().name() === "webkit";

/**
 * Puts a long text in a box as one paste does, in a single input event: fill() inserts a
 * multi-line text in steps, which is not what a paste does.
 */
const paste = (box: Locator, value: string) =>
  box.evaluate((area, text) => {
    (area as HTMLTextAreaElement).value = text;
    area.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
  }, value);

/** Replaces the clipboard with a recorder, so Copy result and Copy link can be read back. */
async function recordClipboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __copied: string[] };
    w.__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          w.__copied.push(value);
        },
      },
    });
  });
}

const copied = (page: Page) =>
  page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);

const SECTIONS = [
  "How to use the average calculator",
  "How to find the mean (average)",
  "How to find the median",
  "How to find the mode",
  "Range, minimum and maximum",
  "Mean or median: which average to use",
  "How to calculate a weighted average",
  "Entering or pasting your numbers",
  "Limits",
  "Sources",
  "Your numbers stay on your device",
  "Frequently asked questions",
];

test("shows the page: sections, computed example, sources, links, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page.getByRole("heading", { level: 1, name: "Average Calculator" })).toBeVisible();
  for (const name of SECTIONS) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const main = page.locator("main");
  // 7 + 4 + 15 + 2 + 9 + 4 = 41; ÷ 6 = 6.833…; sorted 2 4 4 7 9 15, (4 + 7) ÷ 2 = 5.5.
  await expect(main).toContainText("the mean is 41 ÷ 6 = 6.83");
  await expect(main).toContainText("(4 + 7) ÷ 2 = 5.5");
  // 50 in place of 15: 76 ÷ 6 = 12.67.
  await expect(main).toContainText("76 ÷ 6 = 12.67");
  // 3.20 × 10 + 3.45 × 12 + 2.95 × 8 = 97; ÷ 30 = 3.23.
  await expect(main).toContainText("97.00 ÷ 30 = 3.23 a gallon");
  await expect(main).not.toContainText("{{");
  await expect(page.locator(".notice")).toHaveCount(0);
  for (const [name, href] of [
    ["grade calculator", "/grade-calculator/"],
    ["GPA calculator", "/gpa-calculator/"],
  ] as const) {
    await expect(main.getByRole("link", { name, exact: true }).first()).toHaveAttribute(
      "href",
      href,
    );
  }

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(4);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  // WebKit reports an empty inline style on a native select, as on the barcode generator;
  // anything else fails.
  const webkit = isWebkit(page);
  const webkitSelects = cspViolations.filter(
    (v) =>
      webkit &&
      v.effectiveDirective === "style-src-attr" &&
      v.blockedURI === "inline" &&
      v.sample === "",
  );
  expect(cspViolations.filter((v) => !webkitSelects.includes(v))).toEqual([]);
  expect(problems).toEqual([]);
});

test("passes axe in the dark theme on the weighted average", async ({ page }) => {
  await openTool(page, PAGE, "");
  await radio(page, "Weighted average").check();
  await expect(result(page, "weighted")).toHaveText("3.23");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
});

test("serves the default result in the server HTML", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/data-result="mean"[^>]*>6\.83</);
  expect(html).toMatch(/data-result="median"[^>]*>5\.5</);
  expect(html).toMatch(/data-result="mode"[^>]*>4</);
  expect(html).toContain("Mean: 41 ÷ 6 = 6.83, rounded.");
});

test("works out a typed list, a pasted column and the decimal places", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  await expect(result(page, "mean")).toHaveText("6.83");

  await numbers(page).fill("10, 20; 30 40");
  await expect(result(page, "mean")).toHaveText("25");
  await expect(result(page, "median")).toHaveText("25");
  await expect(result(page, "mode")).toHaveText("No mode");
  await expect(result(page, "range")).toHaveText("30");
  await expect(result(page, "count")).toHaveText("4");
  await expect(result(page, "sorted")).toHaveText("Sorted: 10, 20, 30, 40.");
  await expect(page.locator("[data-announcer]")).toHaveText(
    "Mean: 25; median: 25; mode: No mode; range: 30; count: 4; sum: 100.",
  );

  // Two spreadsheet columns: 1 to 150, and 4 and 2 by turns, tab-separated with Windows line ends.
  const rows = Array.from({ length: 150 }, (_, i) => `${i + 1}\t${i % 2 ? "2" : "4"}`);
  await paste(numbers(page), rows.join("\r\n"));
  // 1 + … + 150 = 11,325, plus 75 × 4 + 75 × 2 = 450: 11,775 over 300 numbers.
  await expect(result(page, "count")).toHaveText("300");
  await expect(result(page, "sum")).toHaveText("11,775");
  await expect(result(page, "mean")).toHaveText("39.25");
  // 2 and 4 each appear 75 times in the second column and once in the first.
  await expect(result(page, "mode")).toHaveText("2, 4");
  await expect(result(page, "sorted")).toHaveCount(0);

  await numbers(page).fill("1, 2, 2");
  await field(page, "Decimal places").selectOption("4");
  // 5 ÷ 3 = 1.6667.
  await expect(result(page, "mean")).toHaveText("1.6667");
  await field(page, "Decimal places").selectOption("0");
  await expect(result(page, "mean")).toHaveText("2");

  await numbers(page).fill("1,500 2");
  await expect(result(page, "count")).toHaveText("3");
  await expect(result(page, "comma")).toContainText("1,500 counts as 1 and 500");
  expect(problems).toEqual([]);
});

test("works out a weighted average as you edit, add and remove rows", async ({ page }) => {
  await openTool(page, PAGE, "");
  await radio(page, "Weighted average").check();
  await expect(numbers(page)).toHaveCount(0);
  await expect(result(page, "weighted")).toHaveText("3.23");
  await expect(result(page, "total-weight")).toHaveText("30");

  // 2 more gallons at 3.20: 97 + 6.4 = 103.4; ÷ 32 = 3.23125 → 3.23.
  await cell(page, "Weight", 1).fill("12");
  await expect(result(page, "weighted")).toHaveText("3.23");
  await button(page, "Add row").click();
  await expect(cell(page, "Value", 4)).toBeFocused();
  await cell(page, "Value", 4).fill("4");
  await cell(page, "Weight", 4).fill("8");
  // 103.4 + 32 = 135.4; ÷ 40 = 3.385 → 3.39.
  await expect(result(page, "weighted")).toHaveText("3.39");

  await button(page, "Remove row 1").click();
  await expect(cell(page, "Value", 1)).toBeFocused();
  await expect(cell(page, "Value", 1)).toHaveValue("3.45");
  // 41.4 + 23.6 + 32 = 97; ÷ 28 = 3.4642… → 3.46.
  await expect(result(page, "weighted")).toHaveText("3.46");
  await expect(page.locator("[data-announcer]")).toHaveText(
    "Weighted average: 3.46 (total weight 28).",
  );
});

test("shows a message on the list, the row or all rows, and removes the result", async ({
  page,
}) => {
  await openTool(page, PAGE, "");
  await numbers(page).fill("4, five, 6");
  await expect(page.getByText("“five” is not a number.")).toBeVisible();
  await expect(numbers(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "mean")).toHaveCount(0);
  await expect(button(page, "Copy result")).toBeDisabled();
  await numbers(page).fill("");
  await expect(page.getByText("Enter at least one number.")).toBeVisible();

  await radio(page, "Weighted average").check();
  await cell(page, "Weight", 2).fill("-1");
  await expect(page.getByText("Enter a weight of 0 or more.")).toBeVisible();
  await expect(cell(page, "Weight", 2)).toHaveAttribute("aria-invalid", "true");
  await expect(cell(page, "Value", 2)).not.toHaveAttribute("aria-invalid", "true");
  await cell(page, "Weight", 2).fill("");
  await expect(page.getByText("Enter a weight for this value.")).toBeVisible();
  await cell(page, "Weight", 2).fill("12");
  await expect(result(page, "weighted")).toHaveText("3.23");

  for (const row of [1, 2, 3]) await cell(page, "Weight", row).fill("0");
  await expect(page.getByText("The weights add up to 0.")).toBeVisible();
});

test("Copy result, the share link, an edit and Reset", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await numbers(page).fill("3.5, -2, 3.5 & 9");
  await expect(page.getByText("“&” is not a number.")).toBeVisible();
  await numbers(page).fill("3.5, -2, 3.5, 9");
  await button(page, "Copy result").click();
  await expect(page.getByText("Result copied.")).toBeVisible();
  // Typing and copying the result never write the inputs to the address.
  expect(new URL(page.url()).hash).toBe("");

  await field(page, "Decimal places").selectOption("3");
  await button(page, "Copy link").click();
  await expect
    .poll(() => fragment(page))
    .toMatchObject({ v: "1", r: "3", d: "3", x: "3.5, -2, 3.5, 9", a0: "3.20", w2: "8" });
  // 14 ÷ 4 = 3.5; sorted −2 3.5 3.5 9.
  expect(await copied(page)).toEqual([
    "Mean: 3.5; median: 3.5; mode: 3.5; range: 11; count: 4; sum: 14",
    page.url(),
  ]);

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(numbers(restored)).toHaveValue("3.5, -2, 3.5, 9");
  await expect(field(restored, "Decimal places")).toHaveValue("3");
  await expect(result(restored, "mean")).toHaveText("3.5");
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await numbers(page).fill("3.5, -2, 3.5, 10");
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // Invalid inputs make no link.
  await numbers(page).fill("abc");
  await button(page, "Copy link").click();
  await expect(page.getByText("Fix the highlighted fields to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await button(page, "Reset").click();
  await expect(numbers(page)).toHaveValue("7, 4, 15, 2, 9, 4");
  await expect(result(page, "mean")).toHaveText("6.83");

  const broken = await page.context().newPage();
  await broken.goto(`${PAGE}#v=1&m=weighted&r=1&a1=5&w1=2&d=2`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await expect(cell(broken, "Value", 2)).toHaveValue("5");
  await expect(result(broken, "weighted")).toHaveText("5");
  await broken.close();
});

test("works by keyboard: the mode, a row, then Copy result", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await radio(page, "Mean, median and mode").focus();
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "Weighted average")).toBeChecked();
  await cell(page, "Weight", 3).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("18");
  // 32 + 41.4 + 2.95 × 18 = 126.5; ÷ 40 = 3.1625 → 3.16.
  await expect(result(page, "weighted")).toHaveText("3.16");
  const copy = button(page, "Copy result");
  await copy.focus();
  await page.keyboard.press("Enter");
  expect(await copied(page)).toEqual(["Weighted average: 3.16 (total weight 40)"]);
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await expectNoUserDataRequests(page, async () => {
    await numbers(page).fill("1234.5, 6789.25, 1234.5");
    await expect(result(page, "mode")).toHaveText("1234.5");
    await radio(page, "Weighted average").check();
    await cell(page, "Value", 1).fill("8642.75");
    await button(page, "Copy result").click();
    await button(page, "Copy link").click();
  });
});

test("is on the School hub and linked from the grade and GPA calculators", async ({ page }) => {
  await page.goto("/school/");
  await expect(page.getByRole("heading", { level: 1, name: "School tools" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Average Calculator/ }).first()).toBeVisible();
  // The related card on each page, and the link in its text: "average calculator" in the grade
  // page's Limits, "weighted average" under the GPA formula.
  for (const [path, anchor] of [
    ["/grade-calculator/", "average calculator"],
    ["/gpa-calculator/", "weighted average"],
  ] as const) {
    await page.goto(path);
    const main = page.locator("main");
    await expect(main.getByRole("link", { name: /Average Calculator/ }).first()).toHaveAttribute(
      "href",
      PAGE,
    );
    await expect(main.getByRole("link", { name: anchor, exact: true })).toHaveAttribute(
      "href",
      PAGE,
    );
  }
});

test.describe("the header's Tools panel with the School group", () => {
  test.skip(({ isMobile }) => isMobile, "the phone sheet has its own tests");

  test("lists the three school tools and stays inside the viewport", async ({ page }) => {
    await expectToolsPanelInViewport(page, PAGE);
    const school = page
      .locator("#site-nav .mega .group")
      .filter({ has: page.locator(".hub-name", { hasText: "School" }) });
    await expect(school.locator("a.tool-link")).toHaveText([
      "Average Calculator",
      "GPA Calculator",
      "Grade Calculator",
    ]);
  });
});

test("fits a 360 px screen with no sideways page scroll, weighted average on", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "#v=1&m=weighted&r=1&a0=123456789012.123456&w0=100");
});

test("fits a 360 px screen with a long list", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, `#v=1&r=1&x=${"123456789.5,".repeat(40)}`);
});
