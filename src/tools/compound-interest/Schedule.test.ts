// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { calculate, type Input, type Result, type ScheduleRow, scheduleCsv } from "./logic";
import Schedule from "./Schedule.svelte";

const DEFAULT_INPUT: Input = {
  initialDeposit: 10_000,
  monthlyContribution: 100,
  annualRate: 5,
  compounding: "monthly",
  years: 10,
  months: 0,
  timing: "end",
  contributionIncrease: 0,
};

const BOM = [0xef, 0xbb, 0xbf];

/** The CSV header row, written out here so the test does not reuse the component's labels. */
const headers = (period: "Year" | "Month", currency: string) => ({
  period,
  contributions: `Contributions (${currency})`,
  interest: `Interest (${currency})`,
  cumulativeContributions: `Total contributions (${currency})`,
  cumulativeInterest: `Total interest (${currency})`,
  endBalance: `End balance (${currency})`,
});

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;
let downloads: string[];
let blobs: Map<string, Blob>;
let clicked: { href: string; download: string; connected: boolean }[];

function render(result: Result, currency = "USD"): void {
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency });
  component = mount(Schedule, {
    target,
    props: {
      result,
      currency,
      locale: "en",
      formatValue: money.format,
      formatNumber: new Intl.NumberFormat("en-US").format,
      ondownload: (file: string) => downloads.push(file),
    },
  });
  flushSync();
}

const table = () =>
  [...target.querySelectorAll("tbody tr")].map((tr) =>
    [...tr.children].map((cell) => cell.textContent?.trim() ?? ""),
  );

/** Monthly rows always cover 1 month; only a yearly row can be a part-year. */
const expectedRows = (rows: readonly ScheduleRow[], yearly: boolean) => {
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  return rows.map((row) => [
    yearly && row.months < 12 ? `${row.period} (${row.months} of 12 months)` : String(row.period),
    money.format(row.contributions),
    money.format(row.interest),
    money.format(row.cumulativeContributions),
    money.format(row.cumulativeInterest),
    money.format(row.endBalance),
  ]);
};

function button(name: string): HTMLButtonElement {
  const found = [...target.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`no button "${name}"`);
  return found;
}

function showView(view: "yearly" | "monthly"): void {
  target.querySelector<HTMLInputElement>(`input[type="radio"][value="${view}"]`)?.click();
  flushSync();
}

const yearSelect = () => target.querySelector("select");

function chooseYear(year: number): void {
  const select = yearSelect();
  if (!select) throw new Error("no year select");
  select.value = String(year);
  select.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}

// Svelte's select binding reads the choice with `select.querySelector(":checked")`, which
// happy-dom does not match on options; answer it from `selectedIndex`, as browsers do
// (happy-dom's `selectedOptions` goes stale after a second `value` change).
const nativeQuery = HTMLSelectElement.prototype.querySelector;
beforeAll(() => {
  HTMLSelectElement.prototype.querySelector = function (this: HTMLSelectElement, selector: string) {
    return selector === ":checked"
      ? (this.options[this.selectedIndex] ?? null)
      : nativeQuery.call(this, selector);
  } as typeof nativeQuery;
});
afterAll(() => {
  HTMLSelectElement.prototype.querySelector = nativeQuery;
});

async function bytes(url: string | undefined): Promise<number[]> {
  const blob = url === undefined ? undefined : blobs.get(url);
  if (!blob) throw new Error(`no blob for ${url}`);
  return [...new Uint8Array(await blob.arrayBuffer())];
}

const encoded = (csv: string) => [...BOM, ...new TextEncoder().encode(csv)];

