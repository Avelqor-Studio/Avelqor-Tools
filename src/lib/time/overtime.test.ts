import { describe, expect, it } from "vitest";
import { calculateOvertime, type OvertimeInput, validateOvertime } from "./overtime";

// Expected values are worked out by hand below each case, from the definitions: straight-time pay
// P = rate × hours (or the salary) + other pay; regular rate = P ÷ hours; premium = (multiplier −
// 1) × regular rate × overtime hours, rounded half up to the minor unit once; total = P + premium.

const input = (over: Partial<OvertimeInput> = {}): OvertimeInput => ({
  rate: 20,
  salary: 0,
  otherPay: 0,
  hours: 45,
  threshold: 40,
  multiplier: 1.5,
  currency: "USD",
  ...over,
});

describe("calculateOvertime", () => {
  it("pays time and a half on the hours over 40 (the worked example)", () => {
    // P = 20 × 45 = 900; regular rate 20; premium 0.5 × 20 × 5 = 50; total 950 = 40 × 20 + 5 × 30.
    expect(calculateOvertime(input())).toEqual({
      regularHours: 40,
      overtimeHours: 5,
      straightTime: 900,
      premium: 50,
      total: 950,
      regularRate: 20,
      overtimeRate: 30,
    });
  });

  it("works out a salary for a longer week as the Department of Labor's example does", () => {
    // $405 for 45 hours: regular rate 405 / 45 = 9.00; premium 4.50 × 5 = 22.50.
    expect(calculateOvertime(input({ salary: 405, rate: 0 }))).toMatchObject({
      straightTime: 405,
      regularRate: 9,
      overtimeRate: 13.5,
      premium: 22.5,
      total: 427.5,
    });
  });

  it("counts other pay toward the regular rate", () => {
    // P = 15 × 50 + 100 = 850; regular rate 17; premium 0.5 × 17 × 10 = 85; total 935.
    expect(calculateOvertime(input({ rate: 15, hours: 50, otherPay: 100 }))).toMatchObject({
      straightTime: 850,
      regularRate: 17,
      overtimeRate: 25.5,
      premium: 85,
      total: 935,
    });
  });

  it("adds no premium at or under the threshold", () => {
    // 38 h × 20 = 760.
    expect(calculateOvertime(input({ hours: 38 }))).toMatchObject({
      regularHours: 38,
      overtimeHours: 0,
      premium: 0,
      total: 760,
    });
    expect(calculateOvertime(input({ hours: 40 })).premium).toBe(0);
  });

  it("handles fractional hours and thresholds", () => {
    // 41.5 h at 12.34 = 512.11; overtime 41.5 − 37.5 = 4; premium 0.5 × 12.34 × 4 = 24.68.
    expect(calculateOvertime(input({ rate: 12.34, hours: 41.5, threshold: 37.5 }))).toMatchObject({
      regularHours: 37.5,
      overtimeHours: 4,
      straightTime: 512.11,
      premium: 24.68,
      total: 536.79,
    });
  });

  it("rounds an exact half cent up, once", () => {
    // 43 h at 15.55 = 668.65; premium 0.5 × 15.55 × 3 = 23.325 → 23.33; total 691.98. The
    // overtime rate 1.5 × 15.55 = 23.325 → 23.33.
    expect(calculateOvertime(input({ rate: 15.55, hours: 43 }))).toMatchObject({
      straightTime: 668.65,
      premium: 23.33,
      total: 691.98,
      regularRate: 15.55,
      overtimeRate: 23.33,
    });
  });

  it("pays in currencies without a minor unit and with three decimals", () => {
    // JPY 1,200 × 42 = 50,400; premium 0.5 × 1,200 × 2 = 1,200.
    expect(calculateOvertime(input({ rate: 1200, hours: 42, currency: "JPY" }))).toMatchObject({
      straightTime: 50400,
      premium: 1200,
      total: 51600,
    });
    // BHD 500.125 salary (no hourly rate) for 44 h: P = 500,125 fils; premium = 0.5 × 500,125 × 4 / 44
    // = 22,732.95… → 22,733 fils; regular rate 500,125 / 44 = 11,366.47… → 11,366; overtime rate
    // 1.5 × 500,125 / 44 = 17,049.71… → 17,050.
    expect(
      calculateOvertime(input({ rate: 0, salary: 500.125, hours: 44, currency: "BHD" })),
    ).toMatchObject({
      straightTime: 500.125,
      premium: 22.733,
      total: 522.858,
      regularRate: 11.366,
      overtimeRate: 17.05,
    });
  });

  it("stays exact at the largest inputs", () => {
    // P = 1,000,000 × 168 + 100,000,000 = 268,000,000; threshold 0, multiplier 3: premium 2 × P.
    expect(
      calculateOvertime(
        input({ rate: 1_000_000, hours: 168, threshold: 0, multiplier: 3, otherPay: 100_000_000 }),
      ),
    ).toMatchObject({ straightTime: 268_000_000, premium: 536_000_000, total: 804_000_000 });
  });
  it("adds an hourly rate, a salary and other pay together", () => {
    // 10 × 45 + 300 + 50 = 800; regular rate 800 / 45 = 17.777…; premium 0.5 × 800 × 5 / 45
    // = 44.444… → 44.44.
    expect(calculateOvertime(input({ rate: 10, salary: 300, otherPay: 50 }))).toMatchObject({
      straightTime: 800,
      regularRate: 17.78,
      premium: 44.44,
      total: 844.44,
    });
  });

  it("stays exact at the largest inputs in a three-decimal currency", () => {
    // In fils: P = 1,000,000,000 × 168 + 100,000,000,000 × 2 = 368,000,000,000; threshold 0,
    // multiplier 3: premium 2 × P; regular rate P ÷ 168 = 2,190,476.190476… → 2,190,476.190;
    // overtime rate 3 × P ÷ 168 = 6,571,428.571428… → 6,571,428.571.
    expect(
      calculateOvertime(
        input({
          rate: 1_000_000,
          salary: 100_000_000,
          otherPay: 100_000_000,
          hours: 168,
          threshold: 0,
          multiplier: 3,
          currency: "BHD",
        }),
      ),
    ).toMatchObject({
      straightTime: 368_000_000,
      premium: 736_000_000,
      total: 1_104_000_000,
      regularRate: 2_190_476.19,
      overtimeRate: 6_571_428.571,
    });
  });
});

describe("validateOvertime", () => {
  it("accepts the worked example and rejects a negative salary", () => {
    expect(validateOvertime(input())).toEqual([]);
    expect(validateOvertime(input({ salary: -1 }))).toEqual([{ key: "salary", code: "range" }]);
  });

  it("reports out-of-range, fractional and missing numbers and unknown choices", () => {
    expect(
      validateOvertime(
        input({
          otherPay: 1.5,
          hours: 0,
          threshold: Number.NaN,
          multiplier: 0.5,
          currency: "JPY",
        }),
      ),
    ).toEqual([
      { key: "otherPay", code: "decimals" },
      { key: "hours", code: "range" },
      { key: "threshold", code: "number" },
      { key: "multiplier", code: "range" },
    ]);
    expect(validateOvertime(input({ hours: 40.125, rate: 20.005 }))).toEqual([
      { key: "rate", code: "decimals" },
      { key: "hours", code: "decimals" },
    ]);
    expect(validateOvertime(input({ currency: "XXX" }))).toEqual([
      { key: "currency", code: "choice" },
    ]);
  });

  it("throws on invalid input", () => {
    expect(() => calculateOvertime(input({ hours: 0 }))).toThrow();
  });
});
