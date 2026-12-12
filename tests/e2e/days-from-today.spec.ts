import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The days from today calculator's built page: 90 days from today on a fixed browser clock, the
// quick picks, Subtract, weekdays only, a start date entered and emptied again, the errors, the
// server HTML before today is known, the share link and Reset, the keyboard, the network check,
// axe, the hub listing and the narrow layout. Expected figures are worked by hand (the same dates
// as the unit tests).
const PAGE = "/days-from-today/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const start = (page: Page) => field(page, "Start date");
const days = (page: Page) => field(page, "Number of days");
const radio = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });
const pick = (page: Page, name: string) =>
  page.getByRole("group", { name: "Quick picks" }).getByRole("button", { name, exact: true });
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);

/** Opens the page with the browser clock at Saturday, 12 December 2026, mid-morning. */
async function open(page: Page, hash = ""): Promise<string[]> {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  return openTool(page, PAGE, hash);
}

test("shows the page: sections, computed example, sources, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await open(page);
  await expect(page).toHaveTitle("Days From Today Calculator: Add or Subtract Days From a Date");
  await expect(
    page.getByRole("heading", { level: 1, name: "Days From Today Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How to use the calculator",
    "How the date is counted",
    "Counting weekdays only",
    "Counting back: days ago",
    "Days, weeks and months",
    "Deadlines and official time limits",
    "The method in steps",
    "Limits",
    "Sources",
    "Your dates stay on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const main = page.locator("main");
  await expect(main).toContainText("90 days from January 15, 2027 is Thursday, April 15, 2027.");
  await expect(main).toContainText(
    "90 weekdays after Friday, January 15, 2027 is Friday, May 21, 2027, 126 days later on the calendar",
  );
  await expect(main).toContainText(
    "30 days before Friday, January 15, 2027 is Wednesday, December 16, 2026.",
  );
  await expect(main).toContainText("from June 15, 2027 to September 15, 2027 is 92 days");
  await expect(main).not.toContainText("{{");

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(5);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("counts 90 days from today, the quick picks, Subtract and weekdays", async ({ page }) => {
  const problems = await open(page);
  // Saturday, December 12, 2026 + 90 days: 19 + 31 + 28 + 12.
  await expect(result(page, "date")).toHaveText("Friday, March 12, 2027");
  await expect(result(page, "from")).toHaveText(
    "90 days after today (Saturday, December 12, 2026).",
  );
  await expect(result(page, "days")).toHaveText("90 days");
  await expect(result(page, "weeks")).toHaveText("12 weeks and 6 days");

  await radio(page, "Subtract").check();
  await expect(result(page, "date")).toHaveText("Sunday, September 13, 2026");
  await pick(page, "30 days").click();
  // A quick pick never puts the number in the address.
  expect(new URL(page.url()).hash).toBe("");
  // A quick pick also chooses Add.
  await expect(radio(page, "Add")).toBeChecked();
  await expect(days(page)).toHaveValue("30");
  await expect(result(page, "date")).toHaveText("Monday, January 11, 2027");
  await pick(page, "60 days").click();
  await expect(result(page, "date")).toHaveText("Wednesday, February 10, 2027");

  // From a Saturday, 1 weekday later is Monday; 10 weekdays later is two weeks after it, less
  // the Saturday and Sunday before.
  await radio(page, "Weekdays only").check();
  await days(page).fill("1");
  await expect(result(page, "date")).toHaveText("Monday, December 14, 2026");
  await expect(
    page.getByText("Monday to Friday, starting the day after the start date."),
  ).toBeVisible();
  await days(page).fill("10");
  await expect(result(page, "date")).toHaveText("Friday, December 25, 2026");
  await expect(result(page, "from")).toHaveText(
    "10 weekdays after today (Saturday, December 12, 2026).",
  );
  await expect(result(page, "days")).toHaveText("13 days");
  await expect(page.locator("[data-announcer]")).toHaveText("Date: Friday, December 25, 2026.");
  expect(problems).toEqual([]);
});

test("counts from a date entered, and from today again with the Today button", async ({ page }) => {
  await open(page);
  await start(page).fill("2027-01-15");
  await expect(result(page, "date")).toHaveText("Thursday, April 15, 2027");
  await expect(result(page, "from")).toHaveText("90 days after Friday, January 15, 2027.");
  await radio(page, "Weekdays only").check();
  await expect(result(page, "date")).toHaveText("Friday, May 21, 2027");
  await expect(result(page, "days")).toHaveText("126 days");

  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(start(page)).toHaveValue("");
  await expect(result(page, "from")).toHaveText(
    "90 weekdays after today (Saturday, December 12, 2026).",
  );
});

test("today is the device's local date, even a minute before midnight", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 23, 59));
  await openTool(page, PAGE, "");
  await expect(result(page, "from")).toHaveText(
    "90 days after today (Saturday, December 12, 2026).",
  );
});

test("serves a dash for each figure until today is known", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  for (const key of ["date", "from", "days", "weeks"]) {
    expect(html).toMatch(new RegExp(`data-result="${key}"[^>]*>–<`));
  }
});

