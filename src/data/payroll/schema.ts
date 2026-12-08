// Payroll rules: the figures and rules a take-home pay calculator applies, one JSON file per
// country for its current tax year (`gb.json`, `au.json`). Every number is a Figure read from an
// official page, and every rule that is not a number (what a pension contribution is taken from,
// how an amount is rounded) is a Rule quoting the page that states it. Each carries its source, the
// day the page was read, the dates it applies between and the verbatim excerpt; the excerpts must
// be in the source's evidence file (`evidence/`, captured by `pnpm data:payroll`), and the tests
// fail on a row without them. Types and the validators only: the models are in src/lib/payroll/.
// This file holds what every country shares and the UK's rules; another country's shape is in its
// own file (au-schema.ts).

const PAYROLL_SCHEMA_VERSION = 1;

/**
 * Days after which a source's "checked" date is old enough to warn (never to fail): a quarter plus
 * the slack for a re-check run late, as for the tax rates dataset.
 */
export const PAYROLL_MAX_AGE_DAYS = 100;

interface PayrollSource {
  /** Who publishes the page, e.g. "HM Revenue & Customs (GOV.UK)". */
  readonly authority: string;
  /** The page's title. */
  readonly title: string;
  readonly url: string;
}

/** A verbatim fragment of a second official page that states the same thing. */
interface CrossCheck {
  readonly source: string;
  readonly excerpt: string;
}

/** What every Figure and Rule carries: where it was read, when, and the dates it applies between. */
export interface Sourced {
  /** Key in `sources`. */
  readonly source: string;
  /** The day the source was read, "YYYY-MM-DD". */
  readonly checked: string;
  /** First and last day it applies, "YYYY-MM-DD": the tax year unless the source says otherwise. */
  readonly from: string;
  readonly to: string;
  /** Verbatim fragment of the source that states it. */
  readonly excerpt: string;
  readonly crossCheck?: CrossCheck;
}

/**
 * A number from an official page, as a decimal string: `money`, whole or decimal major units of
 * the rules' currency ("12570"); `percent`, a percentage ("8", "1.85").
 */
export interface Figure extends Sourced {
  readonly value: string;
  readonly unit: "money" | "percent";
}

/** A rule from an official page that is not a single number. `rule` names it for the model. */
export interface Rule extends Sourced {
  readonly rule: string;
}

