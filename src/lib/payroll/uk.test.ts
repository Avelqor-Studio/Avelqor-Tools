import { describe, expect, it } from "vitest";
import rulesJson from "../../data/payroll/gb.json";
import type { UkPayrollRules } from "../../data/payroll/schema";
import { calculateUkTakeHome } from "./uk";
import { DEDUCTIONS, PAY_PERIODS, type UkTakeHomeInput, validateUkTakeHome } from "./uk-input";

// Every expected figure below is a test input worked out by hand from the 2026 to 2027 rules as
// the cited GOV.UK and HMRC pages state them, never copied from the model's output:
// - Personal Allowance £12,570, down £1 for every £2 of income above £100,000.
// - England, Northern Ireland and Wales, on taxable income: 20% up to £37,700, 40% up to £125,140,
//   45% above. Scotland: 19% up to £3,967, 20% up to £16,956, 21% up to £31,092, 42% up to
//   £62,430, 45% up to £125,140, 48% above.
// - Class 1 NI (category A): 8% from £12,570 to £50,270, 2% above; nearest penny, a half down.
// - Loans: 9% above £26,900 (Plan 1), £29,385 (Plan 2), £33,795 (Plan 4), £25,000 (Plan 5); 6%
//   above £21,000 (postgraduate); down to whole pounds.
// - Relief at source adds 20% of the contribution.

const rules = rulesJson as UkPayrollRules;

const BASE: UkTakeHomeInput = {
  pay: 40_000,
  per: "year",
  region: "england-ni",
  studentLoan: "none",
  postgraduateLoan: false,
  pensionPercent: 0,
  pensionMethod: "net-pay",
};

const run = (input: Partial<UkTakeHomeInput>) => calculateUkTakeHome(rules, { ...BASE, ...input });
const year = (input: Partial<UkTakeHomeInput>) => run(input).periods.year;
const tax = (input: Partial<UkTakeHomeInput>) => year(input).deductions.incomeTax;
const ni = (input: Partial<UkTakeHomeInput>) => year(input).deductions.nationalInsurance;

describe("UK take-home pay: the worked example", () => {
  it("£40,000 a year in England: tax, NI and take-home pay per year, month and week", () => {
    const result = run({});
    // Taxable 27,430 × 20% = 5,486. NI 27,430 × 8% = 2,194.40. 40,000 − 5,486 − 2,194.40.
    expect(result.personalAllowance).toBe(12_570);
    expect(result.taxableIncome).toBe(27_430);
    expect(result.periods.year).toEqual({
      gross: 40_000,
      deductions: {
        incomeTax: 5_486,
        nationalInsurance: 2_194.4,
        studentLoan: 0,
        postgraduateLoan: 0,
        pension: 0,
      },
      takeHome: 32_319.6,
    });
    expect(result.takeHome).toBe(32_319.6);
    // ÷ 12: 3,333.33; 457.17 (457.1666…); 182.87 (182.8666…); 3,333.33 − 457.17 − 182.87.
    expect(result.periods.month).toEqual({
      gross: 3_333.33,
      deductions: {
        incomeTax: 457.17,
        nationalInsurance: 182.87,
        studentLoan: 0,
        postgraduateLoan: 0,
        pension: 0,
      },
      takeHome: 2_693.29,
    });
    // ÷ 52: 769.23 (769.2307…); 105.50; 42.20; 769.23 − 105.50 − 42.20.
    expect(result.periods.week.gross).toBe(769.23);
    expect(result.periods.week.deductions.incomeTax).toBe(105.5);
    expect(result.periods.week.deductions.nationalInsurance).toBe(42.2);
    expect(result.periods.week.takeHome).toBe(621.53);
  });

  it("reads monthly and weekly pay as twelve months and 52 weeks of the year", () => {
    expect(run({ pay: 3_000, per: "month" }).gross).toBe(36_000);
    expect(run({ pay: 500, per: "week" }).gross).toBe(26_000);
    expect(run({ pay: 3_000, per: "month" }).periods.month.gross).toBe(3_000);
  });
});

