import { describe, expect, it } from "vitest";
import { simulate } from "./compound";
import { toFixedMinor } from "./currency";
import {
  drawdownMonths,
  futureValue,
  inflationFactor,
  monthsToTarget,
  netMonthlyRate,
  presentValue,
  realMonthlyRate,
  requiredContribution,
  todaysMoney,
} from "./solve";

// Expected values: Microsoft Support's published examples for FV, PMT, NPER and PV (pages read
// 2026-11-14, no date on them), quoted with their formula, and the compound engine's forward
// simulation for everything else. Signs: the spreadsheet's money paid out is negative; here every
// amount is positive and `initial` is what is saved already.

const cents = (value: number) => toFixedMinor(value, 2);

describe("futureValue (spreadsheet FV)", () => {
  it("matches Microsoft's FV examples", () => {
    // =FV(0.06/12, 10, -200, -500, 1) → $2,581.40
    expect(cents(futureValue({ initial: 500, monthlyRate: 0.005, timing: "start" }, 200, 10))).toBe(
      "2581.40",
    );
    // =FV(0.12/12, 12, -1000) → $12,682.50
    expect(cents(futureValue({ initial: 0, monthlyRate: 0.01, timing: "end" }, 1000, 12))).toBe(
      "12682.50",
    );
    // =FV(0.11/12, 35, -2000, , 1) → $82,846.25
    expect(
      cents(futureValue({ initial: 0, monthlyRate: 0.11 / 12, timing: "start" }, 2000, 35)),
    ).toBe("82846.25");
  });

  it("equals the month-by-month simulation, at 0 % too", () => {
    for (const timing of ["end", "start"] as const) {
      for (const monthlyRate of [0, 0.004, -0.002]) {
        const run = simulate({
          initialDeposit: 1234.5,
          monthlyContribution: 321,
          monthlyRate,
          months: 157,
          timing,
          contributionIncrease: 0,
        });
        const closed = futureValue({ initial: 1234.5, monthlyRate, timing }, 321, 157);
        expect(closed).toBeCloseTo(run.finalBalance, 6);
      }
    }
  });
});

describe("requiredContribution (spreadsheet PMT with a future value)", () => {
  it("matches Microsoft's savings example: 50,000 in 18 years at 6 %", () => {
    // =PMT(6%/12, 18*12, 0, 50000) → ($129.08)
    const saving = { initial: 0, monthlyRate: 0.005, timing: "end" } as const;
    expect(cents(requiredContribution(saving, 50_000, 216))).toBe("129.08");
  });

  it("matches Microsoft's loan examples, a debt being a negative amount saved", () => {
    // =PMT(8%/12, 10, 10000) → ($1,037.03); with payments at the start → ($1,030.16)
    const debt = { initial: -10_000, monthlyRate: 0.08 / 12 } as const;
    expect(cents(requiredContribution({ ...debt, timing: "end" }, 0, 10))).toBe("1037.03");
    expect(cents(requiredContribution({ ...debt, timing: "start" }, 0, 10))).toBe("1030.16");
  });

  it("is the amount the forward run needs to land on the target", () => {
    for (const timing of ["end", "start"] as const) {
      for (const monthlyRate of [0, 0.003]) {
        const saving = { initial: 2_500, monthlyRate, timing };
        const amount = requiredContribution(saving, 40_000, 84);
        const run = simulate({
          initialDeposit: 2_500,
          monthlyContribution: amount,
          monthlyRate,
          months: 84,
          timing,
          contributionIncrease: 0,
        });
        expect(run.finalBalance).toBeCloseTo(40_000, 6);
      }
    }
  });

  it("is 0 when what is saved already grows to the target, and (target − saved) / months at 0 %", () => {
    const saving = { initial: 9_000, monthlyRate: 0.01, timing: "end" } as const;
    expect(requiredContribution(saving, 10_000, 12)).toBe(0);
    expect(requiredContribution({ ...saving, monthlyRate: 0 }, 10_000, 4)).toBe(250);
    expect(requiredContribution({ ...saving, monthlyRate: 0 }, 8_000, 4)).toBe(0);
  });
});