interface TaxYear extends Omit<Sourced, "from" | "to"> {
  /** As the sources write it: "2026 to 2027", "2026–27". */
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

/** What every country's rules file has around its own rules. */
export interface PayrollRulesBase {
  readonly schemaVersion: typeof PAYROLL_SCHEMA_VERSION;
  readonly country: string;
  readonly currency: string;
  /** The day the data last changed, "YYYY-MM-DD". */
  readonly lastUpdated: string;
  readonly taxYear: TaxYear;
  readonly sources: Readonly<Record<string, PayrollSource>>;
}

// --- United Kingdom ------------------------------------------------------------------------------

/** HMRC's employer tables group the rates this way: England and Northern Ireland, Scotland, Wales. */
export const UK_REGIONS = ["england-ni", "scotland", "wales"] as const;
export type UkRegion = (typeof UK_REGIONS)[number];

const UK_LOAN_PLANS = ["plan-1", "plan-2", "plan-4", "plan-5", "postgraduate"] as const;
export type UkLoanPlan = (typeof UK_LOAN_PLANS)[number];

/** An Income Tax band: its rate on taxable pay up to `upTo` (above the Personal Allowance). */
interface UkTaxBand {
  /** The band's name in the source, as a key: "basic", "higher", "starter", … */
  readonly id: string;
  readonly rate: Figure;
  /** Absent on the top band. */
  readonly upTo?: Figure;
}

interface UkRegionRules {
  readonly id: UkRegion;
  readonly personalAllowance: Figure;
  readonly bands: readonly UkTaxBand[];
}

interface UkLoanRules {
  readonly id: UkLoanPlan;
  readonly threshold: Figure;
  readonly rate: Figure;
}

export interface UkPayrollRules extends PayrollRulesBase {
  readonly country: "GB";
  readonly currency: "GBP";
  readonly incomeTax: {
    readonly regions: readonly UkRegionRules[];
    /** The Personal Allowance goes down by `lose` for every `per` of income above `above`. */
    readonly taper: { readonly above: Figure; readonly lose: Figure; readonly per: Figure };
    /** `before-tax`: a net pay pension contribution comes off pay before Income Tax. */
    readonly netPayPension: Rule;
  };
  readonly nationalInsurance: {
    readonly primaryThreshold: Figure;
    readonly upperEarningsLimit: Figure;
    /** Category A: on earnings above the primary threshold up to the upper earnings limit. */
    readonly mainRate: Figure;
    /** Category A: on earnings above the upper earnings limit. */
    readonly upperRate: Figure;
    /** `not-deducted`: a net pay pension contribution does not reduce the earnings. */
    readonly netPayPension: Rule;
    /** `nearest-penny-half-down`. */
    readonly rounding: Rule;
  };
  readonly studentLoans: {
    readonly plans: readonly UkLoanRules[];
    /** `gross-pay`: repayments are worked out on pay before tax and other deductions. */
    readonly earnings: Rule;
    /** `down-to-pound`. */
    readonly rounding: Rule;
    /** `lowest-threshold`: with several plans, 9% over the lowest of their thresholds. */
    readonly severalPlans: Rule;
  };
  readonly pension: {
    /** The basic rate a relief-at-source scheme claims and adds to the pot. */
    readonly reliefAtSourceRate: Figure;
    /** `after-tax`: a relief-at-source contribution comes out of pay after tax. */
    readonly reliefAtSource: Rule;
  };
}

// --- Validation ----------------------------------------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;
const PERCENT = /^(0|[1-9]\d?|100)(\.\d{0,3}[1-9])?$/;

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

/** Every Figure and Rule in the rules, with its path: any object with an `excerpt`, but the tax year. */
export function sourcedRows(data: unknown, path = ""): { path: string; row: Sourced }[] {
  if (Array.isArray(data))
    return data.flatMap((item, index) => sourcedRows(item, `${path}[${index}]`));
  if (!isObject(data)) return [];
  if ("excerpt" in data && path !== "taxYear" && !path.endsWith(".crossCheck"))
    return [{ path, row: data as unknown as Sourced }];
  return Object.entries(data).flatMap(([key, value]) =>
    key === "sources" && path === ""
      ? []
      : sourcedRows(value, path === "" ? key : `${path}.${key}`),
  );
}

function validateSourced(
  row: Record<string, unknown>,
  at: string,
  sources: Record<string, unknown>,
  lastUpdated: unknown,
  year: { from: unknown; to: unknown },
): string[] {
  const issues: string[] = [];
  if (!isText(row["source"])) issues.push(`${at}.source: missing`);
  else if (!(row["source"] in sources))
    issues.push(`${at}.source: "${row["source"]}" is not in sources`);
  if (!isDate(row["checked"])) issues.push(`${at}.checked: not a "YYYY-MM-DD" date`);
  else if (isDate(lastUpdated) && row["checked"] > lastUpdated)
    issues.push(`${at}.checked: after lastUpdated`);
  for (const key of ["from", "to"] as const)
    if (!isDate(row[key])) issues.push(`${at}.${key}: not a "YYYY-MM-DD" date`);
  if (isDate(row["from"]) && isDate(row["to"])) {
    if (row["from"] > row["to"]) issues.push(`${at}: from is after to`);
    if (isDate(year.from) && isDate(year.to) && (row["from"] < year.from || row["to"] > year.to))
      issues.push(`${at}: dates outside the tax year`);
  }
  if (!isText(row["excerpt"])) issues.push(`${at}.excerpt: missing`);
  const cross = row["crossCheck"];
  if (cross !== undefined) {
    if (!isObject(cross) || !isText(cross["excerpt"])) issues.push(`${at}.crossCheck: no excerpt`);
    else if (!isText(cross["source"]) || !(cross["source"] in sources))
      issues.push(`${at}.crossCheck.source: not in sources`);
    else if (cross["source"] === row["source"])
      issues.push(`${at}.crossCheck.source: the row's own source`);
  }
  if ("value" in row) {
    if (row["unit"] === "money") {
      if (typeof row["value"] !== "string" || !MONEY.test(row["value"]))
        issues.push(`${at}.value: not an amount`);
    } else if (row["unit"] === "percent") {
      if (typeof row["value"] !== "string" || !PERCENT.test(row["value"]))
        issues.push(`${at}.value: not a percent from 0 to 100`);
    } else issues.push(`${at}.unit: not "money" or "percent"`);
  } else if (at !== "taxYear" && !isText(row["rule"]))
    issues.push(`${at}: neither a value nor a rule`);
  return issues;
}

/** The Figure at `path`, if there is one. */
export function figureAt(data: unknown, path: readonly (string | number)[]): Figure | undefined {
  let node: unknown = data;
  for (const key of path)
    node = isObject(node) || Array.isArray(node) ? (node as never)[key] : undefined;
  return isObject(node) && "value" in node ? (node as unknown as Figure) : undefined;
}

/** The UK rules' shape: every figure the model reads, in the unit it reads it. */
function validateUkShape(data: Record<string, unknown>): string[] {
  const issues: string[] = [];
  const need = (path: (string | number)[], unit: "money" | "percent") => {
    const figure = figureAt(data, path);
    if (figure === undefined) issues.push(`${path.join(".")}: missing`);
    else if (figure.unit !== unit) issues.push(`${path.join(".")}: not ${unit}`);
  };
  const tax = isObject(data["incomeTax"]) ? data["incomeTax"] : {};
  const regions = Array.isArray(tax["regions"]) ? tax["regions"] : [];
  const ids = regions.map((region) => (isObject(region) ? region["id"] : undefined));
  if (JSON.stringify(ids) !== JSON.stringify(UK_REGIONS))
    issues.push(`incomeTax.regions: not ${UK_REGIONS.join(", ")} in order`);
  regions.forEach((region, index) => {
    const at = ["incomeTax", "regions", index];
    need([...at, "personalAllowance"], "money");
    const bands = isObject(region) && Array.isArray(region["bands"]) ? region["bands"] : [];
    if (bands.length === 0) issues.push(`${at.join(".")}.bands: none`);
    let previous = -1;
    bands.forEach((_band, b) => {
      need([...at, "bands", b, "rate"], "percent");
      const last = b === bands.length - 1;
      const upTo = figureAt(data, [...at, "bands", b, "upTo"]);
      if (last && upTo !== undefined)
        issues.push(`${at.join(".")}.bands[${b}]: the top band has a limit`);
      if (!last) {
        need([...at, "bands", b, "upTo"], "money");
        if (upTo !== undefined) {
          if (Number(upTo.value) <= previous)
            issues.push(`${at.join(".")}.bands[${b}]: limit not above the band below`);
          previous = Number(upTo.value);
        }
      }
    });
  });
  for (const key of ["above", "lose", "per"]) need(["incomeTax", "taper", key], "money");
  need(["nationalInsurance", "primaryThreshold"], "money");
  need(["nationalInsurance", "upperEarningsLimit"], "money");
  need(["nationalInsurance", "mainRate"], "percent");
  need(["nationalInsurance", "upperRate"], "percent");
  const loans = isObject(data["studentLoans"]) ? data["studentLoans"] : {};
  const plans = Array.isArray(loans["plans"]) ? loans["plans"] : [];
  const planIds = plans.map((plan) => (isObject(plan) ? plan["id"] : undefined));
  if (JSON.stringify(planIds) !== JSON.stringify(UK_LOAN_PLANS))
    issues.push(`studentLoans.plans: not ${UK_LOAN_PLANS.join(", ")} in order`);
  plans.forEach((_, index) => {
    need(["studentLoans", "plans", index, "threshold"], "money");
    need(["studentLoans", "plans", index, "rate"], "percent");
  });
  need(["pension", "reliefAtSourceRate"], "percent");
  return issues;
}

/**
 * A country's rules: every issue as "path: problem", an empty list meaning valid. The shared checks
 * (sources, the tax year, every row's source, dates and excerpt), then the country's `shape`.
 */
export function validatePayrollRules(
  data: unknown,
  country: { code: string; currency: string; shape: (data: Record<string, unknown>) => string[] },
): string[] {
  if (!isObject(data)) return ["rules: not an object"];
  const issues: string[] = [];
  if (data["schemaVersion"] !== PAYROLL_SCHEMA_VERSION)
    issues.push(`schemaVersion: not ${PAYROLL_SCHEMA_VERSION}`);
  if (data["country"] !== country.code) issues.push(`country: not "${country.code}"`);
  if (data["currency"] !== country.currency) issues.push(`currency: not "${country.currency}"`);
  if (!isDate(data["lastUpdated"])) issues.push('lastUpdated: not a "YYYY-MM-DD" date');
  const sources = isObject(data["sources"]) ? data["sources"] : {};
  if (!isObject(data["sources"]) || Object.keys(sources).length === 0) issues.push("sources: none");
  for (const [id, source] of Object.entries(sources)) {
    if (!/^[a-z0-9-]+$/.test(id)) issues.push(`sources.${id}: id is not kebab-case`);
    if (!isObject(source) || !isText(source["authority"]) || !isText(source["title"]))
      issues.push(`sources.${id}: no authority or title`);
    else if (typeof source["url"] !== "string" || !/^https:\/\/[^\s]+$/.test(source["url"]))
      issues.push(`sources.${id}.url: not an https URL`);
  }
  const year = isObject(data["taxYear"]) ? data["taxYear"] : {};
  if (!isText(year["label"])) issues.push("taxYear.label: missing");
  issues.push(
    ...validateSourced(year, "taxYear", sources, data["lastUpdated"], {
      from: undefined,
      to: undefined,
    }),
  );
  for (const { path, row } of sourcedRows(data))
    issues.push(
      ...validateSourced(row as never, path, sources, data["lastUpdated"], {
        from: year["from"],
        to: year["to"],
      }),
    );
  issues.push(...country.shape(data));
  return [...new Set(issues)];
}

/** Every issue as "path: problem"; an empty list means valid. */
export const validateUkPayrollRules = (data: unknown): string[] =>
  validatePayrollRules(data, { code: "GB", currency: "GBP", shape: validateUkShape });

/** Days from a "checked" date to `today` ("YYYY-MM-DD"). */
export const checkedAgeDays = (checked: string, today: string): number =>
  Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${checked}T00:00:00Z`)) / 86_400_000);

/**
 * A line when `today` ("YYYY-MM-DD") is after the last day of the rules' tax year, else null: the
 * page would still show a tax year that has ended. ISO dates compare correctly as strings.
 */
export const endedTaxYear = (data: PayrollRulesBase, today: string): string | null =>
  today > data.taxYear.to
    ? `${data.country}: tax year ${data.taxYear.label} ended ${data.taxYear.to}: update the rules for the new tax year (pnpm data:payroll)`
    : null;

/** One line per source last checked more than PAYROLL_MAX_AGE_DAYS before `today`. */
export function staleSources(data: PayrollRulesBase, today: string): string[] {
  const oldest = new Map<string, string>();
  for (const { row } of [{ row: data.taxYear as Sourced }, ...sourcedRows(data)]) {
    const seen = oldest.get(row.source);
    if (seen === undefined || row.checked < seen) oldest.set(row.source, row.checked);
  }
  return [...oldest]
    .filter(([, checked]) => checkedAgeDays(checked, today) > PAYROLL_MAX_AGE_DAYS)
    .map(
      ([source, checked]) =>
        `${source}: last checked ${checked}, more than ${PAYROLL_MAX_AGE_DAYS} days ago: run pnpm data:payroll and re-check`,
    );
}