describe("UK take-home pay: Personal Allowance and Income Tax, England and Northern Ireland", () => {
  it("pays no tax or NI below and at the Personal Allowance", () => {
    expect(year({ pay: 12_000 })).toMatchObject({ takeHome: 12_000 });
    expect(tax({ pay: 12_000 })).toBe(0);
    expect(tax({ pay: 12_570 })).toBe(0);
    expect(ni({ pay: 12_570 })).toBe(0);
    // £1 over: 20p of tax, 8p of NI.
    expect(tax({ pay: 12_571 })).toBe(0.2);
    expect(ni({ pay: 12_571 })).toBe(0.08);
  });

  it("at the basic and higher rate boundary", () => {
    // 50,270: taxable 37,700 × 20% = 7,540. £1 more is at 40%.
    expect(tax({ pay: 50_270 })).toBe(7_540);
    expect(tax({ pay: 50_271 })).toBe(7_540.4);
  });

  it("tapers the allowance by £1 for every whole £2 above £100,000", () => {
    // 100,000: taxable 87,430: 7,540 + 49,730 × 40% = 27,432.
    expect(run({ pay: 100_000 }).personalAllowance).toBe(12_570);
    expect(tax({ pay: 100_000 })).toBe(27_432);
    // £1 over is not a whole £2: no change to the allowance, 40p more tax.
    expect(run({ pay: 100_001 }).personalAllowance).toBe(12_570);
    expect(tax({ pay: 100_001 })).toBe(27_432.4);
    // £3 over: £1 less allowance. Taxable 87,434: 7,540 + 49,734 × 40% = 27,433.60.
    expect(run({ pay: 100_003 }).personalAllowance).toBe(12_569);
    expect(tax({ pay: 100_003 })).toBe(27_433.6);
    // 110,000: allowance 12,570 − 5,000 = 7,570. Taxable 102,430: 7,540 + 64,730 × 40% = 33,432.
    expect(run({ pay: 110_000 }).personalAllowance).toBe(7_570);
    expect(tax({ pay: 110_000 })).toBe(33_432);
  });

  it("has no allowance from £125,140, and the additional rate above it", () => {
    // 125,140: taxable 125,140: 7,540 + 87,440 × 40% = 42,516.
    expect(run({ pay: 125_139 }).personalAllowance).toBe(1);
    expect(run({ pay: 125_140 }).personalAllowance).toBe(0);
    expect(tax({ pay: 125_140 })).toBe(42_516);
    // 150,000: 42,516 + 24,860 × 45% = 53,703.
    expect(tax({ pay: 150_000 })).toBe(53_703);
    expect(run({ pay: 150_000 }).bands).toEqual([
      { id: "basic", rate: "20", amount: 37_700 },
      { id: "higher", rate: "40", amount: 87_440 },
      { id: "additional", rate: "45", amount: 24_860 },
    ]);
  });

  it("Wales has the same bands as England and Northern Ireland this year", () => {
    for (const pay of [40_000, 50_271, 110_000, 150_000])
      expect(tax({ pay, region: "wales" })).toBe(tax({ pay }));
  });
});

describe("UK take-home pay: Scotland's bands", () => {
  it.each([
    // gross pay, tax: taxable = gross − 12,570, then each band in turn.
    [16_537, 753.73], // 3,967 × 19%
    [16_538, 753.93], // + £1 at 20%
    [29_526, 3_351.53], // + 12,989 × 20% = 2,597.80
    [29_527, 3_351.74], // + £1 at 21%
    [40_000, 5_551.07], // 3,351.53 + 10,474 × 21% = 2,199.54
    [43_662, 6_320.09], // 3,351.53 + 14,136 × 21% = 2,968.56
    [43_663, 6_320.51], // + £1 at 42%
    [75_000, 19_482.05], // 6,320.09 + 31,338 × 42% = 13,161.96
    [75_001, 19_482.5], // + £1 at 45%
    [125_140, 47_701.55], // no allowance: 19,482.05 + 62,710 × 45% = 28,219.50
    [150_000, 59_634.35], // + 24,860 × 48% = 11,932.80
  ])("£%d a year: £%d of Income Tax", (pay, expected) => {
    expect(tax({ pay, region: "scotland" })).toBe(expected);
  });

  it("charges the same National Insurance as the rest of the UK", () => {
    expect(ni({ pay: 40_000, region: "scotland" })).toBe(2_194.4);
  });
});