test("shows specific errors under the field and removes the figures", async ({ page }) => {
  await open(page);
  await days(page).fill("");
  await expect(page.getByText("Enter a whole number of days from 0 to 3,652,058.")).toBeVisible();
  await expect(days(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "date")).toHaveCount(0);

  await start(page).fill("9999-12-01");
  await days(page).fill("31");
  await expect(
    page.getByText("The date would fall outside the years 1 to 9999. Enter fewer days."),
  ).toBeVisible();
  await days(page).fill("30");
  await expect(result(page, "date")).toHaveText("Friday, December 31, 9999");
});

test("the share link restores the inputs, an edit clears it, and Reset clears it", async ({
  page,
}) => {
  await open(page);
  await start(page).fill("2027-01-15");
  await radio(page, "Subtract").check();
  await days(page).fill("30");
  // Typing alone never writes the inputs to the address.
  expect(new URL(page.url()).hash).toBe("");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect
    .poll(() => fragment(page))
    .toEqual({ v: "1", s: "2027-01-15", d: "subtract", n: "30" });

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(start(restored)).toHaveValue("2027-01-15");
  await expect(radio(restored, "Subtract")).toBeChecked();
  await expect(days(restored)).toHaveValue("30");
  await expect(result(restored, "date")).toHaveText("Wednesday, December 16, 2026");
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await radio(page, "Weekdays only").check();
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // Invalid inputs make no link.
  await days(page).fill("");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Fix the errors above to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(start(page)).toHaveValue("");
  await expect(radio(page, "Add")).toBeChecked();
  await expect(radio(page, "Calendar days")).toBeChecked();
  await expect(days(page)).toHaveValue("90");
  expect(new URL(page.url()).hash).toBe("");

  const broken = await page.context().newPage();
  await broken.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  await broken.goto(`${PAGE}#v=1&s=2027-02-30&d=back&n=45`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await expect(start(broken)).toHaveValue("");
  await expect(radio(broken, "Add")).toBeChecked();
  await expect(days(broken)).toHaveValue("45");
  await broken.close();
});

test("works by keyboard: a quick pick, the direction, then Reset", async ({ page }) => {
  await open(page);
  await pick(page, "30 days").focus();
  await page.keyboard.press("Enter");
  await expect(result(page, "date")).toHaveText("Monday, January 11, 2027");
  await radio(page, "Add").focus();
  await page.keyboard.press("ArrowRight");
  await expect(radio(page, "Subtract")).toBeChecked();
  await expect(result(page, "date")).toHaveText("Thursday, November 12, 2026");
  const reset = page.getByRole("button", { name: "Reset" });
  await reset.focus();
  await page.keyboard.press("Enter");
  await expect(radio(page, "Add")).toBeChecked();
  await expect(result(page, "date")).toHaveText("Friday, March 12, 2027");
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await open(page);
  await expectNoUserDataRequests(page, async () => {
    await start(page).fill("1999-03-21");
    await days(page).fill("1000");
    await expect(result(page, "date")).toHaveText("Saturday, December 15, 2001");
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("is listed on the Date and time hub and linked from the other date tools", async ({
  page,
}) => {
  await page.goto("/time/");
  await expect(
    page.getByRole("link", { name: /Days From Today Calculator/ }).first(),
  ).toBeVisible();
  for (const path of ["/age-calculator/", "/days-between-dates/"]) {
    await page.goto(path);
    await expect(
      page.locator("main").getByRole("link", { name: "days from today calculator", exact: true }),
    ).toHaveAttribute("href", PAGE);
  }
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  await expectFitsNarrowScreen(page, PAGE, "");
});
