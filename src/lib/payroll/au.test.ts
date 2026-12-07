import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import rulesJson from "../../data/payroll/au.json";
import type { AuPayrollRules } from "../../data/payroll/au-schema";
import { evidenceText, parseEvidence } from "../../data/tax-rates/evidence";
import { calculateAuTakeHome, lowIncomeTaxOffset, residentTax, studyLoanRepayment } from "./au";
import {
  AU_DEDUCTIONS,
  AU_PAY_PERIODS,
  AU_PERIODS_PER_YEAR,
  type AuTakeHomeInput,
  validateAuTakeHome,
} from "./au-input";
import type { Fraction } from "./core";

// Every expected figure below is a test input worked out by hand from the 2026–27 rules as the
// cited ATO pages state them, never copied from the model's output:
// - Resident rates on taxable income: nil to $18,200; 15c for each $1 over $18,200; $4,020 plus
//   30c over $45,000; $31,020 plus 37c over $135,000; $51,370 plus 45c over $190,000.
// - Low income tax offset: $700 up to $37,500; $700 minus 5c for every $1 above $37,500; $325
//   minus 1.5c for every $1 above $45,000; it reduces tax payable to $0 at most.
// - Medicare levy: 2% of taxable income (the low-income reduction is not applied, see the rules).
// - Study loans, on repayment income: nil to $69,528; 15c for each $1 over $69,528; $9,028 plus
//   17c over $129,717; 10% of the whole repayment income from $186,051.
// - Super guarantee: 12% of qualifying earnings up to $270,830 a year.
// - Each line is rounded once to the nearest cent, an exact half cent down.

const rules = rulesJson as AuPayrollRules;

const BASE: AuTakeHomeInput = { pay: 80_000, per: "year", studyLoan: false, salarySacrifice: 0 };

const run = (input: Partial<AuTakeHomeInput>) => calculateAuTakeHome(rules, { ...BASE, ...input });
const year = (input: Partial<AuTakeHomeInput>) => run(input).periods.year;
const tax = (pay: number) => year({ pay }).deductions.incomeTax;
const dollars = (value: Fraction) => Number(value.n) / Number(value.d) / 100;

describe("Australian take-home pay: the worked example", () => {
  it("$80,000 a year: tax, Medicare levy and take-home pay per year, month, fortnight, week", () => {
    const result = run({});
    // Tax 4,020 + 30% × 35,000 = 14,520; no offset above $66,667. Levy 2% × 80,000 = 1,600.
    expect(result.taxableIncome).toBe(80_000);
    expect(result.taxBeforeOffset).toBe(14_520);
    expect(result.lowIncomeTaxOffset).toBe(0);
    expect(result.periods.year).toEqual({
      gross: 80_000,
      deductions: { incomeTax: 14_520, medicareLevy: 1_600, studyLoan: 0, salarySacrifice: 0 },
      takeHome: 63_880,
    });
    // ÷ 12: 6,666.67, 1,210.00, 133.33; take-home 6,666.67 − 1,210 − 133.33.
    expect(result.periods.month.gross).toBe(6_666.67);
    expect(result.periods.month.deductions.incomeTax).toBe(1_210);
    expect(result.periods.month.deductions.medicareLevy).toBe(133.33);
    expect(result.periods.month.takeHome).toBe(5_323.34);
    // ÷ 26: 3,076.92, 558.46, 61.54; take-home 2,456.92.
    expect(result.periods.fortnight).toEqual({
      gross: 3_076.92,
      deductions: { incomeTax: 558.46, medicareLevy: 61.54, studyLoan: 0, salarySacrifice: 0 },
      takeHome: 2_456.92,
    });
    // ÷ 52: 1,538.46, 279.23, 30.77; take-home 1,228.46.
    expect(result.periods.week.takeHome).toBe(1_228.46);
    // 12% of 80,000, on top of pay.
    expect(result.superGuarantee).toBe(9_600);
    expect(result.concessionalContributions).toBe(9_600);
  });
});

describe("Australian take-home pay: resident income tax", () => {
  it.each([
    // [taxable income, tax before the offset]
    [0, 0],
    [18_000, 0],
    [18_200, 0],
    [18_201, 0.15],
    [45_000, 4_020],
    [45_001, 4_020.3],
    [135_000, 31_020],
    [135_001, 31_020.37],
    [190_000, 51_370],
    [190_001, 51_370.45],
  ])("on %d: %d before the offset", (income, expected) => {
    expect(dollars(residentTax(rules, BigInt(income * 100)))).toBeCloseTo(expected, 9);
  });

  it("below the tax-free threshold, no tax; the Medicare levy is still 2%", () => {
    expect(year({ pay: 18_000 }).deductions).toEqual({
      incomeTax: 0,
      medicareLevy: 360,
      studyLoan: 0,
      salarySacrifice: 0,
    });
    expect(run({ pay: 18_000 }).takeHome).toBe(17_640);
  });
});

