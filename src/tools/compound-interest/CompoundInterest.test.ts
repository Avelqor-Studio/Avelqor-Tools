// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exampleResolver } from "../../lib/content/worked-example";
import { type PublishedToolState, subscribeToolState } from "../../lib/url-state";
import type { ToolMeta } from "../types";
import CompoundInterest from "./CompoundInterest.svelte";
import { example } from "./example";
import { calculate, type Input } from "./logic";
import { ANNOUNCE_MS, DEBOUNCE_MS } from "./state";
import tool from "./tool";

type Summary = { finalBalance: string; totalContributions: string; totalInterest: string };

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

function setLanguages(languages: readonly string[]): void {
  Object.defineProperty(navigator, "languages", { value: languages, configurable: true });
}

function render(hash = ""): void {
  window.history.replaceState(null, "", `/compound-interest/${hash}`);
  component = mount(CompoundInterest, { target, props: { locale: "en" } });
  flushSync();
  // The browser locale and a shared link take over in their own task after mount.
  vi.advanceTimersByTime(0);
  flushSync();
}

const field = (label: string): HTMLInputElement | HTMLSelectElement => {
  const labelEl = [...target.querySelectorAll("label")].find((el) =>
    el.textContent?.trim().startsWith(label),
  );
  const id = labelEl?.getAttribute("for");
  const control = id ? target.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`) : null;
  if (!control) throw new Error(`no field "${label}"`);
  return control;
};

function type(label: string, value: string): void {
  const control = field(label);
  control.value = value;
  control.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

function choose(label: string, value: string): void {
  const control = field(label);
  control.value = value;
  control.dispatchEvent(new Event("change", { bubbles: true }));
  control.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

/** Advances fake time in small steps: Svelte runs effects in microtasks, after each timer. */
function settle(ms = DEBOUNCE_MS): void {
  for (let elapsed = 0; elapsed < ms; elapsed += 10) {
    vi.advanceTimersByTime(Math.min(10, ms - elapsed));
    flushSync();
  }
}

const summary = (): Summary | null => {
  const text = (key: string) => target.querySelector(`[data-result="${key}"]`)?.textContent ?? null;
  const finalBalance = text("finalBalance");
  if (finalBalance === null) return null;
  return {
    finalBalance,
    totalContributions: text("totalContributions") ?? "",
    totalInterest: text("totalInterest") ?? "",
  };
};

const announcer = () => target.querySelector("[data-announcer]")?.textContent ?? "";

function formatted(input: Input, locale: string, currency: string): Summary {
  const result = calculate(input);
  const format = (key: keyof Summary) =>
    new Intl.NumberFormat(locale, { ...example.formats?.[`result.${key}`], currency }).format(
      result[key],
    );
  return {
    finalBalance: format("finalBalance"),
    totalContributions: format("totalContributions"),
    totalInterest: format("totalInterest"),
  };
}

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

// Svelte's select binding reads the choice with `select.querySelector(":checked")`, which
// happy-dom does not match on options; answer it from `selectedOptions`, as browsers do.
const nativeQuery = HTMLSelectElement.prototype.querySelector;
beforeAll(() => {
  HTMLSelectElement.prototype.querySelector = function (this: HTMLSelectElement, selector: string) {
    return selector === ":checked"
      ? (this.selectedOptions[0] ?? null)
      : nativeQuery.call(this, selector);
  } as typeof nativeQuery;
});
afterAll(() => {
  HTMLSelectElement.prototype.querySelector = nativeQuery;
});

beforeEach(() => {
  vi.useFakeTimers();
  setLanguages(["en-US"]);
  target = document.createElement("div");
  document.body.append(target);
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  target.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CompoundInterest", () => {
  it("shows logic.ts results for the defaults", () => {
    render();
    expect(summary()).toEqual(formatted(DEFAULT_INPUT, "en-US", "USD"));
    expect(summary()?.finalBalance).toBe("$31,998.32");
  });

  it("updates the summary within the debounce, not on the keystroke", () => {
    render();
    type("Initial deposit", "5000");
    expect(summary()?.finalBalance).toBe("$31,998.32");
    settle();
    expect(summary()).toEqual(
      formatted({ ...DEFAULT_INPUT, initialDeposit: 5000 }, "en-US", "USD"),
    );
  });

  it("matches logic.ts for every changed input", () => {
    render();
    type("Initial deposit", "2500");
    type("Monthly contribution", "250");
    type("Annual interest rate (%)", "7.25");
    choose("Compounding", "quarterly");
    type("Years", "25");
    type("Extra months", "6");
    type("Yearly contribution increase (%)", "2");
    const start = target.querySelector<HTMLInputElement>('input[type="radio"][value="start"]');
    start?.click();
    flushSync();
    settle();
    expect(summary()).toEqual(
      formatted(
        {
          initialDeposit: 2500,
          monthlyContribution: 250,
          annualRate: 7.25,
          compounding: "quarterly",
          years: 25,
          months: 6,
          timing: "start",
          contributionIncrease: 2,
        },
        "en-US",
        "USD",
      ),
    );
  });

  it("shows an inline error and hides the results while a field is invalid", () => {
    render();
    type("Years", "101");
    settle();
    const years = field("Years");
    const errorId = years.getAttribute("aria-describedby");
    expect(years.getAttribute("aria-invalid")).toBe("true");
    expect(errorId).toBeTruthy();
    expect(target.querySelector(`#${errorId}`)?.textContent?.trim()).toBe(
      "Enter a number from 1 to 100.",
    );
    expect(summary()).toBeNull();
    expect(target.textContent).toContain("Fix the highlighted fields to see the results.");

    type("Years", "");
    settle();
    expect(target.querySelector(`#${errorId}`)?.textContent?.trim()).toBe("Enter a number.");

    type("Years", "12");
    settle();
    expect(years.getAttribute("aria-invalid")).toBeNull();
    expect(summary()).toEqual(formatted({ ...DEFAULT_INPUT, years: 12 }, "en-US", "USD"));
  });

  it("formats in the browser locale with its currency, as the worked example would", () => {
    setLanguages(["de-DE"]);
    render();
    expect(summary()).toEqual(formatted(DEFAULT_INPUT, "de-DE", "EUR"));
    choose("Currency", "GBP");
    settle();
    expect(summary()).toEqual(formatted(DEFAULT_INPUT, "de-DE", "GBP"));
  });

  it("equals the worked example for the same inputs and locale", () => {
    setLanguages(["en"]);
    const inputs = { ...DEFAULT_INPUT, initialDeposit: 0, years: 10 };
    render();
    type("Initial deposit", "0");
    settle();
    const resolve = exampleResolver({ example } as ToolMeta, inputs, "en");
    const worked = (key: keyof Summary) =>
      resolve({ name: `result.${key}`, root: "result", keys: [key] });
    expect(summary()).toEqual({
      finalBalance: worked("finalBalance"),
      totalContributions: worked("totalContributions"),
      totalInterest: worked("totalInterest"),
    });
    expect(summary()?.finalBalance).toBe("$15,528.23");
  });

  it("writes the fragment with replaceState and restores every input from it", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    render();
    type("Initial deposit", "2500.5");
    type("Monthly contribution", "75.25");
    type("Annual interest rate (%)", "4.125");
    choose("Compounding", "daily");
    type("Years", "30");
    type("Extra months", "6");
    type("Yearly contribution increase (%)", "2.5");
    target.querySelector<HTMLInputElement>('input[type="radio"][value="start"]')?.click();
    choose("Currency", "EUR");
    settle(1000);
    const hash = window.location.hash;
    expect(hash).toBe("#v=1&c=EUR&d=2500.5&f=daily&g=2.5&m=75.25&n=6&r=4.125&t=start&y=30");
    expect(replace).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    unmount(component as ReturnType<typeof mount>);
    target.replaceChildren();
    render(hash);
    expect(field("Initial deposit").value).toBe("2500.5");
    expect(field("Monthly contribution").value).toBe("75.25");
    expect(field("Annual interest rate (%)").value).toBe("4.125");
    expect(field("Compounding").value).toBe("daily");
    expect(field("Years").value).toBe("30");
    expect(field("Extra months").value).toBe("6");
    expect(field("Yearly contribution increase (%)").value).toBe("2.5");
    expect(target.querySelector<HTMLInputElement>('input[value="start"]')?.checked).toBe(true);
    expect(field("Currency").value).toBe("EUR");
    expect(target.textContent).not.toContain("were not valid");
  });

  it("never writes an invalid value to the fragment", () => {
    render();
    type("Years", "20");
    settle(1000);
    expect(window.location.hash).toBe("#v=1&c=USD&y=20");
    type("Years", "500");
    settle(1000);
    expect(window.location.hash).toBe("#v=1&c=USD&y=20");
  });

  it("restores a link with bad values to defaults and says so", () => {
    render("#v=1&y=500&r=abc");
    expect(field("Years").value).toBe("100");
    expect(field("Annual interest rate (%)").value).toBe("5");
    expect(target.textContent).toContain("Some values in the link were not valid.");
  });

  it("ignores an in-page anchor", () => {
    render("#faq");
    expect(summary()?.finalBalance).toBe("$31,998.32");
    expect(window.location.hash).toBe("#faq");
  });

  it("publishes the current state on every change", () => {
    const seen: PublishedToolState[] = [];
    render();
    const stop = subscribeToolState((published) => seen.push(published));
    expect(seen.at(-1)?.state).toEqual({ ...DEFAULT_INPUT, currency: "auto" });
    type("Monthly contribution", "300");
    settle();
    expect(seen.at(-1)?.state).toEqual({
      ...DEFAULT_INPUT,
      monthlyContribution: 300,
      currency: "USD",
    });
    // The island publishes tool.ts's own nextStep and sensitiveKeys.
    expect(seen.at(-1)?.tool.nextStep).toBe(tool.nextStep);
    expect(seen.at(-1)?.tool.sensitiveKeys).toEqual(tool.sensitiveKeys);
    stop();
  });

  it("resets inputs and fragment", () => {
    render("#v=1&y=20&c=EUR");
    const reset = [...target.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Reset"),
    );
    reset?.click();
    flushSync();
    expect(field("Years").value).toBe("10");
    expect(window.location.hash).toBe("");
    settle(1000);
    expect(window.location.hash).toBe("");
  });

  it("copies the current URL", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render();
    type("Years", "20");
    settle();
    copyButton().click();
    await vi.waitFor(() => expect(target.textContent).toContain("Link copied."));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/#v=1&c=USD&y=20$/));
  });

  it("reports a failed copy without throwing", async () => {
    const writeText = vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render();
    copyButton().click();
    await vi.waitFor(() => expect(target.textContent).toContain("The link could not be copied."));
  });

  it("reports a missing clipboard API without throwing", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render();
    copyButton().click();
    await vi.waitFor(() => expect(target.textContent).toContain("The link could not be copied."));
  });

  it("announces the final balance only after input is quiet", () => {
    render();
    settle(ANNOUNCE_MS * 2);
    expect(announcer()).toBe("");
    type("Years", "2");
    settle();
    type("Years", "20");
    settle();
    expect(announcer()).toBe("");
    settle(ANNOUNCE_MS);
    expect(announcer()).toBe(`Final balance: ${summary()?.finalBalance}.`);
  });

  it("never announces a stale value once input is invalid", () => {
    render();
    type("Years", "20");
    settle();
    // The invalid keystroke lands 10 ms before the pending announcement would fire.
    settle(ANNOUNCE_MS - 10);
    type("Years", "500");
    // Checked at every step: the old balance must not be read out before the invalid commit.
    for (let step = 0; step < (ANNOUNCE_MS * 2) / 10; step++) {
      settle(10);
      expect(announcer()).toBe("");
    }

    type("Years", "20");
    settle(ANNOUNCE_MS + DEBOUNCE_MS);
    expect(announcer()).toContain("Final balance");
    type("Years", "0");
    settle();
    expect(announcer()).toBe("");
  });
});

