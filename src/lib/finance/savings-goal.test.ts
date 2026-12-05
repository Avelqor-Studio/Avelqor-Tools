import { describe, expect, it } from "vitest";
import { simulate } from "./compound";
import { toFixedMinor } from "./currency";
import {
  calculateSavingsGoal,
  goalRule,
  type SavingsGoalInput,
  validateSavingsGoal,
} from "./savings-goal";

// Expected values: Microsoft's PMT savings example (=PMT(6%/12, 18*12, 0, 50000) → ($129.08),
// support.microsoft.com, read 2026-11-14), plain arithmetic at 0 %, and forward runs of the
// compound engine with the solved amount.

const base: SavingsGoalInput = {
  mode: "monthly",
  goal: 50_000,
  currentSavings: 0,
  annualRate: 6,
  compounding: "monthly",
  years: 18,
  months: 0,
  monthlyAmount: 0,
  timing: "end",
  currency: "USD",
};

const run = (changes: Partial<SavingsGoalInput>) => calculateSavingsGoal({ ...base, ...changes });

/** The balance a monthly amount gives, run forward through the engine. */
function forward(input: SavingsGoalInput, monthly: number, months: number): number {
  const rate = input.compounding === "monthly" ? input.annualRate / 100 / 12 : Number.NaN;
  return simulate({
    initialDeposit: input.currentSavings,
    monthlyContribution: monthly,
    monthlyRate: rate,
    months,
    timing: input.timing,
    contributionIncrease: 0,
  }).finalBalance;
}

describe("how much to save each month", () => {
  it("solves Microsoft's example and rounds up to the cent, so the goal is reached", () => {
    const result = run({});
    // PMT gives 129.0816…: 129.08 falls short, 129.09 reaches 50,000.
    expect(result.status).toBe("saving");
    expect(result.monthlyAmount).toBe(129.09);
    expect(forward(base, 129.08, 216)).toBeLessThan(50_000);
    expect(forward(base, 129.09, 216)).toBeGreaterThanOrEqual(50_000);
    expect(result.finalBalance).toBeCloseTo(forward(base, 129.09, 216), 8);
    expect(result.months).toBe(216);
    expect(result.totalContributions).toBeCloseTo(129.09 * 216, 8);
    expect(result.totalInterest).toBeCloseTo(result.finalBalance - 129.09 * 216, 8);
    expect(result.yearly).toHaveLength(18);
  });

  it("counts what is saved already and pays at the start of the month when chosen", () => {
    const start = run({ currentSavings: 5_000, timing: "start", years: 5, months: 6 });
    expect(
      forward({ ...base, currentSavings: 5_000, timing: "start" }, start.monthlyAmount, 66),
    ).toBeGreaterThanOrEqual(50_000);
    expect(
      forward({ ...base, currentSavings: 5_000, timing: "start" }, start.monthlyAmount - 0.01, 66),
    ).toBeLessThan(50_000);
  });

  it("divides evenly at 0 %, rounding up to the minor unit", () => {
    expect(run({ annualRate: 0, goal: 1_000, years: 0, months: 3 }).monthlyAmount).toBe(333.34);
    expect(run({ annualRate: 0, goal: 1_200, years: 1 }).monthlyAmount).toBe(100);
  });

  it("needs nothing when what is saved reaches the goal, or interest alone gets there", () => {
    const reached = run({ currentSavings: 50_000 });
    expect(reached.status).toBe("reached");
    expect(reached.monthlyAmount).toBe(0);
    expect(reached.yearly).toEqual([]);
    const interest = run({ currentSavings: 20_000, years: 18 });
    // 20,000 × 1.005^216 = 58,735 is above the goal.
    expect(interest.status).toBe("interestOnly");
    expect(interest.monthlyAmount).toBe(0);
    expect(interest.finalBalance).toBeGreaterThanOrEqual(50_000);
  });

  it("rounds to the currency's minor unit: whole yen, three-decimal dinars", () => {
    expect(
      run({ annualRate: 0, goal: 1_000, years: 0, months: 3, currency: "JPY" }).monthlyAmount,
    ).toBe(334);
    expect(
      run({ annualRate: 0, goal: 1, years: 0, months: 3, currency: "KWD" }).monthlyAmount,
    ).toBe(0.334);
    // The smallest goals: one yen over a year is one yen a month, nothing throws.
    expect(run({ annualRate: 0, goal: 1, years: 1, currency: "JPY" }).monthlyAmount).toBe(1);
    expect(run({ goal: 0.001, years: 0, months: 1, currency: "KWD" }).monthlyAmount).toBe(0.001);
  });

  it("rounds goals near the 1,000,000,000 limit up, never down (KWD)", () => {
    const flat = { annualRate: 0, years: 0, months: 1, currency: "KWD" } as const;
    expect(run({ ...flat, goal: 999_999_999.999 }).monthlyAmount).toBe(999_999_999.999);
    const half = run({ ...flat, goal: 999_999_999.9995 });
    expect(half.monthlyAmount).toBe(1_000_000_000);
    expect(half.finalBalance).toBeGreaterThanOrEqual(999_999_999.9995);
  });
});