describe("Australian take-home pay: the low income tax offset", () => {
  it.each([
    // [taxable income, offset]
    [0, 700],
    [37_500, 700],
    [37_501, 699.95],
    [45_000, 325],
    [45_001, 324.985],
    [66_666, 0.01],
    [66_667, 0],
    [100_000, 0],
  ])("on %d: %d", (income, expected) => {
    expect(dollars(lowIncomeTaxOffset(rules, BigInt(income * 100)))).toBeCloseTo(expected, 9);
  });

  it.each([
    // [taxable income, tax payable after the offset]
    [20_000, 0], // 270 − 700, never below 0
    [22_866, 0], // 699.90 − 700
    [22_867, 0.05], // 700.05 − 700
    [37_500, 2_195], // 2,895 − 700
    [37_501, 2_195.2], // 2,895.15 − 699.95
    [45_000, 3_695], // 4,020 − 325
    [45_001, 3_695.31], // 4,020.30 − 324.985 = 3,695.315: a half cent, rounded down
    [66_666, 10_519.79], // 10,519.80 − 0.01
    [66_667, 10_520.1], // no offset left
  ])("on %d: %d of income tax", (income, expected) => {
    expect(tax(income)).toBe(expected);
  });
});

describe("Australian take-home pay: the Medicare levy", () => {
  it.each([
    [28_011, 560.22],
    [35_013, 700.26],
    [100_000, 2_000],
    [33_333.33, 666.67], // 666.6666: to the nearest cent
  ])("on %d of taxable income: %d", (pay, levy) => {
    expect(year({ pay }).deductions.medicareLevy).toBe(levy);
  });
});

describe("Australian take-home pay: study and training loans", () => {
  it.each([
    // [repayment income, repayment]
    [69_528, 0],
    [69_529, 0.15],
    [129_717, 9_028.35],
    // The ATO's next row starts from a whole-dollar base, $9,028: 35 cents lower one dollar on.
    [129_718, 9_028.17],
    [186_050, 18_604.61],
    [186_051, 18_605.1],
  ])("on %d: %d", (income, expected) => {
    expect(dollars(studyLoanRepayment(rules, BigInt(income * 100)))).toBeCloseTo(expected, 9);
  });

  // The ATO's own 2026–27 examples, on the repayment income each one adds up.
  it.each([
    ["Christina", 86_380, 2_527.8],
    ["Barry", 137_064, 10_276.99],
    ["Priya", 254_780, 25_478],
  ])("%s: %d of repayment income repays %d", (_, income, expected) => {
    expect(dollars(studyLoanRepayment(rules, BigInt(income * 100)))).toBe(expected);
    expect(year({ pay: income, studyLoan: true }).deductions.studyLoan).toBe(expected);
  });

  it("is listed at 0 without a loan, whatever the pay", () => {
    expect(year({ pay: 254_780 }).deductions.studyLoan).toBe(0);
  });
});

