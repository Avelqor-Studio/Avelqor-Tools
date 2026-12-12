import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The number to words page's built page: the default number in the server HTML, each style,
// currency, British "and" and letter case, the messages, Copy words, the share link and Reset,
// the keyboard, the network check, axe, the hub listing and the narrow layout. Expected words are
// written by hand (the same numbers as the unit tests).
const PAGE = "/number-to-words/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const number = (page: Page) => field(page, "Number");
const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const words = (page: Page) => page.locator('[data-result="words"]');
const read = (page: Page) => page.locator('[data-result="read"]');
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const isWebkit = (page: Page) => page.context().browser()?.browserType().name() === "webkit";
const british = (page: Page) => page.getByRole("checkbox", { name: /British style/ });

/** Replaces the clipboard with a recorder, so Copy words and Copy link can be read back. */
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
  "How to use the number to words converter",
  "How to write a check amount in words",
  "Writing an amount in words for an invoice or contract",
  "“And” in British and American English",
  "Hyphens and capital letters",
  "How large numbers are named",
  "Decimals and negative numbers",
  "Limits",
  "Sources",
  "Your numbers stay on your device",
  "Frequently asked questions",
];

test("shows the page: sections, computed example, sources, notice, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page.getByRole("heading", { level: 1, name: "Number to Words" })).toBeVisible();
  for (const name of SECTIONS) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const main = page.locator("main");
  await expect(main).toContainText(
    "one thousand two hundred thirty-four dollars and fifty-six cents",
  );
  await expect(main).toContainText("One thousand two hundred thirty-four and 56/100");
  await expect(main).toContainText(
    "1,234.56 becomes “one thousand two hundred thirty-four point five six”",
  );
  await expect(main).toContainText("two thousand and three");
  await expect(main).toContainText("1,000,000,000,000,000,000");
  await expect(main).not.toContainText("{{");
  await expect(page.getByRole("note")).toContainText("Compare the words with the figures");

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(3);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  // WebKit reports an empty inline style on a native select (the Letter case field), as on the
  // barcode generator; anything else fails.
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

test("serves the default number in words in the server HTML", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(
    /data-result="words"[^>]*>one thousand two hundred thirty-four point five six</,
  );
  expect(html).toMatch(/data-result="read"[^>]*>Read as 1,234\.56</);
});

test("writes each style, currency, and and letter case as you type", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  await expect(words(page)).toHaveText("one thousand two hundred thirty-four point five six");

  await number(page).fill("1,000,005.50");
  await expect(read(page)).toHaveText("Read as 1,000,005.50");
  await expect(words(page)).toHaveText("one million five point five zero");

  await radio(page, "Amount").check();
  await expect(words(page)).toHaveText("one million five dollars and fifty cents");
  await field(page, "Currency").selectOption("GBP");
  await expect(words(page)).toHaveText("one million five pounds and fifty pence");
  await british(page).check();
  await expect(words(page)).toHaveText("one million and five pounds and fifty pence");

  await page.getByRole("checkbox", { name: /End with/ }).check();
  await expect(words(page)).toHaveText("one million and five pounds and fifty pence only");

  // A check never takes the British "and" or "only": "and" comes before the cents.
  await radio(page, "Check amount").check();
  await expect(field(page, "Currency")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /End with/ })).toHaveCount(0);
  await expect(british(page)).toBeDisabled();
  await expect(words(page)).toHaveText("one million five and 50/100");
  await field(page, "Letter case").selectOption("sentence");
  await expect(words(page)).toHaveText("One million five and 50/100");
  await field(page, "Letter case").selectOption("upper");
  await expect(words(page)).toHaveText("ONE MILLION FIVE AND 50/100");
  await field(page, "Letter case").selectOption("title");
  await number(page).fill("21");
  await expect(words(page)).toHaveText("Twenty-One and 00/100");
  await expect(page.getByText(/The amount line of a US check/)).toBeVisible();

  await expect(page.locator("[data-announcer]")).toHaveText("Words: Twenty-One and 00/100.");
  expect(problems).toEqual([]);
});

