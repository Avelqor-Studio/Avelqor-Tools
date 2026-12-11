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

// The time card calculator's built page: the server-rendered default (the worked example), a
// changed week with more overtime, a night shift past midnight, rounding to the quarter hour,
// hours only without a rate, validation, the keyboard and the announcement, the share link with
// every input, Reset, the network check, axe and the narrow layout. Expected figures are worked
// out here from the clock times, independent of src/lib: day = end − start − break (end on the
// next day when it is earlier), overtime = total − threshold, pay = hours × rate (× multiplier).
const PAGE = "/time-card-calculator/";
const NOTICE = /not legal or financial advice/;

const day = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const start = (page: Page, name: string) => day(page, name).getByLabel("Start", { exact: true });
const end = (page: Page, name: string) => day(page, name).getByLabel("End", { exact: true });
const rest = (page: Page, name: string) =>
  day(page, name).getByRole("spinbutton", { name: /^Unpaid break/ });
const rate = (page: Page) => page.getByRole("spinbutton", { name: /^Hourly rate/ });
const threshold = (page: Page) => page.getByRole("spinbutton", { name: /^Overtime after/ });
const multiplier = (page: Page) => page.getByRole("spinbutton", { name: /^Overtime rate/ });
const rounding = (page: Page) => page.getByLabel("Round clock times", { exact: true });
const row = (page: Page, index: number) => page.locator(`tr[data-day="${index}"]`);

test("server-renders the worked example in US dollars", async ({ request }) => {
  // Mon–Fri 08:00–17:00 less 30 min: 5 × 8 h 30 min = 42 h 30 min; 2 h 30 min over 40 h at
  // $30.00 is $75.00, plus 40 h at $20.00 = $800.00, so $875.00.
  await expectServerHtmlInUsd(request, PAGE, {
    result: "totalPay",
    value: "$875.00",
    example: "$875.00",
  });
  const html = await (await request.get(PAGE)).text();
  expect(html).toContain('data-result="total">42 h 30 min<');
  expect(html).toContain('data-result="regular">40 h<');
  expect(html).toContain('data-result="overtime">2 h 30 min<');
  expect(html).toContain('data-result="overtimePay">$75.00<');
});

