import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectToolsPanelInViewport } from "./helpers/menu-panels";
import { expectNoUserDataRequests } from "./helpers/network";

// The grade calculator's built page: the default course grade in the server HTML, rows added,
// edited and removed, the total-points and equal-weight cases, the messages, the final exam mode
// with its letter table, Copy result, the share link and Reset, the keyboard, the network check,
// axe, the School hub and the header's Tools panel, and the narrow layout. Expected figures are
// worked out by hand (the same numbers as the unit tests).
const PAGE = "/grade-calculator/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const cell = (page: Page, column: "Name" | "Grade" | "Weight", item: number) =>
  page.getByLabel(`${column}, item ${item}`, { exact: true });
const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const isWebkit = (page: Page) => page.context().browser()?.browserType().name() === "webkit";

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
  "How to use the grade calculator",
  "How a weighted grade is calculated",
  "Percentages or points",
  "Final grade: the score you need on your final exam",
  "Letter grades and grade points",
  "Extra credit, zeros and missing work",
  "Rounding",
  "Limits",
  "Sources",
  "Your grades stay on your device",
  "Frequently asked questions",
];

test("shows the page: sections, computed example, sources, notice, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page.getByRole("heading", { level: 1, name: "Grade Calculator" })).toBeVisible();
  for (const name of SECTIONS) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const main = page.locator("main");
  // 95 × 20 + 90 × 20 + 78 × 25 = 5,650; ÷ 65 = 86.92 %. (90 − 86.92 × 0.65) ÷ 0.35 = 95.72.
  await expect(main).toContainText("5,650 ÷ 65 = 86.92%");
  await expect(main).toContainText("you need 95.72% on the final");
  await expect(main).toContainText("59 of 110 points, or 53.64%");
  await expect(main).not.toContainText("{{");
  await expect(page.getByRole("note")).toContainText("Schools and teachers set their own");

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(3);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  await radio(page, "Final exam").check();
  await expect(result(page, "needed")).toHaveText("95.72%");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  // WebKit reports an empty inline style on a native select (the Letter scale field), as on the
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

test("serves the default course grade in the server HTML", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/data-result="grade"[^>]*>86\.92%</);
  expect(html).toMatch(/data-result="letter"[^>]*>B</);
  expect(html).toMatch(/data-result="points"[^>]*>3\.0</);
});

test("works out the course grade as you edit, add and remove rows", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  await expect(result(page, "grade")).toHaveText("86.92%");
  await expect(page.getByText("Work not graded yet has a weight of 35.")).toBeVisible();

  // The final exam graded at 80: (5,650 + 80 × 35) ÷ 100 = 84.5.
  await cell(page, "Grade", 4).fill("80");
  await expect(result(page, "grade")).toHaveText("84.5%");
  await expect(page.getByText("The weights of the graded work add up to 100.")).toBeVisible();

  await button(page, "Add item").click();
  await expect(cell(page, "Grade", 5)).toBeFocused();
  await page.keyboard.type("100");
  await cell(page, "Weight", 5).fill("100");
  // (8,450 + 10,000) ÷ 200 = 92.25: an A.
  await expect(result(page, "grade")).toHaveText("92.25%");
  await expect(result(page, "letter")).toHaveText("A");
  await field(page, "Letter scale").selectOption("plusMinus");
  await expect(result(page, "letter")).toHaveText("A−");
  await expect(result(page, "points")).toHaveText("3.7");

  await button(page, "Remove item 1").click();
  // Focus moves to the next row's grade, now item 1.
  await expect(cell(page, "Grade", 1)).toBeFocused();
  // Without homework: (1,800 + 1,950 + 2,800 + 10,000) ÷ 180 = 91.94.
  await expect(result(page, "grade")).toHaveText("91.94%");
  await expect(cell(page, "Name", 1)).toHaveValue("Quizzes");

  await expect(page.locator("[data-announcer]")).toHaveText(
    "Course grade: 91.94% (A−, 3.7 grade points).",
  );
  expect(problems).toEqual([]);
});

