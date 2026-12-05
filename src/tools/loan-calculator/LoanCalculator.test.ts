// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENCY_CODES, calculateLoan, type LoanInput } from "../../lib/finance";
import LoanCalculator from "./LoanCalculator.svelte";
import { ANNOUNCE_MS, DEBOUNCE_MS } from "./state";

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

// "Today" is 2026-03-15 in the test's time zone, so an empty first payment date is 2026-04-15.
const TODAY = new Date(2026, 2, 15, 12);
const AUTO_START = "2026-04-15";

const DEFAULTS: LoanInput = {
  principal: 20_000,
  annualRate: 6,
  termMonths: 60,
  frequency: "monthly",
  currency: "USD",
  extraPayment: 0,
  firstPaymentDate: AUTO_START,
};

function setLanguages(languages: readonly string[]): void {
  Object.defineProperty(navigator, "languages", { value: languages, configurable: true });
}

function render(hash = ""): void {
  window.history.replaceState(null, "", `/loan-calculator/${hash}`);
  component = mount(LoanCalculator, { target, props: { locale: "en" } });
  flushSync();
  // The browser locale and today's date take over in their own task after mount.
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
  // As a person does: the currency selector lists every currency from its first focus.
  control.dispatchEvent(new FocusEvent("focus"));
  flushSync();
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

const result = (key: string): string | null =>
  target.querySelector(`[data-result="${key}"]`)?.textContent?.trim() ?? null;
const announcer = () => target.querySelector("[data-announcer]")?.textContent ?? "";

function button(name: string): HTMLButtonElement {
  const found = [...target.querySelectorAll("button")].find((b) => b.textContent?.includes(name));
  if (!found) throw new Error(`no button "${name}"`);
  return found;
}

const tableRows = () =>
  [...target.querySelectorAll("tbody tr")].map((tr) =>
    [...tr.children].map((cell) => cell.textContent?.trim() ?? ""),
  );

// Svelte's select binding reads the choice with `select.querySelector(":checked")`, which
// happy-dom does not match on options; answer it from `selectedIndex`, as browsers do.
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

let blobs: Map<string, Blob>;
let clicked: { download: string }[];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(TODAY);
  setLanguages(["en-US"]);
  target = document.createElement("div");
  document.body.append(target);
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
    clicked.push({ download: this.download });
  });
});