describe("Australian take-home pay: salary sacrifice to super", () => {
  it("comes off taxable income, but not off repayment income or the super guarantee", () => {
    const result = run({ pay: 100_000, salarySacrifice: 10_000, studyLoan: true });
    // Taxable 90,000: tax 4,020 + 30% × 45,000 = 17,520; levy 1,800. Repayment income 90,000 +
    // 10,000 = 100,000: 15% × 30,472 = 4,570.80. Super guarantee 12% of 100,000.
    expect(result.taxableIncome).toBe(90_000);
    expect(result.repaymentIncome).toBe(100_000);
    expect(result.periods.year.deductions).toEqual({
      incomeTax: 17_520,
      medicareLevy: 1_800,
      studyLoan: 4_570.8,
      salarySacrifice: 10_000,
    });
    // 100,000 − 10,000 − 17,520 − 1,800 − 4,570.80.
    expect(result.takeHome).toBe(66_109.2);
    expect(result.superGuarantee).toBe(12_000);
    expect(result.concessionalContributions).toBe(22_000);
  });

  it("is per pay period, as the pay", () => {
    // 1,000 a fortnight of 4,000: 26,000 of 104,000 a year.
    const result = run({ pay: 4_000, per: "fortnight", salarySacrifice: 1_000 });
    expect(result.gross).toBe(104_000);
    expect(result.taxableIncome).toBe(78_000);
    expect(result.periods.fortnight.deductions.salarySacrifice).toBe(1_000);
  });

  it("can take the whole pay; more than the pay is refused", () => {
    expect(run({ pay: 50_000, salarySacrifice: 50_000 }).taxableIncome).toBe(0);
    expect(validateAuTakeHome({ ...BASE, pay: 50_000, salarySacrifice: 50_000.01 })).toEqual([
      { key: "salarySacrifice", code: "exceeds" },
    ]);
    expect(() => run({ pay: 50_000, salarySacrifice: 60_000 })).toThrow(RangeError);
  });

  it("can leave less than nothing when a loan is repaid on the whole pay: the caller says so", () => {
    // Taxable 1,000: no tax, levy 20. Repayment income 100,000: 4,570.80.
    expect(run({ pay: 100_000, salarySacrifice: 99_000, studyLoan: true }).takeHome).toBe(
      100_000 - 99_000 - 20 - 4_570.8,
    );
  });
});

describe("Australian take-home pay: the super guarantee", () => {
  it.each([
    [0, 0],
    [270_830, 32_499.6],
    [300_000, 32_499.6], // the employer can stop at the maximum contribution base
  ])("on %d a year: %d", (pay, expected) => {
    expect(run({ pay }).superGuarantee).toBe(expected);
  });

  it("is never a deduction", () => {
    expect(AU_DEDUCTIONS).not.toContain("superGuarantee");
    expect(run({}).periods.year.takeHome).toBe(63_880);
  });
});

describe("Australian take-home pay: pay periods", () => {
  it("counts the ATO's 52 weeks and 26 fortnights, and 12 months", () => {
    expect(AU_PERIODS_PER_YEAR).toEqual({ year: 1, month: 12, fortnight: 26, week: 52 });
    expect(rules.payPeriods.week.rule).toBe("52");
    expect(rules.payPeriods.fortnight.rule).toBe("26");
  });

  it.each([
    ["fortnight", 2_000, 52_000],
    ["week", 1_000, 52_000],
    ["month", 5_000, 60_000],
  ] as const)("%s of %d is %d a year", (per, pay, gross) => {
    const result = run({ pay, per });
    expect(result.gross).toBe(gross);
    expect(result.periods[per].gross).toBe(pay);
  });

  it("each period's lines add up exactly to its gross pay", () => {
    const pays = [0, 0.01, 1, 18_200.5, 37_512.37, 45_001, 66_666.67, 99_999.99, 186_051, 1e6];
    for (const pay of pays)
      for (const per of AU_PAY_PERIODS)
        for (const studyLoan of [false, true]) {
          const result = run({ pay, per, studyLoan, salarySacrifice: Math.round(pay * 5) / 100 });
          for (const period of AU_PAY_PERIODS) {
            const { gross, deductions, takeHome } = result.periods[period];
            const cents = (value: number) => Math.round(value * 100);
            const sum = AU_DEDUCTIONS.reduce((total, id) => total + cents(deductions[id]), 0);
            expect(cents(gross) - sum).toBe(cents(takeHome));
          }
        }
  });

  it("zero pay is zero everywhere; the largest pay is exact", () => {
    expect(run({ pay: 0 }).periods.year).toEqual({
      gross: 0,
      deductions: { incomeTax: 0, medicareLevy: 0, studyLoan: 0, salarySacrifice: 0 },
      takeHome: 0,
    });
    // 51,370 + 45% × (1,000,000,000 − 190,000) = 449,965,870; levy 20,000,000.
    expect(run({ pay: 1_000_000_000 }).periods.year).toEqual({
      gross: 1_000_000_000,
      deductions: {
        incomeTax: 449_965_870,
        medicareLevy: 20_000_000,
        studyLoan: 0,
        salarySacrifice: 0,
      },
      takeHome: 530_034_130,
    });
    expect(() => run({ pay: 1_000_000_000.01 })).toThrow(RangeError);
  });
});

