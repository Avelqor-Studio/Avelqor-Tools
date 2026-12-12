import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, openTool } from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The word counter's built page: typing and pasting update the counts, Clear text, an invalid
// speed, Copy results and Download results, the text kept out of the address, storage and every
// request, the keyboard, axe, the hub listing and the narrow layout. Expected figures are worked
// by hand (the same texts as the unit tests).
const PAGE = "/word-counter/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const text = (page: Page) => field(page, "Your text");
const reading = (page: Page) => field(page, "Reading speed (words per minute)");
const aloud = (page: Page) => field(page, "Reading-aloud speed (words per minute)");
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** 8 words, 49 characters (41 without spaces), 2 sentences, 2 paragraphs. */
const SHORT = "Count these words.\n\nThen count them again, twice!";

/** Replaces the clipboard with a recorder, so Copy results can be read back. */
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

test("shows the page: sections, computed example, sources, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page).toHaveTitle("Word Counter: Word Count, Reading Time and Words to Pages");
  await expect(page.getByRole("heading", { level: 1, name: "Word Counter" })).toBeVisible();
  for (const name of [
    "How to use the word counter",
    "How the word count works",
    "How sentences and paragraphs are counted",
    "Characters and character limits",
    "Reading time and reading-aloud time",
    "Words to pages",
    "Limits",
    "Sources",
    "Your text stays on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const main = page.locator("main");
  // The sample: 115 words, 6 sentences, 3 paragraphs; 115 × 60 ÷ 238 = 29.0 s.
  await expect(main).toContainText("For example, 115 words take about 29 seconds to read");
  await expect(main).toContainText("The sample has 6 sentences.");
  await expect(main.locator("blockquote p")).toHaveCount(3);
  // 1,000 words: 252.1 s and 327.9 s; 5,000 words: 1,260.5 s.
  await expect(main).toContainText(
    "1,000 words take about 4 minutes 12 seconds to read silently and 5 minutes 28 seconds to read aloud",
  );
  const table = main.locator("table").filter({ hasText: "Pages, single-spaced" });
  await expect(table.locator("tbody tr")).toHaveCount(8);
  await expect(table.locator("tbody tr").last()).toHaveText(
    /5,000\s*10\.0\s*20\.0\s*21 minutes 1 second/,
  );
  await expect(main).toContainText("About 915 words, at the average reading-aloud speed");
  await expect(main).not.toContainText("{{");

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(6);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("serves zero counts before any text is typed", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  for (const key of ["words", "characters", "characters-no-spaces", "sentences", "paragraphs"]) {
    expect(html).toMatch(new RegExp(`data-result="${key}"[^>]*>0<`));
  }
  expect(html).toMatch(/data-result="reading"[^>]*>0 seconds</);
  expect(html).toMatch(/data-result="pages-double"[^>]*>0\.0</);
});

test("counts as you type, and a long paste once it lands", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  await text(page).pressSequentially("Count these words.");
  await expect(result(page, "words")).toHaveText("3");
  await expect(result(page, "sentences")).toHaveText("1");

  await text(page).fill(SHORT);
  await expect(result(page, "words")).toHaveText("8");
  await expect(result(page, "characters")).toHaveText("49");
  await expect(result(page, "characters-no-spaces")).toHaveText("41");
  await expect(result(page, "sentences")).toHaveText("2");
  await expect(result(page, "paragraphs")).toHaveText("2");
  // 8 × 60 ÷ 238 = 2.0 s; ÷ 183 = 2.6 s.
  await expect(result(page, "reading")).toHaveText("2 seconds");
  await expect(result(page, "aloud")).toHaveText("3 seconds");
  // Announced once typing pauses.
  await expect(page.locator("[data-announcer]")).toHaveText("Words: 8");

  // 60,000 words of 5 characters each, spaces included: counted once the paste lands.
  await text(page).fill("word ".repeat(60_000));
  await expect(result(page, "words")).toHaveText("60,000");
  await expect(result(page, "characters")).toHaveText("300,000");
  await expect(result(page, "characters-no-spaces")).toHaveText("240,000");
  await expect(result(page, "sentences")).toHaveText("1");
  // 252.1 minutes and 327.9 minutes, to the nearest minute.
  await expect(result(page, "reading")).toHaveText("4 hours 12 minutes");
  await expect(result(page, "aloud")).toHaveText("5 hours 28 minutes");
  await expect(result(page, "pages-single")).toHaveText("120.0");
  await expect(result(page, "pages-double")).toHaveText("240.0");

  await button(page, "Clear text").click();
  await expect(text(page)).toHaveValue("");
  await expect(text(page)).toBeFocused();
  await expect(result(page, "words")).toHaveText("0");
  expect(problems).toEqual([]);
});

test("text pasted before the island loads is counted once it does", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await held;
    await route.continue();
  });
  await page.goto(PAGE, { waitUntil: "commit" });
  await expect(text(page)).toBeAttached();
  await text(page).fill(SHORT);
  release();
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  await expect(text(page)).toHaveValue(SHORT);
  await expect(result(page, "words")).toHaveText("8");
});