describe("UK take-home pay: National Insurance", () => {
  it("at the primary threshold and the upper earnings limit", () => {
    expect(ni({ pay: 12_570 })).toBe(0);
    // 50,270: 37,700 × 8% = 3,016. £1 more at 2%.
    expect(ni({ pay: 50_270 })).toBe(3_016);
    expect(ni({ pay: 50_271 })).toBe(3_016.02);
    // 150,000: 3,016 + 99,730 × 2% = 1,994.60.
    expect(ni({ pay: 150_000 })).toBe(5_010.6);
  });

  it("rounds to the nearest penny, an exact half penny down", () => {
    // 6p over the threshold: 0.48p, 0p. 7p over: 0.56p, 1p.
    expect(ni({ pay: 12_570.06 })).toBe(0);
    expect(ni({ pay: 12_570.07 })).toBe(0.01);
    // 25p over the upper earnings limit: 3,016 + 0.5p exactly, down to 3,016.
    expect(ni({ pay: 50_270.25 })).toBe(3_016);
    // 75p over: 1.5p, down to 1p.
    expect(ni({ pay: 50_270.75 })).toBe(3_016.01);
  });

  it("is not reduced by a net pay pension contribution", () => {
    expect(ni({ pensionPercent: 10, pensionMethod: "net-pay" })).toBe(2_194.4);
  });
});

describe("UK take-home pay: student and postgraduate loans", () => {
  const loan = (input: Partial<UkTakeHomeInput>) => year(input).deductions.studentLoan;
  const pgl = (pay: number) => year({ pay, postgraduateLoan: true }).deductions.postgraduateLoan;

  it.each([
    // plan, threshold, pay well above it, expected: 9% of the excess, down to whole pounds
    ["plan-1", 26_900, 30_000, 279], // 3,100 × 9% = 279
    ["plan-2", 29_385, 30_000, 55], // 615 × 9% = 55.35
    ["plan-4", 33_795, 40_000, 558], // 6,205 × 9% = 558.45
    ["plan-5", 25_000, 30_000, 450], // 5,000 × 9% = 450
  ] as const)("%s: nothing at or below £%d, then 9% above it", (plan, threshold, pay, expected) => {
    expect(loan({ studentLoan: plan, pay: threshold - 1 })).toBe(0);
    expect(loan({ studentLoan: plan, pay: threshold })).toBe(0);
    // £1 over: 9p, down to £0. £12 over: £1.08, down to £1.
    expect(loan({ studentLoan: plan, pay: threshold + 1 })).toBe(0);
    expect(loan({ studentLoan: plan, pay: threshold + 12 })).toBe(1);
    expect(loan({ studentLoan: plan, pay })).toBe(expected);
  });

  it("postgraduate loan: 6% above £21,000, down to whole pounds, alongside a plan", () => {
    expect(pgl(21_000)).toBe(0);
    expect(pgl(21_020)).toBe(1); // 20 × 6% = 1.20
    expect(pgl(30_000)).toBe(540); // 9,000 × 6%
    const both = year({ pay: 30_000, studentLoan: "plan-2", postgraduateLoan: true });
    expect(both.deductions).toMatchObject({ studentLoan: 55, postgraduateLoan: 540 });
  });

  it("is worked out on gross pay, before a pension contribution", () => {
    // Plan 2 at 40,000: 10,615 × 9% = 955.35, £955, with or without a 5% pension.
    expect(loan({ studentLoan: "plan-2" })).toBe(955);
    expect(loan({ studentLoan: "plan-2", pensionPercent: 5, pensionMethod: "net-pay" })).toBe(955);
  });
});

describe("UK take-home pay: pension contributions", () => {
  it("net pay: the contribution comes off pay before Income Tax", () => {
    // 5% of 40,000 = 2,000. Taxable 38,000 − 12,570 = 25,430 × 20% = 5,086.
    const result = run({ pensionPercent: 5, pensionMethod: "net-pay" });
    expect(result.pensionContribution).toBe(2_000);
    expect(result.pensionRelief).toBe(0);
    expect(result.taxedPay).toBe(38_000);
    expect(result.periods.year.deductions).toMatchObject({ incomeTax: 5_086, pension: 2_000 });
    // 40,000 − 5,086 − 2,194.40 − 2,000.
    expect(result.takeHome).toBe(30_719.6);
  });

  it("relief at source: the contribution comes out after tax, less the 20% the scheme adds", () => {
    // 2,000 into the pension: 400 of relief, 1,600 from pay. Tax as with no pension: 5,486.
    const result = run({ pensionPercent: 5, pensionMethod: "relief-at-source" });
    expect(result.pensionContribution).toBe(2_000);
    expect(result.pensionRelief).toBe(400);
    expect(result.periods.year.deductions).toMatchObject({ incomeTax: 5_486, pension: 1_600 });
    expect(result.takeHome).toBe(30_719.6);
  });

  it("net pay below £100,000 keeps the whole allowance", () => {
    // 110,000 with 10%: 11,000 into the pension, 99,000 taxed: full allowance, taxable 86,430:
    // 7,540 + 48,730 × 40% = 27,032. NI on 110,000: 3,016 + 59,730 × 2% = 4,210.60.
    const result = run({ pay: 110_000, pensionPercent: 10, pensionMethod: "net-pay" });
    expect(result.personalAllowance).toBe(12_570);
    expect(result.periods.year.deductions).toMatchObject({
      incomeTax: 27_032,
      nationalInsurance: 4_210.6,
      pension: 11_000,
    });
    expect(result.takeHome).toBe(67_757.4);
  });

  it("can take more than the pay: the take-home pay is then negative", () => {
    // All of 40,000 into a net pay pension: no tax, NI 2,194.40 still due.
    expect(run({ pensionPercent: 100 }).takeHome).toBe(-2_194.4);
  });
});