describe("monthsToTarget (spreadsheet NPER, rounded up)", () => {
  it("matches Microsoft's NPER example rounded up to a whole month", () => {
    // =NPER(12%/12, -100, -1000, 10000, 1) → 59.6738657; without type 1 → 60.0821229
    const saving = { initial: 1_000, monthlyRate: 0.01 } as const;
    expect(monthsToTarget({ ...saving, timing: "start" }, 100, 10_000, 1200)).toBe(60);
    expect(monthsToTarget({ ...saving, timing: "end" }, 100, 10_000, 1200)).toBe(61);
  });

  it("returns the first month whose balance reaches the target", () => {
    for (const timing of ["end", "start"] as const) {
      for (const monthlyRate of [0, 0.0025, 0.01]) {
        const saving = { initial: 750, monthlyRate, timing };
        const months = monthsToTarget(saving, 180, 12_345, 1200);
        expect(months).not.toBeNull();
        const m = months ?? 0;
        expect(futureValue(saving, 180, m)).toBeGreaterThanOrEqual(12_345);
        expect(futureValue(saving, 180, m - 1)).toBeLessThan(12_345);
      }
    }
  });

  it("is exact on whole months at 0 %, 0 when already reached, null when out of reach", () => {
    const flat = { initial: 0, monthlyRate: 0, timing: "end" } as const;
    expect(monthsToTarget(flat, 100, 1_200, 1200)).toBe(12);
    expect(monthsToTarget({ ...flat, initial: 1_200 }, 100, 1_200, 1200)).toBe(0);
    expect(monthsToTarget(flat, 0, 1_200, 1200)).toBeNull();
    expect(monthsToTarget(flat, 1, 1_201, 1200)).toBeNull();
    expect(monthsToTarget({ ...flat, monthlyRate: 0.01 }, 0, 1_200, 1200)).toBeNull();
    // Interest alone: 1,000 at 1 % a month passes 2,000 in month 70 (1.01^70 = 2.007).
    expect(
      monthsToTarget({ initial: 1_000, monthlyRate: 0.01, timing: "end" }, 0, 2_000, 1200),
    ).toBe(70);
  });
});

describe("presentValue (spreadsheet PV)", () => {
  it("matches Microsoft's PV example: 500 a month for 20 years at 8 %", () => {
    // =PV(0.08/12, 12*20, 500, , 0) → ($59,777.15)
    expect(cents(presentValue(500, 0.08 / 12, 240, "end"))).toBe("59777.15");
    // Payments at the start of the month are worth one month's interest more.
    expect(presentValue(500, 0.08 / 12, 240, "start")).toBeCloseTo(
      presentValue(500, 0.08 / 12, 240, "end") * (1 + 0.08 / 12),
      6,
    );
    expect(presentValue(500, 0, 240, "start")).toBe(120_000);
  });
});

describe("drawdownMonths (spreadsheet NPER with a present value)", () => {
  /** Full withdrawals at the start of each month until the balance cannot pay one. */
  function count(balance: number, withdrawal: number, rate: number): number {
    let months = 0;
    let left = balance;
    while (left >= withdrawal - 1e-9 && months < 5000) {
      left = (left - withdrawal) * (1 + rate);
      months++;
    }
    return months;
  }

  it("pays as many full months as the month-by-month run", () => {
    for (const rate of [0.003, -0.002, 0.001]) {
      const exact = drawdownMonths(300_000, 2_000, rate, "start");
      expect(Math.floor(exact + 1e-9)).toBe(count(300_000, 2_000, rate));
    }
  });

  it("inverts present value: the months a balance lasts are worth that balance", () => {
    const months = drawdownMonths(250_000, 1_800, 0.002, "start");
    expect(presentValue(1_800, 0.002, months, "start")).toBeCloseTo(250_000, 4);
  });

  it("is balance ÷ withdrawal at 0 %, Infinity when growth pays for it, 0 when empty", () => {
    expect(drawdownMonths(240_000, 2_000, 0, "start")).toBe(120);
    // 1,000,000 at 0.3 % a month: 2,991 a month at the start of the month is paid by growth.
    expect(drawdownMonths(1_000_000, 2_990, 0.003, "start")).toBe(Number.POSITIVE_INFINITY);
    expect(drawdownMonths(1_000_000, 3_000, 0.003, "end")).toBe(Number.POSITIVE_INFINITY);
    expect(drawdownMonths(1_000_000, 0, 0, "start")).toBe(Number.POSITIVE_INFINITY);
    expect(drawdownMonths(0, 500, 0.003, "start")).toBe(0);
  });
});

describe("rates and today's money", () => {
  it("takes a yearly fee off the growth factor: (1 + r)(1 − f), spread over 12 months", () => {
    expect((1 + netMonthlyRate(6, 1)) ** 12).toBeCloseTo(1.06 * 0.99, 12);
    expect((1 + netMonthlyRate(6, 0)) ** 12).toBeCloseTo(1.06, 12);
    expect(netMonthlyRate(0, 0)).toBe(0);
    expect(netMonthlyRate(0, 1)).toBeLessThan(0);
  });

  it("gives the real rate (1 + r) / (1 + π) − 1, negative when inflation is higher", () => {
    expect((1 + realMonthlyRate(6, 2.5)) ** 12).toBeCloseTo(1.06 / 1.025, 12);
    expect(realMonthlyRate(3, 3)).toBe(0);
    expect(realMonthlyRate(0, 100)).toBeCloseTo(0.5 ** (1 / 12) - 1, 12);
  });

  it("deflates an amount by (1 + π)^(months / 12)", () => {
    expect(inflationFactor(2.5, 120)).toBeCloseTo(1.025 ** 10, 12);
    expect(todaysMoney(10_000, 2.5, 120)).toBeCloseTo(10_000 / 1.025 ** 10, 8);
    expect(todaysMoney(10_000, 0, 120)).toBe(10_000);
    expect(todaysMoney(10_000, 2, 0)).toBe(10_000);
  });
});