// An independent check against how employers withhold: Schedule 1's scale 2 (tax-free threshold
// claimed), read from the evidence file, with its own rounding and weekly-equivalent rules. Its
// withholding is a per-payday estimate settled at tax time, so it only has to come close to the
// model's yearly income tax and Medicare levy.
describe("Australian take-home pay: against the ATO's withholding formulas", () => {
  const read = (id: string) =>
    parseEvidence(
      readFileSync(new URL(`../../data/payroll/evidence/${id}.txt`, import.meta.url), "utf8"),
    );
  const coefficients = read("au-schedule-1-coefficients");
  const scale2 = (() => {
    const start = coefficients.lines.findIndex((line) => line.endsWith("– Scale 2"));
    const end = coefficients.lines.findIndex((line) => line.endsWith("– Scale 3"));
    return coefficients.lines.slice(start + 1, end).map((line) => {
      const [limit = "", a = "", b = ""] = line.replace(/ \|$/, "").split(" | ");
      const below = /^Less than \$([\d,]+)$/.exec(limit)?.[1];
      return {
        below: below === undefined ? Number.POSITIVE_INFINITY : Number(below.replaceAll(",", "")),
        a: a === "–" ? 0 : Number(a),
        b: b === "–" ? 0 : Number(b),
      };
    });
  })();

  it("reads scale 2's nine rows, and the rules it relies on are in the evidence", () => {
    expect(scale2).toHaveLength(9);
    expect(scale2.at(-1)).toEqual({ below: Number.POSITIVE_INFINITY, a: 0.47, b: 655.7704 });
    expect(evidenceText(read("au-schedule-1-formulas"))).toContain(
      "x is the number of whole dollars in the weekly earnings plus 99 cents",
    );
    expect(evidenceText(read("au-schedule-1-formulas"))).toContain(
      "rounded to the nearest dollar. Values ending in 50 cents are rounded up to the next dollar.",
    );
    expect(evidenceText(read("au-schedule-1-weekly-earnings"))).toContain(
      "fortnightly, divide the sum of the fortnightly earnings and the amount of any allowances subject to withholding by 2. Ignore any cents in the result and then add 99 cents.",
    );
  });

  /** Weekly withholding on weekly earnings, before offsets: y = a × x − b, to the dollar, 50c up. */
  const weekly = (earnings: number) => {
    const x = Math.floor(earnings) + 0.99;
    const row = scale2.find((each) => x < each.below);
    if (!row) throw new Error("no row");
    return Math.max(0, Math.floor(row.a * x - row.b + 0.5));
  };
  const fortnightly = (earnings: number) => weekly(earnings / 2) * 2;
  const monthly = (earnings: number) => {
    const cents = Math.round(earnings * 100);
    const adjusted = cents % 100 === 33 ? cents + 1 : cents;
    return Math.round((weekly(((adjusted / 100) * 3) / 13) * 13) / 3);
  };

  it("reproduces the ATO's own examples", () => {
    // Jabe: weekly earnings $1,333.45, scale 2, $245 before the levy adjustment.
    expect(weekly(1_333.45)).toBe(245);
    expect(evidenceText(read("au-schedule-1-examples"))).toContain(
      "= 245.1449 or $245.00 (rounded to nearest dollar)",
    );
    // The fortnightly tax table: $989.80 a fortnight, column 2, $40.
    expect(fortnightly(989.8)).toBe(40);
    expect(evidenceText(read("au-tax-table-fortnightly"))).toContain(
      "claiming the tax-free threshold, use column 2 to find the correct amount to withhold ($40).",
    );
  });

  // From $40,000 (above every Medicare shading-in threshold, so the full levy applies on both
  // sides) to $250,000. A year of withholding stays within 0.5% of the pay, plus the year's low
  // income tax offset, of the model's income tax and Medicare levy. The ATO works the offset out
  // when you lodge, and the gap measured on 7 December 2026 follows it: about $509 on $40,000 (an
  // offset of $575), $230 on $50,000 ($250), then $24 to $56 a year above the offset's range, from
  // whole-dollar rounding each payday and the schedule's straight-line coefficients.
  it.each([40_000, 50_000, 60_000, 80_000, 100_000, 135_000, 150_000, 190_000, 250_000])(
    "on %d a year, a year of withholding is close to the model",
    (pay) => {
      const result = run({ pay });
      const { incomeTax, medicareLevy } = result.periods.year.deductions;
      const owed = incomeTax + medicareLevy;
      const tolerance = pay * 0.005 + result.lowIncomeTaxOffset;
      const gaps = [weekly(pay / 52) * 52, fortnightly(pay / 26) * 26, monthly(pay / 12) * 12].map(
        (withheld) => Math.abs(withheld - owed),
      );
      for (const gap of gaps) expect(gap).toBeLessThanOrEqual(tolerance);
    },
  );
});