describe("CompoundInterest chart", () => {
  const chart = () => target.querySelector<SVGSVGElement>('svg[role="img"]');
  const drawn = () =>
    [...target.querySelectorAll<SVGGElement>("g[data-values]")].map((g) =>
      (g.dataset["values"] ?? "").split(" ").map(Number),
    );
  const table = () =>
    [...target.querySelectorAll("figure tbody tr")].map((tr) =>
      [...tr.children].map((cell) => cell.textContent?.trim() ?? ""),
    );
  const xLabels = () =>
    [...target.querySelectorAll(".x-axis text")].map((el) => el.textContent?.trim());
  const yLabels = () =>
    [...target.querySelectorAll(".y-axis span")].map((el) => el.textContent?.trim() ?? "");
  const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const MAX_HASH = "#v=1&c=USD&d=1000000000&f=daily&g=100&m=10000000&n=11&r=100&t=start&y=100";

  it("draws and tabulates the yearly rows of logic.ts, the part-year included", () => {
    render();
    type("Extra months", "6");
    settle();
    const { yearly, finalBalance } = calculate({ ...DEFAULT_INPUT, months: 6 });
    expect(drawn()).toEqual(
      yearly.map((row) => [row.cumulativeContributions, row.cumulativeInterest]),
    );
    expect(table()).toEqual(
      yearly.map((row) => [
        row.months < 12 ? `${row.period} (${row.months} of 12 months)` : String(row.period),
        usd.format(row.cumulativeContributions),
        usd.format(row.cumulativeInterest),
        usd.format(row.endBalance),
      ]),
    );
    expect(table().at(-1)).toEqual([
      "11 (6 of 12 months)",
      summary()?.totalContributions,
      summary()?.totalInterest,
      usd.format(finalBalance),
    ]);
    expect(table().at(-1)?.[3]).toBe(summary()?.finalBalance);
    expect(yLabels()[0]).toBe("$0");
  });

  it("labels 1 bar for 1 year and every 20th of 100 years, with every year in the table", () => {
    render();
    type("Years", "1");
    settle();
    expect(drawn()).toHaveLength(1);
    expect(xLabels()).toEqual(["1"]);

    type("Years", "100");
    settle();
    expect(drawn()).toHaveLength(100);
    expect(table()).toHaveLength(100);
    expect(xLabels()).toEqual(["20", "40", "60", "80", "100"]);
  });

  it("removes the chart and table while input is invalid and brings them back", () => {
    render();
    expect(chart()).not.toBeNull();
    type("Annual interest rate (%)", "101");
    settle();
    expect(chart()).toBeNull();
    expect(target.querySelector("table, details")).toBeNull();
    type("Annual interest rate (%)", "6");
    settle();
    expect(chart()).not.toBeNull();
    expect(table()).toHaveLength(10);
  });

  it("updates the description with the inputs, never as a live region", () => {
    render();
    const desc = () =>
      target.querySelector(`#${chart()?.getAttribute("aria-describedby")}`)?.textContent ?? "";
    expect(desc()).toContain(`At the end of year 10, the balance is ${summary()?.finalBalance}`);
    type("Years", "12");
    settle();
    expect(desc()).toContain(`At the end of year 12, the balance is ${summary()?.finalBalance}`);
    expect(target.querySelector("figure [aria-live], figure [role='status']")).toBeNull();
  });

  it("uses compact ticks from 10,000 and full amounts in the table", () => {
    render();
    expect(yLabels().at(-1)).toMatch(/^\$\d+(\.\d)?K$/);
    expect(table()[0]?.[3]).toMatch(/^\$\d{1,3}(,\d{3})*\.\d{2}$/);
  });

  it("keeps the summary and table in full currency format at the largest valid input", () => {
    render(MAX_HASH);
    const { yearly, finalBalance } = calculate({
      initialDeposit: 1e9,
      monthlyContribution: 1e7,
      annualRate: 100,
      compounding: "daily",
      years: 100,
      months: 11,
      timing: "start",
      contributionIncrease: 100,
    });
    expect(Number.isFinite(finalBalance)).toBe(true);
    expect(drawn()).toHaveLength(101);
    expect(table()).toHaveLength(101);
    expect(yLabels().at(-1)).toMatch(/E\d+$/);
    expect(yLabels()[0]).toBe("$0");
    expect(summary()?.finalBalance).toBe(usd.format(finalBalance));
    expect(summary()?.finalBalance).not.toMatch(/E/);
    for (const row of table())
      for (const cell of row.slice(1)) expect(cell).not.toMatch(/E|K|M|B|T/);
    expect(table().at(-1)?.[3]).toBe(usd.format(yearly.at(-1)?.endBalance ?? Number.NaN));
  });
});