describe("how long to reach the goal", () => {
  const time = { ...base, mode: "time" as const, monthlyAmount: 500, goal: 12_000 };

  it("finds the first month the balance reaches the goal", () => {
    const result = run(time);
    const months = result.months ?? 0;
    expect(result.status).toBe("saving");
    expect(forward(time, 500, months)).toBeGreaterThanOrEqual(12_000);
    expect(forward(time, 500, months - 1)).toBeLessThan(12_000);
    expect(result.finalBalance).toBeCloseTo(forward(time, 500, months), 8);
    expect(run({ ...time, annualRate: 0 }).months).toBe(24);
  });

  it("is 0 months when already reached, and never within 100 years when out of reach", () => {
    expect(run({ ...time, currentSavings: 12_000 })).toMatchObject({
      status: "reached",
      months: 0,
    });
    const never = run({ ...time, annualRate: 0, monthlyAmount: 0 });
    expect(never).toMatchObject({ status: "never", months: null, yearly: [] });
    expect(run({ ...time, annualRate: 0, monthlyAmount: 9.99 }).status).toBe("never");
    expect(run({ ...time, annualRate: 0, monthlyAmount: 10 }).months).toBe(1200);
  });
});

describe("validateSavingsGoal", () => {
  it("checks only the fields the mode uses", () => {
    expect(validateSavingsGoal(base)).toEqual([]);
    expect(validateSavingsGoal({ ...base, monthlyAmount: -1 })).toEqual([]);
    expect(validateSavingsGoal({ ...base, mode: "time", years: -1 })).toEqual([]);
    expect(validateSavingsGoal({ ...base, mode: "time", monthlyAmount: -1 })).toEqual([
      { key: "monthlyAmount", code: "range" },
    ]);
  });

  it("needs at least one month and a goal of at least one minor unit", () => {
    expect(validateSavingsGoal({ ...base, years: 0, months: 0 })).toEqual([
      { key: "years", code: "total" },
    ]);
    expect(goalRule("JPY").min).toBe(1);
    expect(goalRule("KWD").min).toBe(0.001);
    expect(validateSavingsGoal({ ...base, goal: 0.4, currency: "JPY" })).toEqual([
      { key: "goal", code: "range" },
    ]);
    expect(validateSavingsGoal({ ...base, goal: 0.001, currency: "KWD" })).toEqual([]);
    expect(validateSavingsGoal({ ...base, goal: 0.001, currency: "USD" })).toEqual([
      { key: "goal", code: "range" },
    ]);
  });

  it("reports unknown choices and refuses to calculate invalid input", () => {
    expect(
      validateSavingsGoal({
        ...base,
        mode: "weekly" as SavingsGoalInput["mode"],
        compounding: "hourly" as SavingsGoalInput["compounding"],
        timing: "noon" as SavingsGoalInput["timing"],
        currency: "XXX",
      }).map(({ key }) => key),
    ).toEqual(["mode", "compounding", "timing", "currency"]);
    expect(() => run({ goal: Number.NaN })).toThrow(RangeError);
    expect(toFixedMinor(run({}).monthlyAmount, 2)).toBe("129.09");
  });
});
