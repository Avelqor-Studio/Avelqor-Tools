import { describe, expect, it } from "vitest";
import type { ShellDraft, ShellFormats } from "./amounts-tool";
import { breakEvenConfig, codec, DEFAULTS, STATE_KEYS } from "./break-even-tool";
import tool from "./tool";

// The break-even page's mapping from the fields to the model: the result items, the
// no-break-even sentence, the wording of each error and the share link.

const format: ShellFormats = {
  money: (value) => `€${value.toFixed(2)}`,
  percent: (value) => `${Number(value.toFixed(3))}%`,
  number: (value) => value.toLocaleString("en-US"),
};

function run(draft: Partial<ShellDraft>, currency: "EUR" | "JPY" = "EUR") {
  const config = breakEvenConfig();
  const full = { ...config.codec.defaults, ...draft } as ShellDraft;
  return config.evaluate(full, { currency, locale: "en", format });
}

function figures(draft: Partial<ShellDraft>) {
  const outcome = run(draft);
  if (!outcome.ok) throw new Error("expected results");
  return Object.fromEntries(outcome.items.map((item) => [item.key, item.value]));
}

describe("break-even page", () => {
  it("opens on its worked example with the units as the headline", () => {
    const outcome = run({});
    expect(outcome.ok && outcome.items.find((item) => item.primary)).toMatchObject({
      key: "units",
      label: "Units to sell",
      value: "500",
    });
    expect(figures({})).toEqual({
      units: "500",
      sales: "€12500.00",
      contribution: "€10.00",
      ratio: "40%",
    });
    expect(outcome.ok && outcome.message).toBeFalsy();
  });

  it("names the target profit in the labels and treats an empty target as 0", () => {
    const outcome = run({ targetProfit: 2000 });
    expect(outcome.ok && outcome.items.map((item) => item.label).slice(0, 2)).toEqual([
      "Units to sell for the target profit",
      "Sales needed for the target profit",
    ]);
    expect(figures({ targetProfit: 2000 })).toMatchObject({ units: "700", sales: "€17500.00" });
    expect(figures({ targetProfit: null })).toMatchObject({ units: "500" });
    expect(breakEvenConfig().fields.map((spec) => spec.optional)).toEqual([
      undefined,
      undefined,
      undefined,
      true,
    ]);
    // Every hint keeps two lines in every face: aligned rows, no font-swap shift.
    expect(breakEvenConfig().fields.map((spec) => spec.hintLines)).toEqual([2, 2, 2, 2]);
  });

  it("explains a price at or below the variable cost instead of a count", () => {
    const equal = run({ price: 15 });
    expect(equal.ok && equal.message).toBe(
      "The selling price equals the variable cost, so each unit adds nothing toward the fixed costs. There is no break-even point at this price.",
    );
    expect(figures({ price: 15 })).toEqual({ contribution: "€0.00", ratio: "0%" });
    const below = run({ price: 10 });
    expect(below.ok && below.message).toMatch(/^The selling price is below the variable cost/);
    expect(below.ok && below.items.some((item) => item.primary)).toBe(false);
    expect(figures({ price: 0, variableCost: 0 })).toMatchObject({ ratio: "Not defined" });
  });

  it("breaks even at 0 units with nothing to cover", () => {
    const outcome = run({ fixedCosts: 0 });
    expect(outcome.ok && outcome.message).toBe(
      "There are no fixed costs and no target profit to cover, so you break even at 0 units.",
    );
    expect(figures({ fixedCosts: 0 })).toMatchObject({ units: "0", sales: "€0.00" });
  });

  it("words each error on its field", () => {
    const errors = (draft: Partial<ShellDraft>, currency?: "JPY") => {
      const outcome = run(draft, currency);
      return outcome.ok ? new Map() : outcome.errors;
    };
    expect(errors({ fixedCosts: null }).get("fixedCosts")).toBe("Enter a number.");
    expect(errors({ price: -1 }).get("price")).toBe("Enter a number from 0 to 1,000,000,000.");
    expect(errors({ variableCost: 1.555 }).get("variableCost")).toBe(
      "Use at most 2 decimal places.",
    );
    expect(errors({ price: 25.5 }, "JPY").get("price")).toBe(
      "Enter a whole number from 0 to 1,000,000,000.",
    );
    expect(
      errors({
        fixedCosts: 1e9,
        targetProfit: 1e9,
        price: 1e9,
        variableCost: 999_999_999.99,
      }).get("price"),
    ).toBe(
      "The sales needed are too large to show exactly. Use a selling price further above the variable cost.",
    );
  });
});

describe("break-even share link", () => {
  it("keeps the default state an empty fragment", () => {
    expect(codec.encode(codec.defaults)).toBe("");
  });

  it("carries every input once anything differs, the target only when set", () => {
    const changed = { ...codec.defaults, price: 30, currency: "KWD" as const };
    expect(codec.encode(changed)).toBe("v=1&c=KWD&f=5000&p=30&u=15");
    const target = { ...changed, targetProfit: 12.345, fixedCosts: 0 };
    expect(codec.encode(target)).toBe("v=1&c=KWD&f=0&p=30&t=12.345&u=15");
    expect(codec.decode(`#${codec.encode(target)}`)).toEqual({ state: target, issues: [] });
  });

  it("uses the fragment keys the registry knows", () => {
    expect(tool.stateKeys).toBe(STATE_KEYS);
    expect(codec.defaults).toMatchObject(DEFAULTS);
  });
});

describe("break-even worked example", () => {
  it("computes the page's figures from the frontmatter inputs", () => {
    const result = tool.example.compute({
      fixedCosts: 5000,
      price: 25,
      variableCost: 15,
      targetProfit: 0,
      currency: "USD",
      goal: 2000,
      raised: 30,
    });
    expect(result).toMatchObject({
      units: 500,
      sales: 12_500,
      goal: { units: 700, sales: 17_500 },
      raised: { units: 334, contribution: 15 },
    });
    const inputs = { fixedCosts: 5000, price: 10, variableCost: 15, goal: 1, raised: 30 };
    expect(() => tool.example.compute({ ...inputs, currency: "USD" })).toThrow(
      /needs a price above the variable cost/,
    );
    // Any of the calculator's currencies (each locale's page sets its own), not another code.
    expect(() => tool.example.compute({ ...inputs, price: 25, currency: "SAR" })).not.toThrow();
    expect(() => tool.example.compute({ ...inputs, price: 25, currency: "XYZ" })).toThrow(
      /supported ISO 4217 code/,
    );
  });
});
