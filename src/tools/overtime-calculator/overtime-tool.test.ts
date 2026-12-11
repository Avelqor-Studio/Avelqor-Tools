import { describe, expect, it } from "vitest";
import type { ShellDraft, ShellFormats } from "../break-even-calculator/amounts-tool";
import { codec, overtimeConfig, toInput } from "./overtime-tool";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const format: ShellFormats = {
  money: usd.format,
  percent: (value) => `${value}%`,
  number: new Intl.NumberFormat("en-US").format,
};
const context = { currency: "USD", locale: "en", format } as const;
const defaults = (): ShellDraft => ({ ...codec.defaults }) as ShellDraft;
const evaluate = (draft: ShellDraft) => overtimeConfig().evaluate(draft, context);

describe("overtime page state", () => {
  it("defaults to the worked example: $20.00 an hour for 45 hours, overtime after 40 at 1.5", () => {
    expect(toInput(defaults(), "USD")).toEqual({
      rate: 20,
      salary: 0,
      otherPay: 0,
      hours: 45,
      threshold: 40,
      multiplier: 1.5,
      currency: "USD",
    });
  });

  it("shows the default week's pay and the same total as two simple products", () => {
    const outcome = evaluate(defaults());
    if (!outcome.ok) throw new Error("expected results");
    expect(Object.fromEntries(outcome.items.map((item) => [item.key, item.value]))).toEqual({
      total: "$950.00",
      straightTime: "$900.00",
      premium: "$50.00",
      regularRate: "$20.00",
      overtimeRate: "$30.00",
      overtimeHours: "5",
    });
    expect(outcome.items[0]?.primary).toBe(true);
    expect(outcome.message).toBe("Same as 40 hours at $20.00 plus 5 hours at $30.00.");
  });

  it("leaves out the two-product line when it would be a cent off, or with other pay", () => {
    // 1.5 × 15.55 = 23.325 → 23.33; 40 × 15.55 + 3 × 23.33 = 691.99, the total is 691.98.
    const rounded = evaluate({ ...defaults(), rate: 15.55, hours: 43 });
    if (!rounded.ok) throw new Error("expected results");
    expect(rounded.message).toBeUndefined();
    const bonus = evaluate({ ...defaults(), otherPay: 100 });
    if (!bonus.ok) throw new Error("expected results");
    expect(bonus.message).toBeUndefined();
  });

  it("works out a salary alone", () => {
    const outcome = evaluate({ ...defaults(), rate: null, salary: 405 });
    if (!outcome.ok) throw new Error("expected results");
    const values = Object.fromEntries(outcome.items.map((item) => [item.key, item.value]));
    expect(values).toMatchObject({ regularRate: "$9.00", premium: "$22.50", total: "$427.50" });
    expect(outcome.message).toBeUndefined();
  });

  it("gives a total of 0, not an error, when every pay field is empty", () => {
    const outcome = evaluate({ ...defaults(), rate: null, salary: null, otherPay: null });
    if (!outcome.ok) throw new Error("expected results");
    const values = Object.fromEntries(outcome.items.map((item) => [item.key, item.value]));
    expect(values).toMatchObject({ total: "$0.00", premium: "$0.00", regularRate: "$0.00" });
    expect(outcome.message).toBeUndefined();
  });

  it("leaves out the two-product line without overtime hours", () => {
    const outcome = evaluate({ ...defaults(), hours: 38 });
    if (!outcome.ok) throw new Error("expected results");
    expect(outcome.items.find((item) => item.key === "premium")?.value).toBe("$0.00");
    expect(outcome.message).toBeUndefined();
  });

  it("reports each invalid field with its rule's wording, and no results", () => {
    const outcome = evaluate({ ...defaults(), hours: 0, multiplier: 4, otherPay: 1.555 });
    if (outcome.ok) throw new Error("expected errors");
    expect(Object.fromEntries(outcome.errors)).toEqual({
      otherPay: "Use at most 2 decimal places.",
      hours: "Enter a number from 0.01 to 168.",
      multiplier: "Enter a number from 1 to 3.",
    });
    const yen = overtimeConfig().evaluate(
      { ...defaults(), rate: 1200.5 },
      { ...context, currency: "JPY" },
    );
    if (yen.ok) throw new Error("expected errors");
    expect(yen.errors.get("rate")).toBe("Enter a whole number from 0 to 1,000,000.");
  });

  it("writes every input into a link once anything changed, the salary and other pay when set", () => {
    expect(codec.encode(codec.defaults)).toBe("");
    const hash = codec.encode({ ...codec.defaults, hours: 50 });
    const params = Object.fromEntries(new URLSearchParams(hash.replace(/^#/, "")));
    expect(params).toMatchObject({ r: "20", w: "50", h: "40", x: "1.5" });
    expect(params).not.toHaveProperty("s");
    expect(params).not.toHaveProperty("o");
    const salaried = codec.encode({ ...codec.defaults, salary: 405, rate: 0 });
    expect(new URLSearchParams(salaried.replace(/^#/, "")).get("s")).toBe("405");
  });
});