afterEach(() => {
  if (component) unmount(component);
  component = undefined;
  target.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("LoanCalculator", () => {
  it("shows the engine's results for the defaults", () => {
    render();
    const expected = calculateLoan(DEFAULTS);
    expect(result("payment")).toBe("$386.66");
    expect(result("totalInterest")).toBe(
      new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
        expected.totalInterest,
      ),
    );
    expect(result("periods")).toBe("60");
    expect(result("payoffDate")).toBe("Mar 15, 2031");
    expect(result("interestSaved")).toBeNull();
    expect(result("periodsSaved")).toBeNull();
  });

  it("updates within the debounce, not on the keystroke", () => {
    render();
    type("Loan amount", "10000");
    expect(result("payment")).toBe("$386.66");
    settle();
    expect(result("payment")).toBe(
      new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
        calculateLoan({ ...DEFAULTS, principal: 10_000 }).payment,
      ),
    );
  });

  it("matches the engine for every frequency, a term in months and a rate of 0", () => {
    render();
    type("Years", "1");
    type("Extra months", "6");
    type("Annual interest rate", "0");
    choose("Payment frequency", "biweekly");
    settle();
    const expected = calculateLoan({
      ...DEFAULTS,
      annualRate: 0,
      termMonths: 18,
      frequency: "biweekly",
      firstPaymentDate: "2026-03-29",
    });
    // 20,000 / 39 = 512.820…, rounded up.
    expect(result("payment")).toBe("$512.83");
    expect(result("periods")).toBe(String(expected.periods));
    expect(result("totalInterest")).toBe("$0.00");
  });

  it("shows interest and payments saved only with an extra payment", () => {
    render();
    type("Extra payment", "100");
    settle();
    const expected = calculateLoan({ ...DEFAULTS, extraPayment: 100 });
    expect(expected.periodsSaved).toBeGreaterThan(0);
    expect(result("periodsSaved")).toBe(String(expected.periodsSaved));
    expect(result("interestSaved")).toBe(
      new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
        expected.interestSaved,
      ),
    );
    expect(target.textContent).toContain("Plus $100.00 extra each period.");
    type("Extra payment", "0");
    settle();
    expect(result("interestSaved")).toBeNull();
  });

  it("uses an explicit first payment date and keeps it out of the way of the default", () => {
    render();
    type("First payment date", "2027-01-31");
    settle();
    expect(result("payoffDate")).toBe("Dec 31, 2031");
    // The 31st clamps in short months; the final payment is on the 31st again.
    expect(calculateLoan({ ...DEFAULTS, firstPaymentDate: "2027-01-31" }).payoffDate).toBe(
      "2031-12-31",
    );
  });

  it("shows an inline error and hides the results while a field is invalid", () => {
    render();
    type("Loan amount", "0");
    settle();
    expect(result("payment")).toBeNull();
    expect(target.querySelector(".invalid")?.textContent).toContain("Fix the highlighted fields");
    expect(field("Loan amount").getAttribute("aria-invalid")).toBe("true");
    expect(field("Loan amount").getAttribute("aria-describedby")).toBeTruthy();
    expect(target.textContent).toContain("Enter a number from 0.01 to 10,000,000,000.");
    type("Loan amount", "20000");
    settle();
    expect(result("payment")).toBe("$386.66");
  });

  it("shows an error on the amount, never throws, for an amount that rounds to 0 yen", () => {
    render();
    choose("Currency", "JPY");
    type("Loan amount", "0.4");
    settle();
    expect(result("payment")).toBeNull();
    expect(field("Loan amount").getAttribute("aria-invalid")).toBe("true");
    expect(target.textContent).toContain("Enter a number from 0.01 to 10,000,000,000.");
    type("Loan amount", "1000000");
    settle();
    expect(field("Loan amount").getAttribute("aria-invalid")).toBeNull();
    expect(result("payment")).toMatch(/^¥\d{1,3}(,\d{3})*$/);
  });

  it("reports a term outside 1 month to 100 years on the years field", () => {
    render();
    type("Years", "0");
    settle();
    expect(field("Years").getAttribute("aria-invalid")).toBe("true");
    expect(target.textContent).toContain("Enter a term from 1 month to 100 years.");
    type("Years", "100");
    type("Extra months", "1");
    settle();
    expect(field("Years").getAttribute("aria-invalid")).toBe("true");
    type("Extra months", "0");
    settle();
    // 1,200 months at 6 %: the payment rounded up to 100.26 clears the loan 5 payments early.
    expect(result("periods")).toBe("1,195");
  });

  it("rejects a date that does not exist", () => {
    render();
    type("First payment date", "2026-02-30");
    settle();
    expect(result("payment")).toBeNull();
    expect(target.textContent).toContain("Enter a real date, or leave it empty.");
  });

  it("offers every ISO 4217 currency and rounds to its minor unit", () => {
    render();
    // Until first used, only the shown currency: load renders one option, not every code.
    const shown = [...field("Currency").querySelectorAll("option")].map((o) => o.textContent);
    expect(shown).toEqual(["US Dollar (USD)"]);
    expect(field("Currency").value).toBe("USD");
    field("Currency").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    flushSync();
    expect(field("Currency").querySelectorAll("option")).toHaveLength(CURRENCY_CODES.length);
    expect(field("Currency").value).toBe("USD");
    choose("Currency", "JPY");
    settle();
    expect(result("payment")).toMatch(/^¥\d{1,3}(,\d{3})*$/);
    choose("Currency", "KWD");
    settle();
    expect(result("payment")).toMatch(/^KWD\s?\d[\d,]*\.\d{3}$/);
    expect([...field("Currency").querySelectorAll("option")].some((o) => o.value === "XCG")).toBe(
      true,
    );
  });

  it("formats in the browser locale and its currency", () => {
    setLanguages(["de-DE"]);
    render();
    const expected = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
    expect(result("payment")).toBe(
      expected.format(calculateLoan({ ...DEFAULTS, currency: "EUR" }).payment),
    );
    expect(field("Currency").value).toBe("EUR");
  });
});

