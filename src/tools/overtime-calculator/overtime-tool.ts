// The overtime page's state: the fragment schema, the fields and the mapping from the fields to the
// overtime model (src/lib/time/overtime.ts) and its results. The island is the amounts shell
// (../break-even-calculator/AmountsTool.svelte). No DOM, so it is tested in node.
import "../../i18n/overtime";
import { type Locale, t, type UiKey } from "../../i18n";
import { CURRENCY_CODES, toMinor } from "../../lib/finance/currency";
import type { NumberRule } from "../../lib/finance/rules";
import {
  calculateOvertime,
  HOURS_RULE,
  MAX_SALARY,
  type OvertimeInput,
  type OvertimeIssue,
  type OvertimeResult,
  salaryRule,
  validateOvertime,
} from "../../lib/time/overtime";
import { MAX_RATE, MULTIPLIER_RULE, rateRule, THRESHOLD_RULE } from "../../lib/time/timecard";
import { enumField, numberField } from "../../lib/url-state";
import {
  everyInputCodec,
  lastResult,
  type ShellConfig,
  type ShellDraft,
  type ShellFieldSpec,
  type ShellFormats,
} from "../break-even-calculator/amounts-tool";
import {
  type IssueWording,
  issueText,
  optional,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";

/** The page's defaults: its worked example, $20.00 an hour for 45 hours, overtime after 40 at 1.5. */
const DEFAULTS = {
  rate: 20,
  salary: 0,
  otherPay: 0,
  hours: 45,
  threshold: 40,
  multiplier: 1.5,
} as const;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (max: number, value: number) =>
  numberField({ min: 0, max, default: value, step: 0.001 });
const hundredths = (rule: NumberRule, value: number) =>
  numberField({ min: rule.min, max: rule.max, default: value, step: 0.01 });

const FIELDS = {
  rate: money(MAX_RATE, DEFAULTS.rate),
  salary: money(MAX_SALARY, DEFAULTS.salary),
  otherPay: money(MAX_SALARY, DEFAULTS.otherPay),
  hours: hundredths(HOURS_RULE, DEFAULTS.hours),
  threshold: hundredths(THRESHOLD_RULE, DEFAULTS.threshold),
  multiplier: hundredths(MULTIPLIER_RULE, DEFAULTS.multiplier),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  rate: "r",
  salary: "s",
  otherPay: "o",
  hours: "w",
  threshold: "h",
  multiplier: "x",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

/** Links carry every input; the salary and other pay only when set. */
export const codec = everyInputCodec(FIELDS, STATE_KEYS, ["salary", "otherPay"]);

type FieldKey = keyof typeof DEFAULTS;

const SPECS: readonly (readonly [FieldKey, UiKey, UiKey, number, number, true?])[] = [
  ["rate", "ot.rate", "ot.rate.hint", 0, MAX_RATE, true],
  ["salary", "ot.salary", "ot.salary.hint", 0, MAX_SALARY, true],
  ["otherPay", "ot.other", "ot.other.hint", 0, MAX_SALARY, true],
  ["hours", "ot.hours", "ot.hours.hint", HOURS_RULE.min, HOURS_RULE.max],
  ["threshold", "ot.threshold", "ot.threshold.hint", THRESHOLD_RULE.min, THRESHOLD_RULE.max],
  ["multiplier", "ot.multiplier", "ot.multiplier.hint", MULTIPLIER_RULE.min, MULTIPLIER_RULE.max],
];

const FIELD_SPECS: readonly ShellFieldSpec[] = SPECS.map(([key, label, hint, min, max, opt]) => ({
  key,
  label,
  hint,
  min,
  max,
  inputmode: "decimal",
  ...(opt ? { optional: true } : {}),
  // Every hint keeps two lines, so the input boxes of a grid row line up and a hint can't wrap
  // one line more in the fallback face and shift the page when the web font arrives.
  hintLines: 2,
}));

/** The model's input from the fields: the pay fields are optional (empty is 0). */
export function toInput(draft: ShellDraft, currency: string): OvertimeInput {
  return {
    rate: optional(draft["rate"]),
    salary: optional(draft["salary"]),
    otherPay: optional(draft["otherPay"]),
    hours: required(draft["hours"]),
    threshold: required(draft["threshold"]),
    multiplier: required(draft["multiplier"]),
    currency,
  };
}

const RULES: Readonly<Record<string, (currency: string) => NumberRule>> = {
  rate: rateRule,
  salary: salaryRule,
  otherPay: salaryRule,
  hours: () => HOURS_RULE,
  threshold: () => THRESHOLD_RULE,
  multiplier: () => MULTIPLIER_RULE,
};

/** The inline error for an issue. */
function errorText(issue: OvertimeIssue, currency: string, locale: Locale, format: ShellFormats) {
  const rule = RULES[issue.key]?.(currency);
  // A currency without a minor unit (JPY) takes whole amounts only.
  const money = issue.key === "rate" || issue.key === "salary" || issue.key === "otherPay";
  const wording: IssueWording = money && rule?.decimals === 0 ? { decimals: "gr.error.whole" } : {};
  return issueText(issue, rule, locale, format.number, wording);
}

/** The result items, the total first. */
function items(result: OvertimeResult, input: OvertimeInput, locale: Locale, format: ShellFormats) {
  const hours = (value: number) => format.number(value);
  const list: SummaryItem[] = [
    {
      key: "total",
      label: t("ot.result.total", {}, locale),
      value: format.money(result.total),
      note: t("ot.note.total", {}, locale),
      primary: true,
    },
    {
      key: "straightTime",
      label: t("ot.result.straight", {}, locale),
      value: format.money(result.straightTime),
      note: t("ot.note.straight", {}, locale),
    },
    {
      key: "premium",
      label: t("ot.result.premium", {}, locale),
      value: format.money(result.premium),
      note: t("ot.note.premium", { hours: hours(result.overtimeHours) }, locale),
    },
    {
      key: "regularRate",
      label: t("ot.result.regularRate", {}, locale),
      value: format.money(result.regularRate),
      note: t("ot.note.regularRate", { hours: hours(input.hours) }, locale),
    },
    {
      key: "overtimeRate",
      label: t("ot.result.overtimeRate", {}, locale),
      value: format.money(result.overtimeRate),
      note: t("ot.note.overtimeRate", { multiplier: format.number(input.multiplier) }, locale),
    },
    {
      key: "overtimeHours",
      label: t("ot.result.overtimeHours", {}, locale),
      value: hours(result.overtimeHours),
      note: t("ot.note.overtimeHours", { hours: hours(result.regularHours) }, locale),
    },
  ];
  return list;
}

/**
 * With hourly pay alone and some overtime, the total as two simple products, shown only when they
 * add up to it exactly: a rounded overtime rate (1.5 × 15.55 = 23.325 → 23.33) would be a cent off.
 */
function message(
  result: OvertimeResult,
  input: OvertimeInput,
  locale: Locale,
  format: ShellFormats,
): string | undefined {
  if (input.salary > 0 || input.otherPay > 0 || input.rate === 0 || result.overtimeHours === 0) {
    return undefined;
  }
  const { currency } = input;
  // Minor units × hundredths of an hour: exact integers far below 2^53.
  const products =
    toMinor(input.rate, currency) * Math.round(result.regularHours * 100) +
    toMinor(result.overtimeRate, currency) * Math.round(result.overtimeHours * 100);
  if (products !== toMinor(result.total, currency) * 100) return undefined;
  return t(
    "ot.same",
    {
      regular: format.number(result.regularHours),
      rate: format.money(input.rate),
      overtime: format.number(result.overtimeHours),
      overtimeRate: format.money(result.overtimeRate),
    },
    locale,
  );
}

/** The shell's config for the page. */
export function overtimeConfig(): ShellConfig {
  const calculate = lastResult(calculateOvertime);
  return {
    codec,
    fields: FIELD_SPECS,
    evaluate(draft, { currency, locale, format }) {
      const input = toInput(draft, currency);
      const issues = validateOvertime(input);
      if (issues.length > 0) {
        return {
          ok: false,
          errors: new Map(
            issues.map((issue) => [issue.key, errorText(issue, currency, locale, format)]),
          ),
        };
      }
      const result = calculate(input);
      const text = message(result, input, locale, format);
      return {
        ok: true,
        items: items(result, input, locale, format),
        ...(text ? { message: text } : {}),
      };
    },
  };
}