test("shows the page: sections, worked example, sources, notice and the default result", async ({
  page,
  cspViolations,
}) => {
  const problems = await openTool(page, PAGE, "");
  await expect(page).toHaveTitle("Time Card Calculator: Hours Worked, Overtime and Pay");
  await expect(page.getByRole("heading", { level: 1, name: "Time Card Calculator" })).toBeVisible();
  for (const name of [
    "How to use the calculator",
    "How it works",
    "Overtime rules",
    "Rounding clock times",
    "Breaks",
    "The formulas",
    "Limits",
    "Sources",
    "Your numbers stay on your device",
    "Frequently asked questions",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  // The worked example's figures, computed at build time: 08:53–17:07 rounds to 09:00–17:00.
  await expect(page.locator("main")).toContainText("counts as 8 h instead of 8 h 14 min");
  await expect(page.locator("main")).toContainText(
    "from 22:00 to 06:30 with a 30-minute break is 8 h.",
  );

  await expect(start(page, "Monday")).toHaveValue("08:00");
  await expect(end(page, "Friday")).toHaveValue("17:00");
  await expect(rest(page, "Friday")).toHaveValue("30");
  await expect(start(page, "Saturday")).toHaveValue("");
  await expect(rate(page)).toHaveValue("20");
  await expect(threshold(page)).toHaveValue("40");
  await expect(multiplier(page)).toHaveValue("1.5");
  await expect(rounding(page)).toHaveValue("0");
  await expect(result(page, "total")).toHaveText("42 h 30 min");
  await expect(result(page, "totalPay")).toHaveText("$875.00");
  await expect(row(page, 0)).toContainText("8 h 30 min");
  await expect(row(page, 0)).toContainText("8.50");
  await expect(row(page, 6)).toContainText("Off");
  await expect(page.locator("tfoot")).toContainText("42.50");
  await expect(page.getByRole("button", { name: /calculate/i })).toHaveCount(0);
  await expectTrustworthyPage(page, cspViolations, NOTICE);
  expect(problems).toEqual([]);
});

test("adds a weekend day, a night shift and rounding to the totals and the pay", async ({
  page,
}) => {
  await openTool(page, PAGE, "");
  // Saturday 09:00–13:00, no break: 4 h more, so 46 h 30 min and 6 h 30 min of overtime.
  await start(page, "Saturday").fill("09:00");
  await end(page, "Saturday").fill("13:00");
  await expect(result(page, "total")).toHaveText("46 h 30 min");
  await expect(result(page, "overtime")).toHaveText("6 h 30 min");
  // 6.5 h × $30.00 = $195.00; with 40 h × $20.00 = $800.00, $995.00.
  await expect(result(page, "overtimePay")).toHaveText("$195.00");
  await expect(result(page, "totalPay")).toHaveText("$995.00");
  await expect(row(page, 5).locator("td").first()).toHaveText("4 h");

  // Sunday 22:00 to 06:30 the next morning less 30 min: 8 h. 54 h 30 min in all.
  await start(page, "Sunday").fill("22:00");
  await end(page, "Sunday").fill("06:30");
  await rest(page, "Sunday").fill("30");
  await expect(row(page, 6).locator("td").first()).toHaveText("8 h");
  await expect(result(page, "total")).toHaveText("54 h 30 min");

  // Monday 07:53–17:07 rounded to the quarter hour: 08:00–17:00, still 8 h 30 min after the
  // break; unrounded it is 8 h 44 min.
  await start(page, "Monday").fill("07:53");
  await end(page, "Monday").fill("17:07");
  await expect(row(page, 0)).toContainText("8 h 44 min");
  await rounding(page).selectOption("15");
  await expect(row(page, 0)).toContainText("8 h 30 min");
  await expect(result(page, "total")).toHaveText("54 h 30 min");

  // Overtime after 50 h at double time: 4 h 30 min × $40.00 = $180.00, 50 h × $20.00 = $1,000.00.
  await threshold(page).fill("50");
  await multiplier(page).fill("2");
  await expect(result(page, "overtime")).toHaveText("4 h 30 min");
  await expect(result(page, "overtimePay")).toHaveText("$180.00");
  await expect(result(page, "totalPay")).toHaveText("$1,180.00");
});

test("shows hours only when the hourly rate is empty", async ({ page }) => {
  await openTool(page, PAGE, "");
  await rate(page).fill("");
  await expect(result(page, "total")).toHaveText("42 h 30 min");
  await expect(result(page, "totalPay")).toHaveCount(0);
  await expect(result(page, "overtimePay")).toHaveCount(0);
});

test("validates the clock times, breaks and the overtime rule", async ({ page }) => {
  await openTool(page, PAGE, "");
  await end(page, "Monday").fill("");
  await expect(
    page.getByText("Enter both a start and an end time, or leave both empty."),
  ).toBeVisible();
  await expect(result(page, "total")).toHaveCount(0);
  await expect(page.getByText("Fix the highlighted fields to see the results.")).toBeVisible();

  await end(page, "Monday").fill("08:00");
  await expect(page.getByText("The end time can't be the same as the start time.")).toBeVisible();

  await end(page, "Monday").fill("09:00");
  await rest(page, "Monday").fill("60");
  await expect(
    page.getByText("The break must be shorter than the time between start and end."),
  ).toBeVisible();
  await rest(page, "Monday").fill("15.5");
  await expect(page.getByText("Enter whole minutes from 0 to 720.")).toBeVisible();
  await rest(page, "Monday").fill("15");
  await expect(result(page, "total")).toBeVisible();

  await multiplier(page).fill("0.5");
  await expect(page.getByText("Enter a number from 1 to 3.")).toBeVisible();
  await expect(result(page, "total")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("NaN");
  await expect(page.locator("main")).not.toContainText("Infinity");
});

/** Presses Tab until `target` has focus: a time input takes one Tab per segment (hour, minute…). */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 5; presses += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test("works with the keyboard and announces the total", async ({ page, browserName, isMobile }) => {
  await openTool(page, PAGE, "");
  // Monday's fields in order, then Tuesday's start.
  await start(page, "Monday").focus();
  await tabTo(page, end(page, "Monday"));
  await tabTo(page, rest(page, "Monday"));
  await tabTo(page, start(page, "Tuesday"));

  // Monday's start hour up from 08 to 09, so Monday is 7 h 30 min. Desktop Chromium steps the
  // focused hour with the arrow keys; WebKit's and the mobile time controls don't, so they fill it.
  if (browserName === "chromium" && !isMobile) {
    await start(page, "Monday").focus();
    await page.keyboard.press("ArrowUp");
  } else {
    await start(page, "Monday").fill("09:00");
  }
  await expect(start(page, "Monday")).toHaveValue("09:00");
  await expect(result(page, "total")).toHaveText("41 h 30 min");

  // Friday's break typed: 90 minutes, so Friday is 7 h 30 min too.
  await rest(page, "Friday").focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("90");
  await tabTo(page, start(page, "Saturday"));
  await expect(result(page, "total")).toHaveText("40 h 30 min");
  await expect(page.locator("[data-announcer]")).toHaveText("Total hours: 40 h 30 min.");

  // The pay group follows the days: rate, currency, threshold, multiplier, rounding.
  await rate(page).focus();
  await tabTo(page, page.getByLabel("Currency", { exact: true }));
  await tabTo(page, threshold(page));
  await tabTo(page, multiplier(page));
  await tabTo(page, rounding(page));
});

test("the share link carries and restores every input, and Reset clears it", async ({ page }) => {
  await page.clock.install();
  await openTool(page, PAGE, "#v=1&c=USD");
  await start(page, "Saturday").fill("10:00");
  await end(page, "Saturday").fill("12:15");
  await rounding(page).selectOption("6");
  // A few changes: the link carries every day and number, so a later default can't change it.
  await expect
    .poll(() => fragment(page))
    .toMatchObject({
      s0: "08:00",
      e0: "17:00",
      b0: "30",
      s5: "10:00",
      e5: "12:15",
      b5: "0",
      s6: "",
      n: "6",
      r: "20",
      c: "USD",
      h: "40",
      x: "1.5",
    });
  // 12:15 is halfway between 12:12 and 12:18 on 6-minute steps, so it rounds up: Saturday is
  // 2 h 18 min, 44 h 48 min in all.
  await expect(result(page, "total")).toHaveText("44 h 48 min");

  const other = await page.context().newPage();
  await other.goto(page.url());
  await waitForIsland(other);
  await expect(start(other, "Saturday")).toHaveValue("10:00");
  await expect(end(other, "Saturday")).toHaveValue("12:15");
  await expect(rounding(other)).toHaveValue("6");
  await expect(result(other, "total")).toHaveText("44 h 48 min");
  await other.close();

  // A malformed time is replaced with the default, and the page says so.
  await page.goto(`${PAGE}#v=1&s0=8am`);
  await waitForIsland(page);
  await expect(page.getByText("Some values in the link were not valid.")).toBeVisible();
  await expect(start(page, "Monday")).toHaveValue("08:00");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(start(page, "Saturday")).toHaveValue("");
  await expect(rounding(page)).toHaveValue("0");
  expect(new URL(page.url()).hash).toBe("");
  await page.clock.runFor(1000);
  expect(new URL(page.url()).hash).toBe("");
});

test("makes no request carrying user data", async ({ page }) => {
  await openTool(page, PAGE, "");
  await expectNoUserDataRequests(page, async () => {
    await start(page, "Saturday").fill("06:17");
    await end(page, "Saturday").fill("11:43");
    await rate(page).fill("31.79");
    await expect(result(page, "totalPay")).toBeVisible();
    await page.getByRole("button", { name: "Copy link" }).click();
  });
});

test("is listed on the Business hub", async ({ page }) => {
  await page.goto("/business/");
  await expect(
    page.locator("main").getByRole("link", { name: "Time Card Calculator", exact: true }).first(),
  ).toBeVisible();
});

test("fits a 360 px screen with no sideways page scroll", async ({ page }) => {
  await expectFitsNarrowScreen(page, PAGE, "#v=1&s5=09:00&e5=13:00&n=15");
});
