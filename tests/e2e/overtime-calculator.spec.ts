import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./helpers/fixtures";
import {
  expectFitsNarrowScreen,
  expectServerHtmlInUsd,
  expectTrustworthyPage,
  fragment,
  openTool,
  result,
  waitForIsland,
} from "./helpers/loan";
import { expectNoUserDataRequests } from "./helpers/network";

// The overtime calculator's built page: the server-rendered default (the worked example), other
// pay raising the regular rate, a salary, hours under the threshold, a changed overtime rule,
// validation, the keyboard and the announcement, the share link with every input, Reset, the
// network check, axe and the narrow layout. Expected figures are worked out here from the
// definitions, independent of src/lib: straight-time pay P = rate × hours + salary + other pay,
// regular rate = P ÷ hours, premium = (multiplier − 1) × regular rate × overtime hours.
const PAGE = "/overtime-calculator/";
const USD = "#v=1&c=USD";
const NOTICE = /not legal or financial advice/;

const field = (page: Page, name: string) =>
  page.getByRole("spinbutton", { name: new RegExp(`^${name.replace(/[()×]/g, "\\$&")}`) });
const rate = (page: Page) => field(page, "Hourly rate");
const salary = (page: Page) => field(page, "Weekly salary");
const other = (page: Page) => field(page, "Other pay this week");
const hours = (page: Page) => field(page, "Hours worked this week");
const threshold = (page: Page) => field(page, "Overtime after");
const multiplier = (page: Page) => field(page, "Overtime rate");

test("server-renders the worked example in US dollars", async ({ request }) => {
  // 45 h at $20.00: P = $900.00; 5 overtime hours at half of $20.00: $50.00; total $950.00.
  await expectServerHtmlInUsd(request, PAGE, {
    result: "total",
    value: "$950.00",
    example: "$950.00",
  });
  const html = await (await request.get(PAGE)).text();
  expect(html).toContain('data-result="premium">$50.00<');
  expect(html).toContain('data-result="overtimeRate">$30.00<');
});

test("shows the page: sections, worked examples, sources, notice and the default result", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, USD);
  await expect(page).toHaveTitle("Overtime Calculator: Time and a Half and Overtime Pay");
  await expect(page.getByRole("heading", { level: 1, name: "Overtime Calculator" })).toBeVisible();
  for (const name of [
    "How to use the calculator",
    "How overtime pay is calculated",
    "Time and a half",
    "The regular rate",
    "Overtime in states and other countries",
    "The formulas",
    "Limits",
    "Sources",
    "Your numbers stay on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The Department of Labor's example, computed at build time: $405 ÷ 45 = $9.00; 5 × $4.50.
  await expect(page.locator("main")).toContainText(
    "the regular rate is $9.00, and the 5 overtime hours each add half that rate, $22.50 on top of the salary.",
  );
  // 50 h at $15.00 plus a $100.00 bonus: $850.00 ÷ 50 = $17.00.
  await expect(page.locator("main")).toContainText("the regular rate is $17.00 instead of $15.00");

  await expect(rate(page)).toHaveValue("20");
  await expect(salary(page)).toHaveValue("0");
  await expect(hours(page)).toHaveValue("45");
  await expect(result(page, "total")).toHaveText("$950.00");
  await expect(result(page, "message")).toHaveText(
    "Same as 40 hours at $20.00 plus 5 hours at $30.00.",
  );
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);
  await expectTrustworthyPage(page, cspViolations, NOTICE);
  expect(problems).toEqual([]);
});

test("counts other pay and a salary toward the regular rate", async ({ page }) => {
  await openTool(page, PAGE, USD);
  // 50 h at $15.00 + $100.00 = $850.00; regular rate $17.00; premium 0.5 × 17 × 10 = $85.00.
  await rate(page).fill("15");
  await hours(page).fill("50");
  await other(page).fill("100");
  await expect(result(page, "straightTime")).toHaveText("$850.00");
  await expect(result(page, "regularRate")).toHaveText("$17.00");
  await expect(result(page, "overtimeRate")).toHaveText("$25.50");
  await expect(result(page, "premium")).toHaveText("$85.00");
  await expect(result(page, "total")).toHaveText("$935.00");
  await expect(result(page, "message")).toHaveCount(0);

  // A $405.00 salary for 45 hours, no hourly rate: regular rate $9.00, premium $22.50.
  await rate(page).fill("");
  await other(page).fill("");
  await salary(page).fill("405");
  await hours(page).fill("45");
  await expect(result(page, "regularRate")).toHaveText("$9.00");
  await expect(result(page, "premium")).toHaveText("$22.50");
  await expect(result(page, "total")).toHaveText("$427.50");
});

