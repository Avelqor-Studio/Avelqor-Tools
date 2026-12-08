// Australia's payroll rules (`au.json`): the shape of the file and its validator. The shared parts
// (Figure, Rule, the tax year, the checks every row passes) are in schema.ts; the model is
// src/lib/payroll/au.ts. Every figure is written as the Australian Taxation Office writes it: a
// table row is "base plus so many cents for each $1 over a threshold".

import {
  type Figure,
  figureAt,
  isObject,
  type PayrollRulesBase,
  type Rule,
  validatePayrollRules,
} from "./schema";

/**
 * One row of an ATO schedule: `base` (0 when absent) plus `rate` cents for each $1 over `over`.
 * In the low income tax offset the rate is taken off the base instead ("$700 minus 5 cents for
 * every $1 above $37,500").
 */
export interface AuRateRow {
  readonly over: Figure;
  readonly base?: Figure;
  readonly rate: Figure;
}

export interface AuPayrollRules extends PayrollRulesBase {
  readonly country: "AU";
  readonly currency: "AUD";
  readonly incomeTax: {
    /** No tax on taxable income up to this amount. */
    readonly taxFreeThreshold: Figure;
    /** The resident rates above the threshold, lowest first. */
    readonly rows: readonly AuRateRow[];
  };
  readonly medicareLevy: {
    /** A percentage of taxable income. */
    readonly rate: Figure;
    /**
     * `not-applied`: the ATO has not published the low-income thresholds for this income year, so
     * the full levy is shown. The excerpt names the year the published thresholds are for.
     */
    readonly lowIncomeReduction: Rule;
    /**
     * The thresholds the income year's withholding schedule (scale 2) builds in: no levy withheld
     * up to `noLevyUpTo`, a reduced levy below `reducedBelow`. Used only to tell a low earner that
     * the levy may be lower; never in the figures.
     */
    readonly withholdingNoLevyUpTo: Figure;
    readonly withholdingReducedBelow: Figure;
  };
  readonly lowIncomeTaxOffset: {
    /** The full offset, on taxable income up to `fullUpTo`. */
    readonly maximum: Figure;
    readonly fullUpTo: Figure;
    /** Above `fullUpTo`: each row's base minus its rate for each $1 over its threshold. */
    readonly rows: readonly AuRateRow[];
    /** Where the offset reaches nothing. */
    readonly endsAt: Figure;
    /** `not-below-zero`: the offset only reduces tax payable, to $0 at most. */
    readonly limit: Rule;
  };
  readonly studyLoans: {
    /** Nothing to repay on repayment income up to this amount. */
    readonly threshold: Figure;
    /** Marginal rows above the threshold, lowest first. */
    readonly rows: readonly AuRateRow[];
    /** From `from`, a percentage of the whole repayment income. */
    readonly top: { readonly from: Figure; readonly rate: Figure };
    /** `taxable-income-plus-reportable-super`: the parts of repayment income the model uses. */
    readonly repaymentIncome: Rule;
  };
  readonly superGuarantee: {
    /** The minimum the employer pays, a percentage of qualifying earnings. */
    readonly rate: Figure;
    /** The yearly qualifying earnings after which the employer can stop paying it. */
    readonly maximumContributionBase: Figure;
    /** `can-stop-at-maximum`. */
    readonly maximum: Rule;
    /** `includes-salary-sacrifice`: sacrificed amounts still count as qualifying earnings. */
    readonly salarySacrifice: Rule;
  };
  readonly salarySacrifice: {
    /** `not-assessable`: sacrificed super comes off taxable income. */
    readonly taxableIncome: Rule;
    /** `reportable-super-contribution`: it is part of repayment income. */
    readonly reportable: Rule;
    /** The general concessional contributions cap for the income year. */
    readonly concessionalCap: Figure;
  };
  /** How many of each pay period the ATO's withholding schedule counts in a year. */
  readonly payPeriods: {
    /** `52`. */
    readonly week: Rule;
    /** `26`. */
    readonly fortnight: Rule;
    /** `13-weeks-in-3-months`: a month is 13/3 weeks, so 12 months make 52 weeks. */
    readonly month: Rule;
  };
}

