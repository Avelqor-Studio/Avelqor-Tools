import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, openTool } from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// Text compare's built page: the computed example, comparing as you type, the options, both
// views, folding, Swap, Copy and Download differences, the texts kept out of the address,
// storage and every request, the keyboard, axe, the hub listing and the narrow layout. Expected
// figures are worked by hand (the same texts as the unit tests).
const PAGE = "/text-compare/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const original = (page: Page) => field(page, "Original text");
const changed = (page: Page) => field(page, "Changed text");
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const table = (page: Page) => page.locator("table.diff");

const OLD = "The cat sat.\nOn the mat.\nAll day.";
const NEW = "The dog sat.\nOn the mat.\nAll day.\nThen it slept.";

/** Replaces the clipboard with a recorder, so Copy differences can be read back. */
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

/**
 * Puts a long text in a box as one paste does, in a single input event. fill() inserts a
 * multi-line text in steps, each one compared, which is not what a paste does.
 */
const paste = (box: Locator, value: string) =>
  box.evaluate((area, text) => {
    (area as HTMLTextAreaElement).value = text;
    area.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
  }, value);

const copied = (page: Page) =>
  page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);

test("shows the page: sections, computed example, sources, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page).toHaveTitle("Text Compare: Diff Checker to Find Differences in Two Texts");
  await expect(page.getByRole("heading", { level: 1, name: "Text Compare" })).toBeVisible();
  for (const name of [
    "How to use the text compare tool",
    "How the texts are compared",
    "Ignore case and ignore extra spaces",
    "Using it as a diff checker for code and data",
    "Unified diff format",
    "Words, characters and lines",
    "Limits",
    "Sources",
    "Your text stays on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const main = page.locator("main");
  // Line 1 changed, the late-fee line removed, the expenses line added.
  await expect(main).toContainText("In the example, 2 lines are removed, 2 added and 4 unchanged");
  await expect(main).toContainText("In line 1, “30” removed and “14 calendar” added");
  await expect(main).toContainText("74 words");
  await expect(main).toContainText("69 words");
  const blocks = main.locator(".prose > pre");
  await expect(blocks).toHaveCount(3);
  await expect(blocks.nth(2)).toContainText("@@ -1,6 +1,6 @@");
  await expect(blocks.nth(2)).toContainText(
    "-A late fee of 2% a month applies to any amount unpaid after the due date.",
  );
  await expect(main).not.toContainText("{{");

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(4);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("serves empty texts and zero counts before any text is typed", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  for (const key of ["removed", "added", "unchanged"]) {
    expect(html).toMatch(new RegExp(`data-result="${key}"[^>]*>0<`));
  }
  expect(html).toMatch(/data-result="message"[^>]*>Type or paste two texts to compare them\.</);
  expect(html).toMatch(/data-meta="original"[^>]*>0 words, 0 characters, 0 lines</);
});

test("compares as you type, side by side, with the changed words marked", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const problems = await openTool(page, PAGE, "");
  await original(page).fill(OLD);
  await changed(page).fill(NEW);
  await expect(result(page, "removed")).toHaveText("1");
  await expect(result(page, "added")).toHaveText("2");
  await expect(result(page, "unchanged")).toHaveText("2");
  await expect(result(page, "message")).toHaveText(
    "1 line removed, 2 lines added, 2 lines unchanged.",
  );
  await expect(page.locator('[data-meta="changed"]')).toHaveText(
    "11 words, 48 characters, 4 lines",
  );
  await expect(table(page)).toHaveAttribute("data-view", "side");
  await expect(table(page).locator("del.mark")).toHaveText(["cat"]);
  await expect(table(page).locator("ins.mark")).toHaveText(["dog"]);
  // The unpaired added line has no partner on the original side.
  const last = table(page).locator("tbody tr").last();
  await expect(last.locator("td.empty")).toHaveCount(3);
  await expect(last.locator('[data-side="new"]')).toHaveText("Then it slept.");
  // Announced once typing pauses.
  await expect(page.locator("[data-announcer]")).toHaveText(
    "1 line removed, 2 lines added, 2 lines unchanged.",
  );

  await page.getByRole("radio", { name: "Inline" }).check();
  await expect(table(page)).toHaveAttribute("data-view", "inline");
  await expect(table(page).locator("tbody tr")).toHaveCount(5);
  await expect(table(page).locator('[data-side="old"]')).toHaveText(["The cat sat."]);
  expect(problems).toEqual([]);
});

test("passes axe with differences shown, in both views and both themes", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTool(page, PAGE, "");
  const lines = Array.from({ length: 30 }, (_, i) => `Line ${i + 1}`);
  await original(page).fill(lines.join("\n"));
  await changed(page).fill(lines.map((line, i) => (i === 14 ? "Line 15 edited" : line)).join("\n"));
  await expect(result(page, "removed")).toHaveText("1");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.getByRole("radio", { name: "Side by side" }).check();
    await expectNoAxeViolations(page);
    await page.getByRole("radio", { name: "Inline" }).check();
    await expectNoAxeViolations(page);
  }
});

