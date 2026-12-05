/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Download, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectNoAxeViolations } from "./helpers/axe";
import { expectNoUserDataRequests } from "./helpers/network";

// Runs in the `dev-pages` project against `astro dev`: the island preview
// (src/pages/dev/_compound-interest.astro) exists only on the dev server. The built tool page has
// its own e2e spec (compound-interest.spec.ts).
const PREVIEW = "/dev/compound-interest/";
const CHART_TABLE = /Balance at the end of each year/;
const SCHEDULE_TABLE = /Contributions, interest and balance for each/;

async function open(page: Page, path = PREVIEW): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(path);
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
  return problems;
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no axe violations, valid and invalid (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const problems = await open(page);
    // The whole page in every state, same rules, violations only. Legacy mode runs axe once in
    // the page instead of per frame plus a merge in a new blank page: 444 vs 995 ms per run here,
    // which the CI runner needed (27.7 s of 30 s in one run). It differs only for cross-origin
    // frames, so the page must have none.
    const axe = { legacy: true };
    await expect(page.locator("iframe, frame, object, embed")).toHaveCount(0);
    const chart = page.getByRole("img", { name: "Balance by year" });
    await expect(chart).toBeVisible();
    await expectNoAxeViolations(page, axe);

    // The chart's data table, expanded, and the schedule in both views.
    await page.getByText("Show the data as a table").click();
    await expect(page.getByRole("table", { name: CHART_TABLE })).toBeVisible();
    await expect(page.getByRole("table", { name: SCHEDULE_TABLE })).toBeVisible();
    await expectNoAxeViolations(page, axe);
    await page.getByLabel("Month", { exact: true }).check();
    await expect(page.getByRole("table", { name: /for each month/ })).toBeVisible();
    await expectNoAxeViolations(page, axe);

    await page.getByLabel("Years").fill("500");
    await expect(page.getByText("Enter a number from 1 to 100.")).toBeVisible();
    await expect(chart).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Download .* CSV/ })).toHaveCount(0);
    await expectNoAxeViolations(page, axe);
    expect(problems).toEqual([]);
  });
}

// Every input at its maximum: about $7.6E52, scientific y ticks, 101 bars.
const MAX_HASH = "#v=1&c=USD&d=1000000000&f=daily&g=100&m=10000000&n=11&r=100&t=start&y=100";

for (const [name, hash, labels] of [
  ["1 year", "#v=1&c=USD&y=1", 1],
  ["100 years 11 months at the largest input", MAX_HASH, 5],
] as const) {
  test(`chart fits 360 px with ${name}: labels apart, no page overflow`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const problems = await open(page, `${PREVIEW}${hash}`);
    await expect(page.getByRole("img", { name: "Balance by year" })).toBeVisible();
    const boxes = await page.locator(".x-axis text").evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }),
    );
    expect(boxes).toHaveLength(labels);
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]?.left ?? 0).toBeGreaterThan((boxes[i - 1]?.right ?? 0) + 4);
    }
    const yBoxes = await page
      .locator(".y-axis span")
      .evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect()).map((b) => ({ top: b.top, bottom: b.bottom })),
      );
    for (let i = 1; i < yBoxes.length; i++) {
      // column-reverse: each later tick sits above the previous one.
      expect(yBoxes[i]?.bottom ?? 0).toBeLessThanOrEqual(yBoxes[i - 1]?.top ?? 0);
    }

    await page.getByText("Show the data as a table").click();
    const region = page.getByRole("region", { name: CHART_TABLE });
    await expect(region).toBeVisible();
    // Monthly view: one year's months; at the largest input, the final part-year of 11 months.
    await page.getByLabel("Month", { exact: true }).check();
    const schedule = page.getByRole("region", { name: /for each month/ });
    await expect(schedule.locator("tbody tr")).toHaveCount(12);
    if (hash === MAX_HASH) {
      await page.getByLabel("Year shown").selectOption("101");
      await expect(schedule.locator("tbody tr")).toHaveCount(11);
      await expect(schedule.locator("tbody th").last()).toHaveText("1,211");
    }
    // Elements reaching past the viewport, named, so a failure says what overflows.
    const overflowing = await page.evaluate(() =>
      [...document.querySelectorAll("body *")]
        .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth)
        .filter((el) => !el.closest(".scroll, astro-dev-toolbar"))
        .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
    );
    expect(overflowing).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    if (hash === MAX_HASH) {
      // The long amounts scroll inside the table's region, not the page.
      expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      expect(await schedule.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      await expect(page.locator('[data-result="finalBalance"]')).not.toContainText("E");
    }
    expect(problems).toEqual([]);
  });
}

test("shows the finance notice below the results", async ({ page }) => {
  await open(page);
  const notice = page.getByRole("note");
  await expect(notice).toHaveText(
    "This calculator gives estimates for planning. It is not financial advice.",
  );
  const results = page.getByRole("region", { name: "Results" });
  const [resultsBox, noticeBox] = [await results.boundingBox(), await notice.boundingBox()];
  expect(noticeBox?.y).toBeGreaterThan((resultsBox?.y ?? 0) + (resultsBox?.height ?? 0));
});