test("adds up points without weights, or averages the grades equally", async ({ page }) => {
  await openTool(page, PAGE, "");
  for (const item of [4, 3, 2]) await button(page, `Remove item ${item}`).click();
  await cell(page, "Grade", 1).fill("9/10");
  await cell(page, "Weight", 1).fill("");
  await button(page, "Add item").click();
  await cell(page, "Grade", 2).fill("50/100");
  await expect(result(page, "grade")).toHaveText("53.64%");
  await expect(page.getByText(/so this is total points: 59 of 110 points/)).toBeVisible();
  await cell(page, "Grade", 2).fill("50");
  await expect(result(page, "grade")).toHaveText("70%");
  await expect(page.getByText(/every grade counts the same/)).toBeVisible();
});

test("shows a message on the row or the list and removes the result", async ({ page }) => {
  await openTool(page, PAGE, "");
  const cases: ReadonlyArray<readonly [string, string]> = [
    ["B+", "Enter the grade as a percent, such as 92, or as points, such as 45/50."],
    ["5/0", "Points possible can't be 0. Enter points earned over points possible, such as 45/50."],
    ["250", "Enter a grade of at most 200%."],
  ];
  for (const [value, message] of cases) {
    await cell(page, "Grade", 1).fill(value);
    await expect(page.getByText(message)).toBeVisible();
    await expect(cell(page, "Grade", 1)).toHaveAttribute("aria-invalid", "true");
    await expect(result(page, "grade")).toHaveCount(0);
    await expect(button(page, "Copy result")).toBeDisabled();
  }
  await cell(page, "Grade", 1).fill("95");
  await cell(page, "Weight", 2).fill("");
  await expect(
    page.getByText(
      "Enter a weight for this item, or clear every weight to average the grades equally.",
    ),
  ).toBeVisible();
  await expect(cell(page, "Weight", 2)).toHaveAttribute("aria-invalid", "true");
  await expect(cell(page, "Grade", 2)).not.toHaveAttribute("aria-invalid", "true");
  await cell(page, "Weight", 2).fill("20");
  await expect(result(page, "grade")).toHaveText("86.92%");
});

test("finds the score needed on the final, from the course grade or typed", async ({ page }) => {
  await openTool(page, PAGE, "");
  await button(page, "Use for the final exam").click();
  await expect(radio(page, "Final exam")).toBeChecked();
  await expect(field(page, "Current grade (%)")).toBeFocused();
  await expect(field(page, "Current grade (%)")).toHaveValue("86.92");
  await expect(field(page, "Final exam weight (%)")).toHaveValue("35");
  await expect(result(page, "needed")).toHaveText("95.72%");
  await expect(page.getByText(/between 56.5% \(0% on the final\) and 91.5%/)).toBeVisible();
  const letters = page.locator("table").filter({ hasText: "Score needed for each letter" });
  await expect(letters.locator("tbody tr")).toHaveText([
    /^A\s*95\.72%$/,
    /^B\s*67\.15%$/,
    /^C\s*38\.58%$/,
    /^D\s*10\.01%$/,
  ]);
  await field(page, "Letter scale").selectOption("plusMinus");
  await expect(letters.locator('tr[data-letter="A"] td')).toHaveText("104.3% (extra credit only)");

  await field(page, "Grade you want (%)").fill("100");
  await expect(result(page, "needed")).toHaveText("124.3%");
  await expect(result(page, "status")).toHaveText(
    "Above 100%: you can reach this grade only with extra credit.",
  );
  await field(page, "Grade you want (%)").fill("50");
  await expect(result(page, "needed")).toHaveText("0%");
  await expect(result(page, "status")).toHaveText(
    "You reach this grade even with 0% on the final.",
  );

  await field(page, "Final exam weight (%)").fill("0");
  await expect(page.getByText("Enter a weight above 0%.")).toBeVisible();
  await expect(field(page, "Final exam weight (%)")).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "needed")).toHaveCount(0);
  await field(page, "Current grade (%)").fill("");
  await expect(page.getByText("Enter your current grade.")).toBeVisible();
});

