// The ROI page's state: the fragment schema, the fields and the mapping from
// the fields to the ROI model (src/lib/finance/roi.ts) and its results. The island is the amounts
// shell (../break-even-calculator/AmountsTool.svelte). No DOM, so it is tested in node.
import "../../i18n/roi";
import { type Locale, t, type UiKey } from "../../i18n";
import { CURRENCY_CODES } from "../../lib/finance/currency";
import {
  amountRule,
  calculateRoi,
  LENGTH_RULES,
  MAX_AMOUNT,
  type RoiInput,
  type RoiIssue,
  type RoiResult,
  validateRoi,
} from "../../lib/finance/roi";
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

/** The page's defaults: its worked example, generic amounts tied to no country. */
export const DEFAULTS = { invested: 10_000, returned: 13_500, years: 3, months: 0 } as const;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (value: number) =>
  numberField({ min: 0, max: MAX_AMOUNT, default: value, step: 0.001 });
const whole = (key: "years" | "months") =>
  numberField({ min: 0, max: LENGTH_RULES[key].max, default: DEFAULTS[key], step: 1 });

const FIELDS = {
  invested: money(DEFAULTS.invested),
  returned: money(DEFAULTS.returned),
  years: whole("years"),
  months: whole("months"),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  invested: "i",
  returned: "r",
  years: "y",
  months: "m",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

/** Links carry every input; the extra months only when set. */
export const codec = everyInputCodec(FIELDS, STATE_KEYS, ["months"]);

const amount = (key: "invested" | "returned", label: UiKey, hint: UiKey): ShellFieldSpec => ({
  key,
  label,
  hint,
  min: 0,
  max: MAX_AMOUNT,
  inputmode: "decimal",
});
const length = (key: "years" | "months", label: UiKey, hint: UiKey): ShellFieldSpec => ({
  key,
  label,
  hint,
  min: 0,
  max: LENGTH_RULES[key].max,
  inputmode: "numeric",
  optional: true,
});

const FIELD_SPECS: readonly ShellFieldSpec[] = [
  amount("invested", "ri.invested", "ri.invested.hint"),
  amount("returned", "ri.returned", "ri.returned.hint"),
  length("years", "ri.years", "ri.years.hint"),
  length("months", "ri.months", "ri.months.hint"),
];

/** The model's input from the fields: the holding period is optional (empty is 0). */
function toInput(draft: ShellDraft, currency: string): RoiInput {
  return {
    invested: required(draft["invested"]),
    returned: required(draft["returned"]),
    years: optional(draft["years"]),
    months: optional(draft["months"]),
    currency,
  };
}

/** The inline error for an issue. */
function errorText(issue: RoiIssue, currency: string, locale: Locale, format: ShellFormats) {
  if (issue.code === "zero") return t("ri.error.zero", {}, locale);
  if (issue.code === "total") return t("ri.error.total", {}, locale);
  if (issue.key === "years" || issue.key === "months") {
    const whole: IssueWording = { range: "gr.error.whole", decimals: "gr.error.whole" };
    return issueText(issue, LENGTH_RULES[issue.key], locale, format.number, whole);
  }
  const rule = amountRule(currency);
  // A currency without a minor unit (JPY) takes whole amounts only.
  const wording: IssueWording = rule.decimals === 0 ? { decimals: "gr.error.whole" } : {};
  return issueText(issue, rule, locale, format.number, wording);
}

/** The result items, the ROI first. */
function items(result: RoiResult, locale: Locale, format: ShellFormats): SummaryItem[] {
  const annual: SummaryItem =
    result.annual === null
      ? {
          key: "annual",
          label: t("ri.result.annual", {}, locale),
          value: t("ri.annual.hidden", {}, locale),
          note: t(result.months === 0 ? "ri.note.noLength" : "ri.note.short", {}, locale),
        }
      : {
          key: "annual",
          label: t("ri.result.annual", {}, locale),
          value: format.percent(result.annual),
          note: t("ri.note.annual", {}, locale),
        };
  return [
    {
      key: "roi",
      label: t("ri.result.roi", {}, locale),
      value: format.percent(result.roi),
      note: t("ri.note.roi", {}, locale),
      primary: true,
    },
    {
      key: "gain",
      label: t(result.gain < 0 ? "ri.result.loss" : "ri.result.gain", {}, locale),
      value: format.money(Math.abs(result.gain)),
    },
    annual,
  ];
}

/** The sentence above the figures: a loss, or no gain and no loss. */
function message(result: RoiResult, locale: Locale): string | undefined {
  if (result.gain < 0) return t("ri.message.loss", {}, locale);
  return result.gain === 0 ? t("ri.message.even", {}, locale) : undefined;
}

/** The shell's config for the page. */
export function roiConfig(): ShellConfig {
  const calculate = lastResult(calculateRoi);
  return {
    codec,
    fields: FIELD_SPECS,
    evaluate(draft, { currency, locale, format }) {
      const input = toInput(draft, currency);
      const issues = validateRoi(input);
      if (issues.length > 0) {
        return {
          ok: false,
          errors: new Map(
            issues.map((issue) => [issue.key, errorText(issue, currency, locale, format)]),
          ),
        };
      }
      const result = calculate(input);
      const text = message(result, locale);
      return { ok: true, items: items(result, locale, format), ...(text ? { message: text } : {}) };
    },
  };
}
