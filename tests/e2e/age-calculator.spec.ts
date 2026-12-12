import type { Page } from "@playwright/test";
import { expectNoAxeViolations } from "./helpers/axe";
import { expect, test } from "./helpers/fixtures";
import { expectFitsNarrowScreen, fragment, openTool, waitForIsland } from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The age calculator's built page: the age counted to a fixed browser clock and to a chosen
// date, a birthday, the errors, the server HTML before today is known, the share link and
// Reset, the keyboard, the network check, axe, the hub listing and the narrow layout. Expected
// figures are worked by hand (the same dates as the engine's unit tests).
const PAGE = "/age-calculator/";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A field by its visible label; a required field's label ends with an asterisk. */
const field = (page: Page, label: string) =>
  page.getByLabel(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`));
const birth = (page: Page) => field(page, "Date of birth");
const on = (page: Page) => field(page, "Age on");
const result = (page: Page, key: string) => page.locator(`[data-result="${key}"]`);

/** Opens the page with the browser clock at 12 December 2026, mid-morning, local time. */
async function openOnTheDay(page: Page, hash = ""): Promise<string[]> {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  return openTool(page, PAGE, hash);
}

test("shows the age page: sections, computed example, sources, axe, CSP", async ({
  page,
  cspViolations,
}) => {
  const problems = await openOnTheDay(page);
  await expect(page).toHaveTitle("Age Calculator: How Old Am I in Years, Months and Days?");
  await expect(page.getByRole("heading", { level: 1, name: "Age Calculator" })).toBeVisible();
  for (const name of [
    "How to use the calculator",
    "How the age calculator counts years, months and days",
    "Birthdays on the 29th, 30th or 31st",
    "Total months, weeks and days",
    "Legal age and official records",
    "The method in steps",
    "Limits",
    "Sources",
    "Your dates stay on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The worked example, computed at build time from fixed dates.
  const main = page.locator("main");
  await expect(main).toContainText(
    "Someone born on May 15, 1990 is 36 years, 6 months and 27 days old on December 12, 2026",
  );
  await expect(main).toContainText("1,908 weeks and 4 days");
  await expect(main).toContainText("you are 36 years, 1 month and 0 days old on February 28, 2026");
  await expect(main).toContainText("the next birthday is Tuesday, February 29, 2028, at age 28");
  await expect(main).toContainText(
    "you are 36 on December 12, 2026 if your birthday has come, or 35",
  );
  await expect(main).not.toContainText("{{");

  const hrefs = await page
    .locator("h2", { hasText: "Sources" })
    .locator("xpath=following-sibling::ul[1]")
    .locator("a")
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThanOrEqual(1);
  for (const href of hrefs) expect(href).toMatch(/^https:\/\//);

  await expectNoAxeViolations(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(page);
  expect(cspViolations).toEqual([]);
  expect(problems).toEqual([]);
});

test("counts to today on the device, then to a chosen date, and marks a birthday", async ({
  page,
}) => {
  const problems = await openOnTheDay(page);
  await expect(result(page, "age")).toHaveText("36 years, 6 months and 27 days");
  await expect(page.getByText("Counted to Saturday, December 12, 2026.")).toBeVisible();
  await expect(result(page, "totalMonths")).toHaveText("438 months and 27 days");
  await expect(result(page, "totalWeeks")).toHaveText("1,908 weeks and 4 days");
  await expect(result(page, "totalDays")).toHaveText("13,360 days");
  await expect(result(page, "next")).toHaveText("Saturday, May 15, 2027");
  await expect(page.getByText("In 154 days, at age 37.")).toBeVisible();
  await expect(result(page, "born")).toHaveText("Tuesday");

  await on(page).fill("2027-05-15");
  await expect(result(page, "birthday")).toHaveText("May 15, 2027 is a birthday: age 37.");
  await expect(result(page, "age")).toHaveText("37 years, 0 months and 0 days");
  await expect(result(page, "next")).toHaveText("Monday, May 15, 2028");

  // A 29 February birthday falls on 28 February in a common year.
  await birth(page).fill("2000-02-29");
  await on(page).fill("2027-02-28");
  await expect(result(page, "birthday")).toHaveText("February 28, 2027 is a birthday: age 27.");
  await expect(page.locator("[data-announcer]")).toHaveText(/Age: 27 years, 0 months and 0 days/);
  expect(problems).toEqual([]);
});

test("today is the device's local date, even a minute before midnight", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 23, 59));
  await openTool(page, PAGE, "");
  await expect(page.getByText("Counted to Saturday, December 12, 2026.")).toBeVisible();
});

test("serves a dash for every figure until the browser knows today", async ({ request }) => {
  const html = await (await request.get(PAGE)).text();
  for (const key of ["age", "totalMonths", "totalWeeks", "totalDays", "next", "born"]) {
    expect(html).toMatch(new RegExp(`data-result="${key}"[^>]*>–<`));
  }
});

test("shows specific errors under the field and removes the figures", async ({ page }) => {
  await openOnTheDay(page);
  await on(page).fill("1990-05-14");
  await expect(
    page.getByText("The Age on date is before the date of birth. Enter a later date."),
  ).toBeVisible();
  await expect(on(page)).toHaveAttribute("aria-invalid", "true");
  await expect(result(page, "age")).toHaveCount(0);

  await on(page).fill("");
  await birth(page).fill("2027-01-01");
  await expect(
    page.getByText(
      "The date of birth is in the future. Enter an earlier date, or enter a later date in Age on.",
    ),
  ).toBeVisible();

  await birth(page).fill("");
  await expect(
    page.getByText("Enter a real date of birth, with a year from 1 to 9999."),
  ).toBeVisible();
  await birth(page).fill("1990-05-15");
  await expect(result(page, "age")).toHaveText("36 years, 6 months and 27 days");
});

test("the share link restores both dates, an edit clears it, and Reset clears it", async ({
  page,
}) => {
  await openOnTheDay(page);
  await birth(page).fill("2001-09-11");
  await on(page).fill("2026-01-01");
  // Typing alone never writes the dates to the address.
  expect(new URL(page.url()).hash).toBe("");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect.poll(() => fragment(page)).toEqual({ v: "1", b: "2001-09-11", a: "2026-01-01" });
  const shown = (await result(page, "age").textContent()) ?? "";

  const restored = await page.context().newPage();
  await restored.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(birth(restored)).toHaveValue("2001-09-11");
  await expect(on(restored)).toHaveValue("2026-01-01");
  await expect(result(restored, "age")).toHaveText(shown);
  await restored.close();

  // An edit makes the link stale: the address goes back to the page alone.
  await on(page).fill("2026-01-02");
  await expect.poll(() => new URL(page.url()).hash).toBe("");

  // Invalid inputs make no link.
  await on(page).fill("2000-01-01");
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Fix the errors above to copy a link.")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(birth(page)).toHaveValue("1990-05-15");
  await expect(on(page)).toHaveValue("");
  expect(new URL(page.url()).hash).toBe("");

  const broken = await page.context().newPage();
  await broken.goto(`${PAGE}#v=1&b=${"9".repeat(11)}`);
  await waitForIsland(broken);
  await expect(broken.getByText(/Some values in the link were not valid/)).toBeVisible();
  await broken.close();
});