describe("LoanCalculator link state", () => {
  it("writes the fragment with replaceState and restores every input from it", () => {
    const replace = vi.spyOn(window.history, "replaceState");
    const push = vi.spyOn(window.history, "pushState");
    render();
    type("Loan amount", "12345.678");
    type("Annual interest rate", "4.125");
    type("Years", "12");
    type("Extra months", "7");
    choose("Payment frequency", "weekly");
    type("Extra payment", "50.5");
    type("First payment date", "2027-01-31");
    choose("Currency", "KWD");
    settle(1000);
    const hash = window.location.hash;
    expect(hash).toBe("#v=1&a=12345.678&c=KWD&d=2027-01-31&f=weekly&n=7&r=4.125&x=50.5&y=12");
    expect(replace).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    const before = result("payment");
    unmount(component as ReturnType<typeof mount>);
    target.replaceChildren();
    render(hash);
    expect(field("Loan amount").value).toBe("12345.678");
    expect(field("Annual interest rate").value).toBe("4.125");
    expect(field("Years").value).toBe("12");
    expect(field("Extra months").value).toBe("7");
    expect(field("Payment frequency").value).toBe("weekly");
    expect(field("Extra payment").value).toBe("50.5");
    expect(field("First payment date").value).toBe("2027-01-31");
    expect(field("Currency").value).toBe("KWD");
    expect(result("payment")).toBe(before);
    expect(target.textContent).not.toContain("were not valid");
  });

  it("leaves the default state and an empty date out of the link", () => {
    render();
    settle(1000);
    expect(window.location.hash).toBe("");
    type("Loan amount", "5000");
    settle(1000);
    expect(window.location.hash).toBe("#v=1&a=5000&c=USD");
  });

  it("never writes an invalid value to the fragment", () => {
    render();
    type("Years", "7");
    settle(1000);
    expect(window.location.hash).toBe("#v=1&c=USD&y=7");
    type("Years", "0");
    settle(1000);
    expect(window.location.hash).toBe("#v=1&c=USD&y=7");
  });

  it("replaces a bad value or date in a link and says so", () => {
    render("#v=1&a=999999999999&d=2026-13-40&c=ANG");
    expect(target.textContent).toContain("Some values in the link were not valid");
    expect(field("First payment date").value).toBe("");
    expect(field("Currency").value).toBe("USD");
    expect(result("payment")).not.toBeNull();
  });

  it("ignores an in-page anchor", () => {
    render("#faq");
    expect(window.location.hash).toBe("#faq");
    expect(target.textContent).not.toContain("were not valid");
  });

  it("resets inputs and fragment", () => {
    render("#v=1&a=5000&c=EUR");
    expect(field("Loan amount").value).toBe("5000");
    button("Reset").click();
    flushSync();
    settle(1000);
    expect(field("Loan amount").value).toBe("20000");
    expect(window.location.hash).toBe("");
  });

  it("copies the current URL and reports a failed copy without throwing", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render("#v=1&a=5000&c=EUR");
    button("Copy link").click();
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(target.textContent).toContain("Link copied.");

    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    button("Copy link").click();
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(target.textContent).toContain("The link could not be copied");
  });
});