test("Copy result, the share link, an edit and Reset", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await cell(page, "Name", 4).fill("Final & lab");
  await cell(page, "Grade", 4).fill("88");
  await button(page, "Copy result").click();
  await expect(page.getByText("Result copied.")).toBeVisible();
  // Typing and copying the result never write the inputs to the address.
  expect(new URL(page.url()).hash).toBe("");

  await button(page, "Copy link").click();
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      v: "1",
      r: "4",
      g0: "95",
      g1: "45/50",
      n3: "Final & lab",
      g3: "88",
      w3: "35",
    });
  // (5,650 + 88 × 35) ÷ 100 = 87.3.
  expect(await copied(page)).toEqual(["Course grade: 87.3% (B, 3.0 grade points)", page.url()]);

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(cell(restored, "Name", 4)).toHaveValue("Final & lab");
  await expect(result(restored, "grade")).toHaveText("87.3%");
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await cell(page, "Grade", 4).fill("90");
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // Invalid inputs make no link.
  await cell(page, "Grade", 4).fill("abc");
  await button(page, "Copy link").click();
  await expect(page.getByText("Fix the highlighted fields to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await button(page, "Reset").click();
  await expect(cell(page, "Grade", 4)).toHaveValue("");
  await expect(cell(page, "Name", 4)).toHaveValue("Final exam");
  await expect(result(page, "grade")).toHaveText("86.92%");

  const broken = await page.context().newPage();
  await broken.goto(`${PAGE}#v=1&r=1&g0=70&s=uk`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await expect(field(broken, "Letter scale")).toHaveValue("tenPoint");
  await expect(result(broken, "grade")).toHaveText("70%");
  await expect(result(broken, "letter")).toHaveText("C");
  await broken.close();
});

test("works by keyboard: a grade, the mode, then Copy result", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await cell(page, "Grade", 4).focus();
  await page.keyboard.type("80");
  await expect(result(page, "grade")).toHaveText("84.5%");
  await radio(page, "Course grade").focus();
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "Final exam")).toBeChecked();
  await expect(result(page, "needed")).toHaveText("95.72%");
  const copy = button(page, "Copy result");
  await copy.focus();
  await page.keyboard.press("Enter");
  expect(await copied(page)).toEqual(["Score needed on the final: 95.72%"]);
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await expectNoUserDataRequests(page, async () => {
    await cell(page, "Name", 1).fill("Chemistry homework");
    await cell(page, "Grade", 1).fill("87.5");
    await expect(result(page, "grade")).toHaveText("84.62%");
    await button(page, "Copy result").click();
    await button(page, "Copy link").click();
  });
});

test("publishes the School hub, listed in the header and linked from the word counter", async ({
  page,
}) => {
  await page.goto("/school/");
  await expect(page.getByRole("heading", { level: 1, name: "School tools" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Grade Calculator/ }).first()).toBeVisible();
  await page.goto("/word-counter/");
  await expect(
    page
      .locator("main")
      .getByRole("link", { name: /Grade Calculator/ })
      .first(),
  ).toHaveAttribute("href", PAGE);
});

test.describe("the header's Tools panel with the School group", () => {
  test.skip(({ isMobile }) => isMobile, "the phone sheet has its own tests");

  test("stays inside the viewport and reaches its last link at 768, 1024 and 1280 px", async ({
    page,
  }) => {
    await expectToolsPanelInViewport(page, PAGE);
    const school = page
      .locator("#site-nav .mega .group")
      .filter({ has: page.locator(".hub-name", { hasText: "School" }) });
    await expect(school.locator("a.hub-link")).toHaveAttribute("href", "/school/");
    await expect(school.locator("a.tool-link")).toHaveText([
      "Average Calculator",
      "GPA Calculator",
      "Grade Calculator",
    ]);
  });
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "");
});