test("works with the keyboard alone", async ({ page }) => {
  await open(page);
  await page.getByLabel("Initial deposit").focus();
  const order: string[] = [];
  for (let i = 0; i < 16; i++) {
    order.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (el?.getAttribute("role") === "region") return "region";
        const label =
          el?.closest("label") ?? (el?.id ? document.querySelector(`label[for="${el.id}"]`) : null);
        return (label?.textContent ?? el?.textContent ?? el?.getAttribute("value") ?? "").trim();
      }),
    );
    await page.keyboard.press("Tab");
  }
  expect(order.slice(0, 7)).toEqual([
    "Initial deposit*",
    "Monthly contribution*",
    "Annual interest rate (%)*",
    "Compounding",
    "Years*",
    "Extra months (optional)",
    "At the end of each month",
  ]);
  expect(order.slice(8)).toEqual([
    "Currency",
    "Show the data as a table",
    "Year",
    "Download yearly CSV",
    "Download monthly CSV",
    "region",
    "Copy link",
    "Reset",
  ]);

  // Monthly view: the year select comes after the switch and before the downloads.
  await page.getByLabel("Month", { exact: true }).check();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Year shown")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Download yearly CSV" })).toBeFocused();

  // Enter on a focused download button saves the file.
  await page.getByRole("button", { name: "Download yearly CSV" }).focus();
  const download = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  expect((await download).suggestedFilename()).toBe("compound-interest-schedule-yearly.csv");

  await page.getByLabel("Years").focus();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("20");
  await expect(page.locator('[data-result="finalBalance"]')).not.toHaveText("$31,998.32");
  await expect(page).toHaveURL(/#v=1&c=[A-Z]{3}&y=20$/);
});

async function csvText(download: Download): Promise<string> {
  const bytes = readFileSync(await download.path());
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  return bytes.subarray(3).toString("utf8");
}

test("downloads yearly and monthly CSV without any request", async ({ page }) => {
  const problems = await open(page);
  const files: Record<string, string> = {};
  for (const view of ["yearly", "monthly"]) {
    await expectNoUserDataRequests(page, async () => {
      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: `Download ${view} CSV` }).click();
      const file = await download;
      expect(file.suggestedFilename()).toBe(`compound-interest-schedule-${view}.csv`);
      files[view] = await csvText(file);
    });
  }
  const amounts =
    "Contributions (USD),Interest (USD),Total contributions (USD),Total interest (USD),End balance (USD)";
  const yearly = (files["yearly"] ?? "").split("\r\n");
  const monthly = (files["monthly"] ?? "").split("\r\n");
  expect(yearly[0]).toBe(`Year,${amounts}`);
  expect(monthly[0]).toBe(`Month,${amounts}`);
  // Header + rows + the empty string after the final CRLF.
  expect(yearly).toHaveLength(12);
  expect(monthly).toHaveLength(122);
  expect(yearly.at(-1)).toBe("");
  // 10,000 plus 100 a month at 5 % monthly for 10 years ends at 31,998.32.
  expect(yearly.at(-2)).toBe("10,1200.00,1525.54,22000.00,9998.32,31998.32");
  expect(monthly.at(-2)).toMatch(/^120,.*,31998\.32$/);
  await expect(page.locator("[data-announcer]")).toHaveText(
    "Download started: compound-interest-schedule-monthly.csv.",
  );
  expect(problems).toEqual([]);
});

test("changes the fragment without adding history entries", async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => history.length);
  await page.getByLabel("Monthly contribution").fill("250");
  await page.getByLabel("Years").fill("15");
  await expect(page).toHaveURL(/#v=1&.*m=250.*y=15/);
  expect(await page.evaluate(() => history.length)).toBe(before);
});

test("restores every input from a link", async ({ page }) => {
  await open(page, `${PREVIEW}#v=1&c=EUR&d=2500.5&f=daily&g=2.5&m=75.25&n=6&r=4.125&t=start&y=30`);
  await expect(page.getByLabel("Initial deposit")).toHaveValue("2500.5");
  await expect(page.getByLabel("Monthly contribution")).toHaveValue("75.25");
  await expect(page.getByLabel("Annual interest rate (%)")).toHaveValue("4.125");
  await expect(page.getByLabel("Compounding")).toHaveValue("daily");
  await expect(page.getByLabel("Years")).toHaveValue("30");
  await expect(page.getByLabel("Extra months")).toHaveValue("6");
  await expect(page.getByLabel("Yearly contribution increase (%)")).toHaveValue("2.5");
  await expect(page.getByLabel("At the start of each month")).toBeChecked();
  await expect(page.getByLabel("Currency")).toHaveValue("EUR");
  await expect(page.locator('[data-result="finalBalance"]')).toContainText("€");
});

test("dist/ ships no island preview route", () => {
  // `pnpm test:e2e` builds dist/ before Playwright starts.
  expect(existsSync("dist/index.html")).toBe(true);
  expect(existsSync("dist/dev/compound-interest")).toBe(false);
  const leaks: string[] = [];
  for (const entry of readdirSync("dist", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:html|xml|txt|json)$/.test(entry.name)) continue;
    const file = join(entry.parentPath, entry.name);
    if (
      /dev\/compound-interest|Compound interest calculator \(preview\)/.test(
        readFileSync(file, "utf8"),
      )
    ) {
      leaks.push(file);
    }
  }
  expect(leaks).toEqual([]);
});

// Under `astro dev` every part hydrates with the island (Deferred.svelte), so a value typed
// before hydration is read back while the island's root hydrates, before the debounce effect's
// first run. That run must commit it rather than skip it as "what the results already show".
for (const path of [PREVIEW, "/mortgage-calculator/"]) {
  test(`${path}: a value typed before hydration reaches the results`, async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() === "script") await held;
      await route.continue();
    });
    await page.goto(path, { waitUntil: "commit" });
    const island = page.locator("astro-island:has(.calculator)");
    const amount = island.locator("input[type='number']").first();
    const primary = island.locator(".primary .figures").first();
    await expect(amount).toBeAttached();
    const before = await primary.textContent();
    const typed = String(Math.round(Number(await amount.inputValue()) * 1.1));
    await amount.fill(typed);
    release();
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));
    await expect(amount).toHaveValue(typed);
    await expect(primary).not.toHaveText(before ?? "");
  });
}