test("ignores case and extra spaces when asked, and says what differed", async ({ page }) => {
  await openTool(page, PAGE, "");
  await original(page).fill("Hello  World\nsecond line");
  await changed(page).fill("hello world\r\nsecond line\n");
  await expect(result(page, "removed")).toHaveText("1");
  await page.getByLabel("Ignore case").check();
  await expect(result(page, "removed")).toHaveText("1");
  await page.getByLabel("Ignore extra spaces").check();
  await expect(result(page, "removed")).toHaveText("0");
  await expect(result(page, "message")).toHaveText(
    "The texts are identical apart from case and extra spaces.",
  );
  await expect(table(page)).toHaveCount(0);
  await page.getByLabel("Ignore case").uncheck();
  await expect(result(page, "message")).toHaveText(
    "1 line removed, 1 line added, 1 line unchanged.",
  );
  await changed(page).fill("Hello World\nsecond line");
  await expect(result(page, "message")).toHaveText(
    "The texts are identical apart from extra spaces.",
  );
});

test("folds long unchanged stretches and opens one on request", async ({ page }) => {
  await openTool(page, PAGE, "");
  const lines = Array.from({ length: 40 }, (_, i) => `Line ${i + 1}`);
  await original(page).fill(lines.join("\n"));
  await changed(page).fill(lines.map((line, i) => (i === 19 ? "Line 20 edited" : line)).join("\n"));
  await expect(result(page, "unchanged")).toHaveText("39");
  // 19 lines before the change keep 3; 20 after keep 3.
  await expect(button(page, "Show 16 unchanged lines")).toBeVisible();
  await expect(button(page, "Show 17 unchanged lines")).toBeVisible();
  // The first row is a fold spanning every column: the text columns still get the width.
  const widths = await table(page)
    .locator("tbody tr:not(.fold)")
    .first()
    .locator("td")
    .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().width));
  const text = Math.max(...widths);
  for (const width of widths.filter((w) => w !== text && w < text / 2)) {
    expect(width).toBeLessThan(80);
  }
  expect(text).toBeGreaterThan(widths[0] ?? 0);
  await button(page, "Show 16 unchanged lines").click();
  await expect(button(page, "Show 16 unchanged lines")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Compared lines" })).toBeFocused();
  await expect(table(page).getByText("Line 1", { exact: true }).first()).toBeVisible();
});

test("swaps the texts, says when they are identical, and clears them", async ({ page }) => {
  await openTool(page, PAGE, "");
  await original(page).fill(OLD);
  await changed(page).fill(NEW);
  await button(page, "Swap texts").click();
  await expect(original(page)).toHaveValue(NEW);
  await expect(changed(page)).toHaveValue(OLD);
  await expect(result(page, "removed")).toHaveText("2");
  await expect(result(page, "added")).toHaveText("1");

  await changed(page).fill(NEW);
  await expect(result(page, "message")).toHaveText("The texts are identical.");
  await expect(table(page)).toHaveCount(0);

  await button(page, "Clear texts").click();
  await expect(original(page)).toHaveValue("");
  await expect(changed(page)).toHaveValue("");
  await expect(original(page)).toBeFocused();
  await expect(result(page, "message")).toHaveText("Type or paste two texts to compare them.");
});