beforeEach(() => {
  vi.useFakeTimers();
  target = document.createElement("div");
  document.body.append(target);
  downloads = [];
  blobs = new Map();
  clicked = [];
  let next = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    const url = `blob:test/${++next}`;
    blobs.set(url, blob as Blob);
    return url;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push({ href: this.href, download: this.download, connected: this.isConnected });
  });
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  target.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Schedule", () => {
  it("lists logic.ts's yearly rows by default, the part-year included", () => {
    const result = calculate({ ...DEFAULT_INPUT, months: 6 });
    render(result);
    expect(target.querySelector("caption")?.textContent).toContain(
      "the last year covers fewer than 12 months",
    );
    expect(table()).toEqual(expectedRows(result.yearly, true));
    expect(table().at(-1)?.[0]).toBe("11 (6 of 12 months)");
    expect([...target.querySelectorAll("thead th")].map((th) => th.getAttribute("scope"))).toEqual(
      Array(6).fill("col"),
    );
    expect(target.querySelector("tbody th")?.getAttribute("scope")).toBe("row");
  });

  it("shows one year's months of logic.ts in monthly view, year 1 first", () => {
    const result = calculate({ ...DEFAULT_INPUT, months: 6 });
    render(result);
    expect(yearSelect()).toBeNull();
    showView("monthly");
    expect(yearSelect()?.value).toBe("1");
    expect(table()).toEqual(expectedRows(result.monthly.slice(0, 12), false));
    expect(target.querySelector("thead th")?.textContent).toBe("Month");
    expect(target.querySelector("caption")?.textContent).toContain(
      "for each month of year 1. Month 1 includes the starting deposit. The monthly CSV lists every month.",
    );
    expect([...(yearSelect()?.options ?? [])].map((o) => o.textContent?.trim())).toEqual([
      ...Array.from({ length: 10 }, (_, i) => String(i + 1)),
      "11 (6 of 12 months)",
    ]);

    chooseYear(4);
    expect(table()).toEqual(expectedRows(result.monthly.slice(36, 48), false));
    expect(table()[0]?.[0]).toBe("37");
    chooseYear(11);
    expect(table()).toEqual(expectedRows(result.monthly.slice(120), false));
    expect(table()).toHaveLength(6);
    expect(target.querySelector("caption")?.textContent).toContain("of year 11 (6 of 12 months)");
  });

  it("opens monthly view on year 1 again after yearly view, and drops the select there", () => {
    render(calculate(DEFAULT_INPUT));
    showView("monthly");
    chooseYear(7);
    showView("yearly");
    expect(yearSelect()).toBeNull();
    expect(table()).toHaveLength(10);
    showView("monthly");
    expect(yearSelect()?.value).toBe("1");
    expect(table()[0]?.[0]).toBe("1");
  });

  it("puts the year select after the switch and before the downloads", () => {
    render(calculate(DEFAULT_INPUT));
    showView("monthly");
    const order = [
      ...target.querySelectorAll<HTMLElement>("input[type='radio'], select, button"),
    ].map((el) => (el.tagName === "INPUT" ? (el as HTMLInputElement).value : el.tagName));
    expect(order).toEqual(["yearly", "monthly", "SELECT", "BUTTON", "BUTTON"]);
  });

  it("downloads the yearly CSV as BOM + scheduleCsv, byte for byte", async () => {
    const result = calculate(DEFAULT_INPUT);
    render(result);
    button("Download yearly CSV").click();
    const csv = scheduleCsv(result.yearly, headers("Year", "USD"), 2);
    expect(clicked).toEqual([
      { href: "blob:test/1", download: "compound-interest-schedule-yearly.csv", connected: false },
    ]);
    expect(blobs.get("blob:test/1")?.type).toBe("text/csv;charset=utf-8");
    expect(await bytes(clicked[0]?.href)).toEqual(encoded(csv));
    expect(downloads).toEqual(["compound-interest-schedule-yearly.csv"]);
  });

  it("downloads the monthly CSV whichever view is shown", async () => {
    const result = calculate({ ...DEFAULT_INPUT, months: 6 });
    render(result);
    button("Download monthly CSV").click();
    showView("monthly");
    chooseYear(3);
    button("Download monthly CSV").click();
    const csv = scheduleCsv(result.monthly, headers("Month", "USD"), 2);
    expect(clicked.map((c) => c.download)).toEqual([
      "compound-interest-schedule-monthly.csv",
      "compound-interest-schedule-monthly.csv",
    ]);
    expect(await bytes(clicked[0]?.href)).toEqual(encoded(csv));
    expect(await bytes(clicked[1]?.href)).toEqual(encoded(csv));
    expect(csv.split("\r\n")).toHaveLength(126 + 2);
  });

  it("rounds to the currency's minor unit and names it in the headers (JPY: 0 decimals)", async () => {
    const result = calculate(DEFAULT_INPUT);
    render(result, "JPY");
    button("Download yearly CSV").click();
    const csv = scheduleCsv(result.yearly, headers("Year", "JPY"), 0);
    expect(await bytes(clicked[0]?.href)).toEqual(encoded(csv));
    expect(csv.split("\r\n")[0]).toBe(
      "Year,Contributions (JPY),Interest (JPY),Total contributions (JPY),Total interest (JPY),End balance (JPY)",
    );
    expect(csv.split("\r\n")[10]).toMatch(/,31998$/);
  });

  it("revokes the object URL after the click and leaves no link in the page", () => {
    render(calculate(DEFAULT_INPUT));
    button("Download yearly CSV").click();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test/1");
    expect(target.querySelector("a")).toBeNull();
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("writes only plain numbers and constant headers (no CSV injection, default-case balance)", async () => {
    render(calculate({ ...DEFAULT_INPUT, months: 6 }));
    for (const name of ["Download yearly CSV", "Download monthly CSV"]) {
      button(name).click();
    }
    for (const { href } of clicked) {
      const text = new TextDecoder().decode(new Uint8Array((await bytes(href)).slice(3)));
      const [header = "", ...rows] = text.split("\r\n").slice(0, -1);
      for (const label of header.split(",")) expect(label).not.toMatch(/^[=+\-@\t\r]/);
      for (const row of rows) {
        for (const value of row.split(",")) expect(value).toMatch(/^-?\d+(\.\d+)?$/);
      }
    }
    // The default input without extra months: 10 years, final balance 31,998.32.
    clicked = [];
    unmount(component as ReturnType<typeof mount>);
    render(calculate(DEFAULT_INPUT));
    button("Download yearly CSV").click();
    const text = new TextDecoder().decode(new Uint8Array((await bytes(clicked[0]?.href)).slice(3)));
    expect(text.split("\r\n").at(-2)).toMatch(/^10,.*,31998\.32$/);
  });
});