describe("CompoundInterest schedule", () => {
  const schedule = () => target.querySelector("section:has(> h3)");
  const button = (name: string) =>
    [...target.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);

  it("shows the yearly schedule under the chart, whose table stays", () => {
    render();
    expect(schedule()?.querySelector("h3")?.textContent).toBe("Schedule");
    expect(schedule()?.querySelectorAll("tbody tr")).toHaveLength(10);
    expect(target.querySelectorAll("figure tbody tr")).toHaveLength(10);
    expect(schedule()?.querySelector("tbody tr:last-child td:last-child")?.textContent).toBe(
      summary()?.finalBalance,
    );
  });

  it("removes the schedule and both downloads while input is invalid and brings them back", () => {
    render();
    type("Years", "0");
    settle();
    expect(schedule()).toBeNull();
    expect(target.querySelector('input[type="radio"][value="monthly"]')).toBeNull();
    expect(button("Download yearly CSV")).toBeUndefined();
    expect(button("Download monthly CSV")).toBeUndefined();
    type("Years", "3");
    settle();
    expect(schedule()?.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(button("Download yearly CSV")).toBeDefined();
    expect(button("Download monthly CSV")).toBeDefined();
  });

  it("keeps the chosen year while it exists and clamps it to the last year otherwise", () => {
    render();
    target.querySelector<HTMLInputElement>('input[type="radio"][value="monthly"]')?.click();
    flushSync();
    const year = () => (field("Year shown") as HTMLSelectElement).value;
    const firstMonth = () => schedule()?.querySelector("tbody th")?.textContent;
    choose("Year shown", "8");
    expect(firstMonth()).toBe("85");
    type("Years", "12");
    settle();
    expect(year()).toBe("8");
    expect(firstMonth()).toBe("85");
    type("Years", "5");
    settle();
    expect(year()).toBe("5");
    expect(firstMonth()).toBe("49");
    type("Years", "12");
    settle();
    expect(year()).toBe("5");
    expect(schedule()?.querySelectorAll("tbody tr")).toHaveLength(12);
  });

  it("reports a started download through the existing status, without a new live region", () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test/1");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render();
    const statuses = target.querySelectorAll("[role='status']").length;
    button("Download monthly CSV")?.click();
    flushSync();
    expect(announcer()).toBe("Download started: compound-interest-schedule-monthly.csv.");
    expect(target.querySelectorAll("[role='status']")).toHaveLength(statuses);
    expect(schedule()?.querySelector("[role='status']")).toBeNull();
    // The only polite region in the schedule is the view switch's Field error slot, always empty.
    const live = [...(schedule()?.querySelectorAll("[aria-live]") ?? [])];
    expect(live.map((el) => [el.className.includes("error"), el.textContent?.trim()])).toEqual([
      [true, ""],
    ]);
  });
});

function copyButton(): HTMLButtonElement {
  const button = [...target.querySelectorAll("button")].find((b) =>
    b.textContent?.includes("Copy link"),
  );
  if (!button) throw new Error("no Copy link button");
  return button;
}