/** The rules' shape: every figure the model reads, in the unit it reads it, rows rising. */
function validateAuShape(data: Record<string, unknown>): string[] {
  const issues: string[] = [];
  const need = (path: (string | number)[], unit: "money" | "percent") => {
    const figure = figureAt(data, path);
    if (figure === undefined) issues.push(`${path.join(".")}: missing`);
    else if (figure.unit !== unit) issues.push(`${path.join(".")}: not ${unit}`);
    return figure === undefined ? Number.NaN : Number(figure.value);
  };
  const rule = (path: string[]) => {
    let node: unknown = data;
    for (const key of path) node = isObject(node) ? node[key] : undefined;
    if (!isObject(node) || typeof node["rule"] !== "string")
      issues.push(`${path.join(".")}: missing`);
  };
  /** Rows above `floor`, each threshold above the one before. */
  const rows = (path: string[], floor: number, withBase: "first-optional" | "all") => {
    let node: unknown = data;
    for (const key of path) node = isObject(node) ? node[key] : undefined;
    const list = Array.isArray(node) ? node : [];
    if (list.length === 0) issues.push(`${path.join(".")}: none`);
    let previous = floor;
    list.forEach((row, index) => {
      const at = [...path, index];
      const over = need([...at, "over"], "money");
      need([...at, "rate"], "percent");
      if (withBase === "all" || index > 0 || (isObject(row) && row["base"] !== undefined))
        need([...at, "base"], "money");
      if (!(over >= previous)) issues.push(`${at.join(".")}: threshold not above the row before`);
      previous = over;
    });
    return previous;
  };

  const taxFree = need(["incomeTax", "taxFreeThreshold"], "money");
  rows(["incomeTax", "rows"], taxFree, "first-optional");
  need(["medicareLevy", "rate"], "percent");
  rule(["medicareLevy", "lowIncomeReduction"]);
  const noLevy = need(["medicareLevy", "withholdingNoLevyUpTo"], "money");
  const reduced = need(["medicareLevy", "withholdingReducedBelow"], "money");
  if (!(reduced > noLevy)) issues.push("medicareLevy: withholding thresholds not rising");
  need(["lowIncomeTaxOffset", "maximum"], "money");
  const full = need(["lowIncomeTaxOffset", "fullUpTo"], "money");
  const last = rows(["lowIncomeTaxOffset", "rows"], full, "all");
  if (!(need(["lowIncomeTaxOffset", "endsAt"], "money") > last))
    issues.push("lowIncomeTaxOffset.endsAt: not above the last row");
  rule(["lowIncomeTaxOffset", "limit"]);
  const threshold = need(["studyLoans", "threshold"], "money");
  const top = rows(["studyLoans", "rows"], threshold, "first-optional");
  if (!(need(["studyLoans", "top", "from"], "money") > top))
    issues.push("studyLoans.top.from: not above the last row");
  need(["studyLoans", "top", "rate"], "percent");
  rule(["studyLoans", "repaymentIncome"]);
  need(["superGuarantee", "rate"], "percent");
  need(["superGuarantee", "maximumContributionBase"], "money");
  rule(["superGuarantee", "maximum"]);
  rule(["superGuarantee", "salarySacrifice"]);
  rule(["salarySacrifice", "taxableIncome"]);
  rule(["salarySacrifice", "reportable"]);
  need(["salarySacrifice", "concessionalCap"], "money");
  for (const period of ["week", "fortnight", "month"]) rule(["payPeriods", period]);
  return issues;
}

/** Every issue as "path: problem"; an empty list means valid. */
export const validateAuPayrollRules = (data: unknown): string[] =>
  validatePayrollRules(data, { code: "AU", currency: "AUD", shape: validateAuShape });
