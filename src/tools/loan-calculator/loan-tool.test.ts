import { describe, expect, it } from "vitest";
import { exampleReader } from "./example-inputs";
import { issueText, localToday, optional, required, shareState, shownCurrency } from "./loan-tool";

const format = (value: number) => new Intl.NumberFormat("en-US").format(value);

describe("loan tool helpers", () => {
  it("reads empty number fields as NaN when required and 0 when optional", () => {
    expect(required(null)).toBeNaN();
    expect(required(12)).toBe(12);
    expect(optional(null)).toBe(0);
    expect(optional(undefined)).toBe(0);
    expect(optional(3.5)).toBe(3.5);
  });

  it("writes today as YYYY-MM-DD in local time", () => {
    expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(localToday(new Date(987, 11, 31))).toBe("0987-12-31");
  });

  it("shows the chosen currency, or the locale's for auto", () => {
    expect(shownCurrency("JPY", "en-US")).toBe("JPY");
    expect(shownCurrency("auto", "de-DE")).toBe("EUR");
    expect(shownCurrency("auto", "en-IN")).toBe("INR");
  });

  it("shares auto and defaults as an empty state, and the shown currency once anything changes", () => {
    const defaults = { amount: 10, fee: 0, currency: "auto" };
    expect(shareState({ amount: 10, fee: null, currency: "auto" }, defaults, "de-DE")).toEqual({
      amount: 10,
      fee: 0,
      currency: "auto",
    });
    expect(shareState({ amount: 20, fee: null, currency: "auto" }, defaults, "de-DE")).toEqual({
      amount: 20,
      fee: 0,
      currency: "EUR",
    });
    expect(shareState({ amount: 10, fee: 0, currency: "GBP" }, defaults, "de-DE")).toMatchObject({
      currency: "GBP",
    });
  });

  it("words each issue, with a field's own wording first", () => {
    const rule = { min: 1, max: 40, decimals: 0 };
    expect(issueText({ key: "a", code: "number" }, rule, "en", format)).toBe("Enter a number.");
    expect(issueText({ key: "a", code: "range" }, rule, "en", format)).toBe(
      "Enter a number from 1 to 40.",
    );
    expect(issueText({ key: "a", code: "date" }, undefined, "en", format)).toBe(
      "Enter a real date, or leave it empty.",
    );
    expect(
      issueText({ key: "a", code: "range" }, rule, "en", format, { range: "mg.error.term" }),
    ).toBe("Enter a whole number of years from 1 to 40.");
    expect(
      issueText({ key: "a", code: "total" }, { min: 0.01, max: 1e10 }, "en", format, {
        total: "cl.error.total",
      }),
    ).toBe("The amount financed would be over 10,000,000,000.");
  });
});

describe("exampleReader", () => {
  const read = exampleReader(
    { a: 1, b: "x", currency: "EUR" },
    ["a", "b", "c", "currency"],
    "test",
    "EUR",
  );

  it("reads numbers, text, choices and the currency", () => {
    expect(read.number("a")).toBe(1);
    expect(read.number("c", 0)).toBe(0);
    expect(read.text("b")).toBe("x");
    expect(read.choice("b", ["x", "y"])).toBe("x");
    expect(read.currency()).toBe("EUR");
  });

  it("names the key that is unknown, missing, mistyped or not allowed", () => {
    expect(() => exampleReader({ z: 1 }, ["a"], "test", "EUR")).toThrow('"z" is not a test input');
    expect(() => read.number("c")).toThrow('"c" must be a number');
    expect(() => read.text("a")).toThrow('"a" must be text');
    expect(() => read.choice("b", ["y"])).toThrow('"b" must be one of y');
    expect(() =>
      exampleReader({ currency: "USD" }, ["currency"], "test", "EUR").currency(),
    ).toThrow('"currency" must be EUR');
  });
});