test("an invalid speed shows its error and a dash, and keeps every count", async ({ page }) => {
  await openTool(page, PAGE, "");
  await text(page).fill(SHORT);
  await reading(page).fill("20");
  await expect(
    page.getByText("Enter a whole number of words per minute from 50 to 1,000."),
  ).toBeVisible();
  await expect(reading(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "reading")).toHaveText("–");
  await expect(result(page, "aloud")).toHaveText("3 seconds");
  await expect(result(page, "words")).toHaveText("8");

  await aloud(page).fill("");
  await expect(result(page, "aloud")).toHaveText("–");
  // 8 × 60 ÷ 60 = 8 s; Clear text keeps the speeds.
  await reading(page).fill("60");
  await expect(result(page, "reading")).toHaveText("8 seconds");
  await button(page, "Clear text").click();
  await expect(reading(page)).toHaveValue("60");
});

test("copies and downloads the counts, never the text", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await text(page).fill(SHORT);
  await button(page, "Copy results").click();
  await expect(page.getByText("Results copied.")).toBeVisible();
  expect(await copied(page)).toEqual([
    [
      "Words: 8",
      "Characters: 49",
      "Characters without spaces: 41",
      "Sentences: 2",
      "Paragraphs: 2",
      "Reading time: 2 seconds at 238 words per minute",
      "Reading-aloud time: 3 seconds at 183 words per minute",
      "Pages, single-spaced: 0.0",
      "Pages, double-spaced: 0.0",
    ].join("\n"),
  ]);

  const pending = page.waitForEvent("download");
  await button(page, "Download results").click();
  const saved = await pending;
  expect(saved.suggestedFilename()).toBe("word-count.csv");
  const bytes = readFileSync(await saved.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(bytes.subarray(3).toString("utf8").split("\r\n")).toEqual([
    "Measure,Value",
    "Words,8",
    "Characters,49",
    "Characters without spaces,41",
    "Sentences,2",
    "Paragraphs,2",
    "Reading time (seconds),2",
    "Reading speed (words per minute),238",
    "Reading-aloud time (seconds),3",
    "Reading-aloud speed (words per minute),183",
    '"Pages, single-spaced",0.0',
    '"Pages, double-spaced",0.0',
    "",
  ]);
  await expect(page.getByText("Results saved as word-count.csv.")).toBeVisible();
});

test("keeps the text out of the address, storage and every request", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  const marker = "quokka-marker-7f3a";
  await expectNoUserDataRequests(page, async () => {
    await text(page).fill(`Private draft ${marker} stays here.`);
    await expect(result(page, "words")).toHaveText("5");
    await button(page, "Copy results").click();
    const pending = page.waitForEvent("download");
    await button(page, "Download results").click();
    const saved = await pending;
    expect(readFileSync(await saved.path(), "utf8")).not.toContain(marker);
  });
  expect(page.url()).not.toContain(marker);
  expect(new URL(page.url()).hash).toBe("");
  expect(JSON.stringify(await copied(page))).not.toContain(marker);
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(stored).not.toContain(marker);
  // A reload empties the box.
  await page.reload();
  await expect(text(page)).toHaveValue("");
});

test("works by keyboard: type, Tab to the speeds, Clear text", async ({ page }) => {
  await openTool(page, PAGE, "");
  await text(page).focus();
  await page.keyboard.type("One two three.");
  await expect(result(page, "words")).toHaveText("3");
  // The results hold nothing to focus, so Tab goes from the text to the first speed.
  await page.keyboard.press("Tab");
  await expect(reading(page)).toBeFocused();
  const clear = button(page, "Clear text");
  await clear.focus();
  await page.keyboard.press("Enter");
  await expect(text(page)).toHaveValue("");
  await expect(text(page)).toBeFocused();
  await expect(result(page, "words")).toHaveText("0");
});

test("is listed on the Text tools hub and in the header", async ({ page }) => {
  await page.goto("/text/");
  await expect(page.getByRole("heading", { level: 1, name: "Text tools" })).toBeVisible();
  await expect(
    page.locator("main").getByRole("link", { name: "word counter", exact: true }),
  ).toHaveAttribute("href", PAGE);
  await expect(page.getByRole("link", { name: /Word Counter/ }).first()).toBeVisible();
  await page.goto("/qr-code-generator/");
  await expect(
    page
      .locator("main")
      .getByRole("link", { name: /Word Counter/ })
      .first(),
  ).toHaveAttribute("href", PAGE);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "");
});