test("works by keyboard: the dates, then Copy link and Reset", async ({ page }) => {
  await openOnTheDay(page);
  await birth(page).focus();
  await birth(page).fill("1985-07-04");
  await page.keyboard.press("Tab");
  // A date input may hold its focus in a segment: tab until Age on has it.
  await expect
    .poll(async () => {
      if (await on(page).evaluate((el) => el === document.activeElement)) return true;
      await page.keyboard.press("Tab");
      return false;
    })
    .toBe(true);
  await on(page).fill("2026-07-04");
  await expect(result(page, "birthday")).toHaveText("July 4, 2026 is a birthday: age 41.");

  const reset = page.getByRole("button", { name: "Reset" });
  await reset.focus();
  await page.keyboard.press("Enter");
  await expect(birth(page)).toHaveValue("1990-05-15");
});

test("makes no request carrying user data while typing and copying", async ({ page }) => {
  await openOnTheDay(page);
  await expectNoUserDataRequests(page, async () => {
    await birth(page).fill("1977-03-21");
    await on(page).fill("2024-02-29");
    await expect(result(page, "age")).toHaveText("46 years, 11 months and 8 days");
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("is listed on the Date and time hub and linked from the retirement calculator", async ({
  page,
}) => {
  await page.goto("/time/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Date and time calculators" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Age Calculator/ }).first()).toBeVisible();
  await page.goto("/retirement-calculator/");
  await expect(
    page.locator("main").getByRole("link", { name: "age calculator", exact: true }),
  ).toHaveAttribute("href", PAGE);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 12, 10, 30));
  await expectFitsNarrowScreen(page, PAGE, "");
});
