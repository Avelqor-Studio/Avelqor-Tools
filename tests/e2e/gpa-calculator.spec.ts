import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectToolsPanelInViewport } from "./helpers/menu-panels";
import { expectNoUserDataRequests } from "./helpers/network";

// The GPA calculator's built page: the default GPA in the server HTML, rows edited, added and
// removed, equal counting without credits, the weighted GPA with course levels, the cumulative
// GPA, the messages, the scale switch, Copy result, the share link and Reset, the keyboard, the
// network check, axe, the School hub and the header's Tools panel, and the narrow layout.
// Expected figures are worked out by hand (the same numbers as the unit tests).
const PAGE = "/gpa-calculator/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const cell = (page: Page, column: "Course" | "Grade" | "Credits" | "Level", row: number) =>
  page.getByLabel(`${column}, row ${row}`, { exact: true });
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const levels = (page: Page) =>
  page.getByRole("checkbox", { name: "Count honors and AP classes (weighted GPA)" });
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
  "How to use the GPA calculator",
  "How GPA is calculated",
  "Letter grades on the 4.0 scale",
  "High school GPA: unweighted and weighted",
  "College GPA: your cumulative GPA across terms",
  "Classes that don’t count",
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
  await expect(page.getByRole("heading", { level: 1, name: "GPA Calculator" })).toBeVisible();
  for (const name of SECTIONS) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const main = page.locator("main");
  // 3.3 × 3 + 3.7 × 4 + 3 × 4 + 4 × 1 + 2.3 × 3 = 47.6; ÷ 15 = 3.17.
  await expect(main).toContainText("47.60 ÷ 15 = 3.17");
  // 3.4 × 30 = 102; (102 + 47.6) ÷ 45 = 3.32.
  await expect(main).toContainText("a cumulative GPA of 3.32");
  // High school: 16 ÷ 5 and 18 ÷ 5.
  await expect(main).toContainText("16.00 ÷ 5 = 3.20");
  await expect(main).toContainText("18.00 ÷ 5 = 3.60");
  await expect(main).not.toContainText("{{");
  await expect(page.getByRole("note")).toContainText("Schools and colleges set their own");
  await expect(main.getByRole("link", { name: "grade calculator" }).first()).toHaveAttribute(
    "href",
    "/grade-calculator/",
  );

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

test("passes axe in the dark theme with the Level column shown", async ({ page }) => {
  await openTool(page, PAGE, "");
  await levels(page).check();
  await cell(page, "Level", 2).selectOption("advanced");
  await expect(result(page, "weighted")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
});

test("serves the default GPA in the server HTML", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/data-result="gpa"[^>]*>3\.17</);
  expect(html).toContain("47.60 quality points ÷ 15 credits.");
});

test("works out the GPA as you edit, add and remove courses", async ({ page }) => {
  const problems = await openTool(page, PAGE, "");
  await expect(result(page, "gpa")).toHaveText("3.17");

  // Psychology up to an A: 47.6 − 6.9 + 12 = 52.7; ÷ 15 = 3.51.
  await cell(page, "Grade", 5).selectOption("A");
  await expect(result(page, "gpa")).toHaveText("3.51");

  await button(page, "Add course").click();
  await expect(cell(page, "Grade", 6)).toBeFocused();
  await cell(page, "Grade", 6).selectOption("B−");
  await cell(page, "Credits", 6).fill("3");
  // 52.7 + 8.1 = 60.8; ÷ 18 = 3.38.
  await expect(result(page, "gpa")).toHaveText("3.38");

  await button(page, "Remove course 1").click();
  // Focus moves to the next row's grade, now row 1.
  await expect(cell(page, "Grade", 1)).toBeFocused();
  await expect(cell(page, "Course", 1)).toHaveValue("Calculus I");
  // Without English: 60.8 − 9.9 = 50.9; ÷ 15 = 3.39.
  await expect(result(page, "gpa")).toHaveText("3.39");
  await expect(page.locator("[data-announcer]")).toHaveText("GPA: 3.39 (15 credits).");

  // Without credits every course counts the same: 3.7 + 3 + 4 + 4 + 2.7 = 17.4; ÷ 5 = 3.48.
  for (const row of [1, 2, 3, 4, 5]) await cell(page, "Credits", row).fill("");
  await expect(result(page, "gpa")).toHaveText("3.48");
  await expect(result(page, "method")).toContainText("every course counts the same");
  expect(problems).toEqual([]);
});