test("adds no premium under the threshold, and follows a changed rule", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await hours(page).fill("38");
  await expect(result(page, "premium")).toHaveText("$0.00");
  await expect(result(page, "total")).toHaveText("$760.00");
  await expect(result(page, "overtimeHours")).toHaveText("0");

  // 50 h with overtime after 37.5 at double time: 12.5 h × $20.00 = $250.00 premium on $1,000.00.
  await hours(page).fill("50");
  await threshold(page).fill("37.5");
  await multiplier(page).fill("2");
  await expect(result(page, "overtimeHours")).toHaveText("12.5");
  await expect(result(page, "overtimeRate")).toHaveText("$40.00");
  await expect(result(page, "premium")).toHaveText("$250.00");
  await expect(result(page, "total")).toHaveText("$1,250.00");
});

test("validates the hours, the rule and the amounts", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await hours(page).fill("0");
  await expect(page.getByText("Enter a number from 0.01 to 168.")).toBeVisible();
  await expect(result(page, "total")).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();
  await hours(page).fill("45");
  await multiplier(page).fill("0.5");
  await expect(page.getByText("Enter a number from 1 to 3.")).toBeVisible();
  await multiplier(page).fill("1.5");
  await other(page).fill("10.555");
  await expect(page.getByText("Use at most 2 decimal places.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
});

/** Presses Tab until `target` has focus. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 3; presses += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test("works with the keyboard and announces the total", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await rate(page).focus();
  await tabTo(page, salary(page));
  await tabTo(page, other(page));
  await tabTo(page, hours(page));
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("44");
  await tabTo(page, threshold(page));
  // 44 h at $20.00 = $880.00 plus 4 × $10.00.
  await expect(result(page, "total")).toHaveText("$920.00");
  await expect(page.locator("[data-announcer]")).toContainText("Total pay: $920.00.");
});

test("the share link carries and restores every input, and Reset clears it", async ({ page }) => {
  await page.clock.install();
  await openTool(page, PAGE, USD);
  await hours(page).fill("48");
  await other(page).fill("60");
  await expect
    .poll(() => fragment(page))
    .toMatchObject({ r: "20", o: "60", w: "48", h: "40", x: "1.5", c: "USD" });
  // 48 × 20 + 60 = 1,020; regular rate 21.25; premium 0.5 × 21.25 × 8 = 85; total 1,105.
  await expect(result(page, "total")).toHaveText("$1,105.00");

  const restored = await page.context().newPage();
  await restored.goto(page.url());
  await waitForIsland(restored);
  await expect(hours(restored)).toHaveValue("48");
  await expect(other(restored)).toHaveValue("60");
  await expect(result(restored, "total")).toHaveText("$1,105.00");
  await restored.close();

  // An out-of-range value is brought into range, and the page says so.
  await page.goto(`${PAGE}#v=1&w=200&c=USD`);
  await waitForIsland(page);
  await expect(page.getByText("Some values in the link were not valid.")).toBeVisible();
  await expect(hours(page)).toHaveValue("168");

  // A malformed value is replaced with the default, and the page says so.
  await page.goto(`${PAGE}#v=1&w=many&c=USD`);
  await waitForIsland(page);
  await expect(page.getByText("Some values in the link were not valid.")).toBeVisible();
  await expect(hours(page)).toHaveValue("45");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(hours(page)).toHaveValue("45");
  expect(new URL(page.url()).hash).toBe("");
  await page.clock.runFor(1000);
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data", async ({ page }) => {
  await openTool(page, PAGE, USD);
  await expectNoUserDataRequests(page, async () => {
    await rate(page).fill("31.79");
    await hours(page).fill("47.25");
    await expect(result(page, "total")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("is listed on the Business hub and linked from the time card calculator", async ({ page }) => {
  await page.goto("/business/");
  await expect(
    page.locator("main").getByRole("link", { name: "Overtime Calculator", exact: true }).first(),
  ).toBeVisible();
  await page.goto("/time-card-calculator/");
  await expect(
    page.locator("main").getByRole("link", { name: "overtime calculator", exact: true }).first(),
  ).toHaveAttribute("href", PAGE);
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "#v=1&r=15&o=100&w=50&c=USD");
});