test("copies and downloads the differences as a unified diff", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  const status = page.locator(".actions .status");
  await original(page).fill(OLD);
  // Nothing is compared while a box is empty, so there is nothing to copy yet.
  await expect(result(page, "message")).toHaveText("Type or paste the changed text to compare.");
  await expect(table(page)).toHaveCount(0);
  await button(page, "Copy differences").click();
  await expect(status).toHaveText("Type or paste the changed text to compare.");
  await changed(page).fill(OLD);
  await button(page, "Copy differences").click();
  await expect(status).toHaveText("There are no differences to copy or save.");

  await changed(page).fill(NEW);
  const expected = [
    "--- original.txt",
    "+++ changed.txt",
    "@@ -1,3 +1,4 @@",
    "-The cat sat.",
    "+The dog sat.",
    " On the mat.",
    " All day.",
    "+Then it slept.",
    "",
  ].join("\n");
  await button(page, "Copy differences").click();
  await expect(page.getByText("Differences copied.")).toBeVisible();
  expect(await copied(page)).toEqual([expected]);

  const pending = page.waitForEvent("download");
  await button(page, "Download differences").click();
  const saved = await pending;
  expect(saved.suggestedFilename()).toBe("text-compare.diff");
  expect(readFileSync(await saved.path(), "utf8")).toBe(expected);
  await expect(page.getByText("Differences saved as text-compare.diff.")).toBeVisible();
});

test("compares long texts once the paste lands", async ({ page }) => {
  await openTool(page, PAGE, "");
  const lines = Array.from({ length: 5000 }, (_, i) => `Line ${i + 1} of a long document.`);
  await paste(original(page), lines.join("\n"));
  await paste(
    changed(page),
    lines.map((line, i) => (i % 500 === 0 ? `${line} Edited.` : line)).join("\n"),
  );
  await expect(result(page, "removed")).toHaveText("10");
  await expect(result(page, "added")).toHaveText("10");
  await expect(result(page, "unchanged")).toHaveText("4,990");
});

test("keeps the texts out of the address, storage and every request", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  const marker = "quokka-marker-7f3a";
  await expectNoUserDataRequests(page, async () => {
    await original(page).fill(`Private draft ${marker} stays here.`);
    await changed(page).fill(`Private draft ${marker} stays put.`);
    await expect(result(page, "removed")).toHaveText("1");
    await button(page, "Copy differences").click();
    const pending = page.waitForEvent("download");
    await button(page, "Download differences").click();
    await pending;
  });
  expect(page.url()).not.toContain(marker);
  expect(new URL(page.url()).hash).toBe("");
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(stored).not.toContain(marker);
  await page.reload();
  await expect(original(page)).toHaveValue("");
  await expect(changed(page)).toHaveValue("");
});

test("works by keyboard: type both texts, options, view, fold", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openTool(page, PAGE, "");
  await original(page).focus();
  await page.keyboard.type("one\ntwo");
  await page.keyboard.press("Tab");
  await expect(changed(page)).toBeFocused();
  await page.keyboard.type("one\nthree");
  await expect(result(page, "removed")).toHaveText("1");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Ignore case")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Ignore case")).toBeChecked();
  await page.getByRole("radio", { name: "Side by side" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(table(page)).toHaveAttribute("data-view", "inline");
  await expect(page.getByRole("region", { name: "Compared lines" })).toHaveAttribute(
    "tabindex",
    "0",
  );
});

test("opens in the inline view on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openTool(page, PAGE, "");
  await expect(page.getByRole("radio", { name: "Inline" })).toBeChecked();
  await original(page).fill(OLD);
  await changed(page).fill(NEW);
  await expect(table(page)).toHaveAttribute("data-view", "inline");
});

test("is listed on the Text tools hub and on the word counter", async ({ page }) => {
  await page.goto("/text/");
  await expect(
    page.locator("main").getByRole("link", { name: "text compare", exact: true }),
  ).toHaveAttribute("href", PAGE);
  await page.goto("/word-counter/");
  await expect(
    page
      .locator("main")
      .getByRole("link", { name: /Text Compare/ })
      .first(),
  ).toHaveAttribute("href", PAGE);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "");
  await original(page).fill(`${"A very long line without many breaks ".repeat(20)}\nshort`);
  await changed(page).fill(`${"A very long line without many breaks ".repeat(19)}end\nshort`);
  await expect(result(page, "removed")).toHaveText("1");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
