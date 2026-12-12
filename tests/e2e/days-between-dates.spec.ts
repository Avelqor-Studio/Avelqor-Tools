import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The days between dates calculator's built page: the example dates, both dates counted, the
// Today buttons on a fixed browser clock, an end date before the start, the errors, the share
// link and Reset, the keyboard, the network check, axe, the hub listing and the narrow layout.
// Expected figures are worked by hand (the same dates as the unit tests).
const PAGE = "/days-between-dates/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const start = (page: Page) => field(page, "Start date");
const end = (page: Page) => field(page, "End date");
const both = (page: Page) => page.getByRole("checkbox", { name: /Count both dates/ });
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);

/** Opens the page with the browser clock at 12 December 2026, mid-morning, local time. */
async function open(page: Page, hash = ""): Promise<string[]> {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  return openTool(page, PAGE, hash);
}

test("shows the page: sections, computed example, sources, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await open(page);
  await expect(page).toHaveTitle("Days Between Dates: Date Calculator With Weeks and Weekdays");
  await expect(
    page.getByRole("heading", { level: 1, name: "Days Between Dates Calculator" }),
  ).toBeVisible();
  for (const name of [
    "How to use the calculator",
    "How the days between two dates are counted",
    "Counting both dates",
    "Weeks, months and years between dates",
    "Weekdays and business days",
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
  await expect(main).toContainText(
    "From January 15, 2027 to September 30, 2027 is 258 days, or 36 weeks and 6 days, and 184 weekdays",
  );
  await expect(main).toContainText(
    "258 days becomes 259 days, and 184 weekdays becomes 185 weekdays",
  );
  await expect(main).toContainText(
    "from January 31, 2027 to February 28, 2027 is 0 years, 1 month",
  );
  await expect(main).toContainText("from February 1, 2028 to March 1, 2028, it is 29 days");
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

test("counts the example, both dates, and a span over a leap day", async ({ page }) => {
  const problems = await open(page);
  await expect(result(page, "days")).toHaveText("258 days");
  await expect(result(page, "range")).toHaveText(
    "From Friday, January 15, 2027 to Thursday, September 30, 2027.",
  );
  await expect(result(page, "weeks")).toHaveText("36 weeks and 6 days");
  await expect(result(page, "span")).toHaveText("0 years, 8 months and 15 days");
  await expect(result(page, "weekdays")).toHaveText("184 weekdays");
  await expect(
    page.getByText("Monday to Friday. Public holidays are not taken off."),
  ).toBeVisible();

  await both(page).check();
  await expect(result(page, "days")).toHaveText("259 days");
  await expect(result(page, "range")).toHaveText(
    "From Friday, January 15, 2027 to Thursday, September 30, 2027, both dates counted.",
  );
  await expect(result(page, "weeks")).toHaveText("37 weeks and 0 days");
  await expect(result(page, "weekdays")).toHaveText("185 weekdays");
  await both(page).uncheck();

  await start(page).fill("2024-02-01");
  await end(page).fill("2024-03-01");
  await expect(result(page, "days")).toHaveText("29 days");
  await expect(page.locator("[data-announcer]")).toHaveText("Days: 29 days.");
  expect(problems).toEqual([]);
});

test("Today fills the device's date, and an end before the start is swapped", async ({ page }) => {
  await open(page);
  await page
    .getByRole("button", { name: "Today", description: "Sets the end date to today." })
    .click();
  await expect(end(page)).toHaveValue("2026-12-12");
  await expect(result(page, "swapped")).toHaveText(
    "The end date is before the start date, so the days are counted from December 12, 2026 to January 15, 2027.",
  );
  await expect(result(page, "days")).toHaveText("34 days");
  await expect(result(page, "weeks")).toHaveText("4 weeks and 6 days");
  await expect(result(page, "weekdays")).toHaveText("25 weekdays");

  await page
    .getByRole("button", { name: "Today", description: "Sets the start date to today." })
    .click();
  await expect(start(page)).toHaveValue("2026-12-12");
  await expect(result(page, "swapped")).toHaveCount(0);
  await expect(result(page, "days")).toHaveText("0 days");
});

test("serves the example's figures in the server HTML", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  expect(html).toMatch(/data-result="days"[^>]*>258 days</);
  expect(html).toMatch(/data-result="weekdays"[^>]*>184 weekdays</);
});

test("shows specific errors under the field and removes the figures", async ({ page }) => {
  await open(page);
  await start(page).fill("");
  await expect(
    page.getByText("Enter a real start date, with a year from 1 to 9999."),
  ).toBeVisible();
  await expect(start(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "days")).toHaveCount(0);
  await end(page).fill("");
  await expect(page.getByText("Enter a real end date, with a year from 1 to 9999.")).toBeVisible();
  await start(page).fill("2027-01-15");
  await end(page).fill("2027-09-30");
  await expect(result(page, "days")).toHaveText("258 days");
});

test("the share link restores the dates, an edit clears it, and Reset clears it", async ({
  page,
}) => {
  await open(page);
  await start(page).fill("2000-01-01");
  await end(page).fill("2026-12-25");
  await both(page).check();
  // Typing alone never writes the dates to the address.
  expect(new URL(page.url()).hash).toBe("");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect
    .poll(() => fragment(page))
    .toEqual({ v: "1", s: "2000-01-01", e: "2026-12-25", b: "1" });

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(start(restored)).toHaveValue("2000-01-01");
  await expect(end(restored)).toHaveValue("2026-12-25");
  await expect(both(restored)).toBeChecked();
  await expect(result(restored, "days")).toHaveText("9,856 days");
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await end(page).fill("2026-12-26");
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // Invalid inputs make no link.
  await start(page).fill("");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Fix the errors above to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(start(page)).toHaveValue("2027-01-15");
  await expect(end(page)).toHaveValue("2027-09-30");
  await expect(both(page)).not.toBeChecked();
  expect(new URL(page.url()).hash).toBe("");

  const broken = await page.context().newPage();
  await broken.goto(`${PAGE}#v=1&s=2027-02-30`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await expect(start(broken)).toHaveValue("2027-01-15");
  await broken.close();
});

test("works by keyboard: Today, the checkbox, then Reset", async ({ page }) => {
  await open(page);
  const today = page.getByRole("button", {
    name: "Today",
    description: "Sets the start date to today.",
  });
  await today.focus();
  await page.keyboard.press("Enter");
  await expect(start(page)).toHaveValue("2026-12-12");
  await page.getByRole("button", { name: "Reset" }).click();
  await both(page).focus();
  await page.keyboard.press("Space");
  await expect(result(page, "days")).toHaveText("259 days");
  const reset = page.getByRole("button", { name: "Reset" });
  await reset.focus();
  await page.keyboard.press("Enter");
  await expect(both(page)).not.toBeChecked();
  await expect(result(page, "days")).toHaveText("258 days");
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await open(page);
  await expectNoUserDataRequests(page, async () => {
    await start(page).fill("1999-03-21");
    await end(page).fill("2024-02-29");
    await expect(result(page, "days")).toHaveText("9,111 days");
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("is listed on the Date and time hub and linked from the age calculator", async ({ page }) => {
  await page.goto("/time/");
  await expect(
    page.getByRole("link", { name: /Days Between Dates Calculator/ }).first(),
  ).toBeVisible();
  await page.goto("/age-calculator/");
  await expect(
    page.locator("main").getByRole("link", { name: "days between dates calculator", exact: true }),
  ).toHaveAttribute("href", PAGE);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  await expectFitsNarrowScreen(page, PAGE, "");
});