describe("UK take-home pay: zero, the maximum and exact lines", () => {
  it("pays nothing on nothing", () => {
    const result = run({
      pay: 0,
      studentLoan: "plan-5",
      postgraduateLoan: true,
      pensionPercent: 8,
    });
    for (const period of PAY_PERIODS) {
      expect(result.periods[period].takeHome).toBe(0);
      for (const id of DEDUCTIONS) expect(result.periods[period].deductions[id]).toBe(0);
    }
  });

  it("works exactly at the largest pay, a billion pounds a week", () => {
    // 52,000,000,000 a year. Tax 42,516 + 51,999,874,860 × 45% = 23,399,986,203.
    // NI 3,016 + 51,999,949,730 × 2% = 1,040,002,010.60.
    const result = year({ pay: 1_000_000_000, per: "week" });
    expect(result.gross).toBe(52_000_000_000);
    expect(result.deductions.incomeTax).toBe(23_399_986_203);
    expect(result.deductions.nationalInsurance).toBe(1_040_002_010.6);
    expect(result.takeHome).toBe(27_560_011_786.4);
  });

  it("every period's gross pay is its deductions plus the take-home pay, to the penny", () => {
    const pence = (value: number) => Math.round(value * 100);
    const regions = ["england-ni", "scotland", "wales"] as const;
    const loans = ["none", "plan-1", "plan-2", "plan-4", "plan-5"] as const;
    for (let i = 0; i < 400; i++) {
      const input: Partial<UkTakeHomeInput> = {
        pay: Math.round(((i * 7919) % 250_000) * 100 + ((i * 37) % 100)) / 100,
        per: PAY_PERIODS[i % 3] ?? "year",
        region: regions[i % 3] ?? "england-ni",
        studentLoan: loans[i % 5] ?? "none",
        postgraduateLoan: i % 2 === 0,
        pensionPercent: (i % 9) * 1.25,
        pensionMethod: i % 4 === 0 ? "relief-at-source" : "net-pay",
      };
      const result = run(input);
      for (const period of PAY_PERIODS) {
        const { gross, deductions, takeHome } = result.periods[period];
        const sum = DEDUCTIONS.reduce((total, id) => total + pence(deductions[id]), 0);
        expect(pence(gross), JSON.stringify(input)).toBe(sum + pence(takeHome));
      }
    }
  });
});

describe("UK take-home pay: input checks", () => {
  it("reports each broken rule and refuses to calculate", () => {
    const bad = {
      ...BASE,
      pay: -1,
      per: "day",
      region: "isle-of-man",
      pensionPercent: 100.5,
    } as unknown as UkTakeHomeInput;
    expect(validateUkTakeHome(bad)).toEqual([
      { key: "pay", code: "range" },
      { key: "per", code: "choice" },
      { key: "region", code: "choice" },
      { key: "pensionPercent", code: "range" },
    ]);
    expect(() => calculateUkTakeHome(rules, bad)).toThrow(RangeError);
    expect(validateUkTakeHome({ ...BASE, pay: 1.005 })).toEqual([{ key: "pay", code: "decimals" }]);
  });

  it("refuses rules that name a method it does not implement", () => {
    const changed = structuredClone(rules) as unknown as {
      studentLoans: { rounding: { rule: string } };
    };
    changed.studentLoans.rounding.rule = "nearest-penny";
    expect(() => calculateUkTakeHome(changed as unknown as UkPayrollRules, BASE)).toThrow(
      'loan rounding is "nearest-penny"',
    );
  });
});