describe("LoanCalculator schedule and CSV", () => {
  it("lists the first year of payments with ISO-derived dates and the engine's amounts", () => {
    render();
    const rows = tableRows();
    expect(rows).toHaveLength(12);
    const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
    const first = calculateLoan(DEFAULTS).schedule[0];
    expect(rows[0]).toEqual([
      "1",
      "Apr 15, 2026",
      money.format(first?.payment ?? 0),
      money.format(first?.principal ?? 0),
      money.format(first?.interest ?? 0),
      money.format(0),
      money.format(first?.balance ?? 0),
    ]);
    expect(rows[11]?.[0]).toBe("12");
  });

  it("shows one loan year at a time through the year selector", () => {
    render();
    const select = target.querySelector<HTMLSelectElement>(".schedule select");
    if (!select) throw new Error("no year select");
    expect(select.options).toHaveLength(5);
    select.value = "5";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    const rows = tableRows();
    expect(rows).toHaveLength(12);
    expect(rows[0]?.[0]).toBe("49");
    expect(rows[11]?.[0]).toBe("60");
    expect(target.querySelector("caption")?.textContent).toContain("year 5 of the loan");
  });

  it("shows 52 payments a year for a weekly loan, and no selector for a single year", () => {
    render();
    choose("Payment frequency", "weekly");
    settle();
    expect(tableRows()).toHaveLength(52);
    type("Years", "1");
    settle();
    expect(target.querySelector(".schedule select")).toBeNull();
    expect(tableRows()).toHaveLength(52);
  });

  it("clamps the chosen year when a shorter term removes it", () => {
    render();
    const select = target.querySelector<HTMLSelectElement>(".schedule select");
    if (!select) throw new Error("no year select");
    select.value = "5";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    type("Years", "2");
    settle();
    expect(tableRows()[0]?.[0]).toBe("13");
  });

  it("downloads every payment as a UTF-8 CSV with a BOM and tells the screen reader", async () => {
    render();
    button("Download CSV").click();
    flushSync();
    expect(clicked).toEqual([{ download: "loan-schedule.csv" }]);
    expect(announcer()).toBe("Download started: loan-schedule.csv.");
    const blob = [...blobs.values()][0] as Blob;
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = new TextDecoder().decode(bytes.slice(3)).split("\r\n");
    const schedule = calculateLoan(DEFAULTS).schedule;
    expect(lines).toHaveLength(schedule.length + 2);
    expect(lines[0]).toBe(
      "No.,Date,Payment (USD),Principal (USD),Interest (USD),Extra (USD),Balance (USD)",
    );
    const first = schedule[0];
    expect(lines[1]).toBe(
      `1,2026-04-15,${first?.payment.toFixed(2)},${first?.principal.toFixed(2)},${first?.interest.toFixed(2)},0.00,${first?.balance.toFixed(2)}`,
    );
    expect(lines[60]).toMatch(/^60,2031-03-15,.*,0\.00$/);
    expect(lines[61]).toBe("");
  });

  it("writes the CSV in the chosen currency's minor unit, with an extra payment column", async () => {
    render();
    choose("Currency", "JPY");
    type("Extra payment", "1000");
    settle();
    button("Download CSV").click();
    const blob = [...blobs.values()][0] as Blob;
    const lines = new TextDecoder()
      .decode(new Uint8Array(await blob.arrayBuffer()).slice(3))
      .split("\r\n");
    expect(lines[0]).toContain("Payment (JPY)");
    expect(lines[1]).toMatch(/^1,2026-04-15,\d+,\d+,\d+,1000,\d+$/);
  });

  it("removes the schedule and the download while input is invalid and brings them back", () => {
    render();
    type("Loan amount", "0");
    settle();
    expect(target.querySelector(".schedule")).toBeNull();
    expect(() => button("Download CSV")).toThrow();
    type("Loan amount", "20000");
    settle();
    expect(tableRows()).toHaveLength(12);
  });
});

describe("LoanCalculator accessibility and privacy", () => {
  it("announces the payment only after input is quiet, and never a stale value", () => {
    render();
    type("Loan amount", "10000");
    settle();
    expect(announcer()).toBe("");
    settle(ANNOUNCE_MS);
    expect(announcer()).toBe(`Monthly payment: ${result("payment")}.`);
    type("Loan amount", "0");
    settle();
    expect(announcer()).toBe("");
  });

  it("names the payment after the frequency", () => {
    render();
    choose("Payment frequency", "biweekly");
    settle();
    expect(
      target.querySelector('[data-result="payment"]')?.previousElementSibling?.textContent,
    ).toBe("Payment every two weeks");
  });

  it("gives the table a caption and a keyboard-focusable scroll region", () => {
    render();
    const region = target.querySelector<HTMLElement>(".scroll");
    expect(region?.getAttribute("role")).toBe("region");
    expect(region?.tabIndex).toBe(0);
    expect(region?.getAttribute("aria-labelledby")).toBe(target.querySelector("caption")?.id);
    expect(target.querySelectorAll("thead th[scope='col']")).toHaveLength(7);
  });

  it("makes no request while it is used", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const beacon = vi.fn();
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    const open = vi.spyOn(XMLHttpRequest.prototype, "open");
    render();
    type("Loan amount", "9000");
    choose("Currency", "EUR");
    button("Download CSV").click();
    settle(2000);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