test("shows a message under the number and removes the words", async ({ page }) => {
  await openTool(page, PAGE, "");
  const cases: ReadonlyArray<readonly [string, string]> = [
    ["", "Enter a number."],
    ["12 apples", "Enter a number in digits, such as 1,234.56."],
    [
      "1,5",
      "Use a point for decimals. Commas and spaces only separate thousands, in groups of 3 digits.",
    ],
    ["1".repeat(22), "Enter a number with at most 21 digits before the point."],
  ];
  for (const [value, message] of cases) {
    await number(page).fill(value);
    await expect(page.getByText(message)).toBeVisible();
    await expect(number(page)).toHaveAttribute("aria-invalid", "true");
    await expect(words(page)).toHaveCount(0);
    await expect(button(page, "Copy words")).toBeDisabled();
  }

  await number(page).fill("£12");
  await radio(page, "Amount").check();
  await expect(page.getByText(/starts with £, but Currency is set to US dollar/)).toBeVisible();
  await radio(page, "Words").check();
  await number(page).fill("1.500");
  await expect(words(page)).toHaveText("one point five zero zero");
  await expect(page.locator('[data-result="hint"]')).toHaveText(
    "The point is read as a decimal point. If you meant 1,500, type it without the point.",
  );

  await number(page).fill("-12.345");
  await expect(words(page)).toHaveText("minus twelve point three four five");
  await radio(page, "Amount").check();
  await expect(page.getByText(/An amount of money has at most 2 digits/)).toBeVisible();
  await number(page).fill("1.500");
  await expect(
    page.getByText(/Round it to 2 decimal places, or choose Words\. .*If you meant 1,500/),
  ).toBeVisible();
  await number(page).fill("-12.34");
  await expect(page.getByText(/An amount of money can't be negative here/)).toBeVisible();
  await number(page).fill("12.34");
  await expect(words(page)).toHaveText("twelve dollars and thirty-four cents");
});

test("Copy words, the share link, an edit and Reset", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await number(page).fill("2,500");
  await radio(page, "Check amount").check();
  await field(page, "Letter case").selectOption("sentence");
  await button(page, "Copy words").click();
  await expect(page.getByText("Words copied.")).toBeVisible();
  // Typing and copying the words never write the inputs to the address.
  expect(new URL(page.url()).hash).toBe("");

  await button(page, "Copy link").click();
  await expect
    .poll(() => fragment(page))
    .toEqual({ v: "1", n: "2,500", s: "check", l: "sentence" });
  expect(await copied(page)).toEqual(["Two thousand five hundred and 00/100", page.url()]);

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(number(restored)).toHaveValue("2,500");
  await expect(radio(restored, "Check amount")).toBeChecked();
  await expect(words(restored)).toHaveText("Two thousand five hundred and 00/100");
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await field(page, "Letter case").selectOption("upper");
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // An invalid number makes no link.
  await number(page).fill("abc");
  await button(page, "Copy link").click();
  await expect(page.getByText("Fix the number to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await button(page, "Reset").click();
  await expect(number(page)).toHaveValue("1234.56");
  await expect(radio(page, "Words")).toBeChecked();
  await expect(british(page)).not.toBeChecked();
  await expect(words(page)).toHaveText("one thousand two hundred thirty-four point five six");

  const broken = await page.context().newPage();
  await broken.goto(`${PAGE}#v=1&n=42&s=poem`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await expect(radio(broken, "Words")).toBeChecked();
  await expect(words(broken)).toHaveText("forty-two");
  await broken.close();
});

test("works by keyboard: the number, the style, then Copy words", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await number(page).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("90");
  await expect(words(page)).toHaveText("ninety");
  await radio(page, "Words").focus();
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "Amount")).toBeChecked();
  await expect(words(page)).toHaveText("ninety dollars");
  const copy = button(page, "Copy words");
  await copy.focus();
  await page.keyboard.press("Enter");
  expect(await copied(page)).toEqual(["ninety dollars"]);
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await expectNoUserDataRequests(page, async () => {
    await number(page).fill("987654321");
    await radio(page, "Amount").check();
    await expect(words(page)).toContainText("nine hundred eighty-seven million");
    await button(page, "Copy words").click();
    await button(page, "Copy link").click();
  });
});

test("is listed on the Text hub and linked from the text tools and the VAT calculator", async ({
  page,
}) => {
  await page.goto("/text/");
  await expect(page.getByRole("link", { name: /Number to Words/ }).first()).toBeVisible();
  for (const path of ["/word-counter/", "/text-compare/", "/vat-calculator/"]) {
    await page.goto(path);
    await expect(
      page
        .locator("main")
        .getByRole("link", { name: /Number to Words/ })
        .first(),
    ).toHaveAttribute("href", PAGE);
  }
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "");
});