test("adds a weighted GPA with course levels, and a cumulative GPA", async ({ page }) => {
  await openTool(page, PAGE, "");
  await expect(cell(page, "Level", 1)).toHaveCount(0);
  await levels(page).check();
  await expect(result(page, "weighted")).toHaveCount(0);
  // Calculus as AP: 47.6 + 4 × 1 = 51.6; ÷ 15 = 3.44.
  await cell(page, "Level", 2).selectOption("advanced");
  await expect(result(page, "weighted")).toHaveText("3.44");
  await expect(result(page, "gpa")).toHaveText("3.17");

  // With a weighted term the GPA so far joins the weighted GPA: (3.5 × 30 + 51.6) ÷ 45 = 3.48.
  await field(page, "GPA so far").fill("3.5");
  await field(page, "Credits so far").fill("30");
  await expect(page.getByText("Cumulative weighted GPA")).toBeVisible();
  await expect(result(page, "cumulative")).toHaveText("3.48");

  // Levels off: the unweighted term, (105 + 47.6) ÷ 45 = 3.39.
  await levels(page).uncheck();
  await expect(result(page, "weighted")).toHaveCount(0);
  await expect(page.getByText("Cumulative GPA", { exact: true })).toBeVisible();
  await expect(result(page, "cumulative")).toHaveText("3.39");
});

test("shows a message on the row, the GPA so far or the list, and removes the result", async ({
  page,
}) => {
  await openTool(page, PAGE, "");
  await cell(page, "Credits", 1).fill("3,5");
  await expect(page.getByText("Enter the credits as a number, such as 3 or 0.5.")).toBeVisible();
  await expect(cell(page, "Credits", 1)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "gpa")).toHaveCount(0);
  await expect(button(page, "Copy result")).toBeDisabled();

  await cell(page, "Credits", 1).fill("");
  await expect(
    page.getByText(
      "Enter credits for this course, or clear every credit to count each course the same.",
    ),
  ).toBeVisible();
  await cell(page, "Credits", 1).fill("3");
  await expect(result(page, "gpa")).toHaveText("3.17");

  await field(page, "GPA so far").fill("6");
  await expect(page.getByText("Enter a GPA of at most 5.00.")).toBeVisible();
  await expect(page.getByText(/Enter the credits your GPA so far is based on/)).toBeVisible();
  await expect(field(page, "GPA so far")).toHaveAttribute("aria-invalid", "true");
  await field(page, "GPA so far").fill("");
  await expect(result(page, "gpa")).toHaveText("3.17");

  for (const row of [1, 2, 3, 4, 5]) await cell(page, "Grade", row).selectOption("");
  await expect(page.getByText("Choose a grade for at least one course.")).toBeVisible();
});

test("drops a plus or minus on the A to F scale", async ({ page }) => {
  await openTool(page, PAGE, "");
  await field(page, "Letter scale").selectOption("aToF");
  await expect(cell(page, "Grade", 1)).toHaveValue("B");
  await expect(cell(page, "Grade", 2)).toHaveValue("A");
  // 3 × 3 + 4 × 4 + 3 × 4 + 4 × 1 + 2 × 3 = 47; ÷ 15 = 3.13.
  await expect(result(page, "gpa")).toHaveText("3.13");
  await expect(cell(page, "Grade", 1).locator("option")).toHaveText(["—", "A", "B", "C", "D", "F"]);
});

test("Copy result, the share link, an edit and Reset", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await cell(page, "Course", 5).fill("Psych & stats");
  await levels(page).check();
  await cell(page, "Level", 5).selectOption("honors");
  await button(page, "Copy result").click();
  await expect(page.getByText("Result copied.")).toBeVisible();
  // Typing and copying the result never write the inputs to the address.
  expect(new URL(page.url()).hash).toBe("");

  await button(page, "Copy link").click();
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      v: "1",
      r: "5",
      h: "1",
      g1: "A−",
      n4: "Psych & stats",
      c4: "3",
      l4: "honors",
    });
  // Weighted: 47.6 + 0.5 × 3 = 49.1; ÷ 15 = 3.27.
  expect(await copied(page)).toEqual(["GPA: 3.17 (15 credits); weighted GPA: 3.27", page.url()]);

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(cell(restored, "Course", 5)).toHaveValue("Psych & stats");
  await expect(cell(restored, "Level", 5)).toHaveValue("honors");
  await expect(result(restored, "weighted")).toHaveText("3.27");
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await cell(page, "Grade", 5).selectOption("B");
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // Invalid inputs make no link.
  await cell(page, "Credits", 5).fill("abc");
  await button(page, "Copy link").click();
  await expect(page.getByText("Fix the highlighted fields to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await button(page, "Reset").click();
  await expect(cell(page, "Course", 5)).toHaveValue("Intro to Psychology");
  await expect(levels(page)).not.toBeChecked();
  await expect(result(page, "gpa")).toHaveText("3.17");

  const broken = await page.context().newPage();
  await broken.goto(`${PAGE}#v=1&r=2&s=aToF&g0=B%2B&g1=C&c1=3`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await expect(cell(broken, "Grade", 1)).toHaveValue("");
  await expect(result(broken, "gpa")).toHaveText("2.00");
  await broken.close();
});

test("works by keyboard: credits, the levels checkbox, then Copy result", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await cell(page, "Credits", 4).focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("4");
  // 47.6 + 4 × 3 = 59.6; ÷ 18 = 3.31.
  await expect(result(page, "gpa")).toHaveText("3.31");
  await levels(page).focus();
  await page.keyboard.press("Space");
  await expect(levels(page)).toBeChecked();
  await expect(cell(page, "Level", 1)).toBeVisible();
  const copy = button(page, "Copy result");
  await copy.focus();
  await page.keyboard.press("Enter");
  expect(await copied(page)).toEqual(["GPA: 3.31 (18 credits)"]);
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await recordClipboard(page);
  await openTool(page, PAGE, "");
  await expectNoUserDataRequests(page, async () => {
    await cell(page, "Course", 1).fill("Organic chemistry");
    await cell(page, "Credits", 1).fill("5");
    // 47.6 + 3.3 × 2 = 54.2; ÷ 17 = 3.19.
    await expect(result(page, "gpa")).toHaveText("3.19");
    await field(page, "GPA so far").fill("3.25");
    await field(page, "Credits so far").fill("45");
    await button(page, "Copy result").click();
    await button(page, "Copy link").click();
  });
});

test("is on the School hub and linked from the grade calculator", async ({ page }) => {
  await page.goto("/school/");
  await expect(page.getByRole("heading", { level: 1, name: "School tools" })).toBeVisible();
  await expect(page.getByRole("link", { name: /GPA Calculator/ }).first()).toBeVisible();
  await page.goto("/grade-calculator/");
  await expect(
    page
      .locator("main")
      .getByRole("link", { name: /GPA Calculator/ })
      .first(),
  ).toHaveAttribute("href", PAGE);
});

test.describe("the header's Tools panel with the School group", () => {
  test.skip(({ isMobile }) => isMobile, "the phone sheet has its own tests");

  test("lists the school tools and stays inside the viewport", async ({ page }) => {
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

test("fits a 360 px screen with no sideways page scroll, levels on", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "#v=1&r=1&h=1&g0=A&c0=3&l0=advanced");
});
