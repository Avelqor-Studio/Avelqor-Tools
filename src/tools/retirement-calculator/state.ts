// Retirement calculator state: the fragment schema, the fields, and the mapping
// from the fields to the retirement model and its results. The island is the shared growth shell
// (src/tools/compound-interest/GrowthTool.svelte). No DOM, so it is tested in node.
import { type Locale, t, type UiKey } from "../../i18n";
import { CURRENCY_CODES } from "../../lib/finance";
import {
  type Age,
  calculateRetirement,
  RETIREMENT_RULES,
  type RetirementInput,
  type RetirementResult,
  validateRetirement,
} from "../../lib/finance/retirement";
import { defineUrlState, enumField, numberField } from "../../lib/url-state";
import {
  duration,
  type GrowthFieldSpec,
  type GrowthFormats,
  type GrowthToolConfig,
  lastResult,
} from "../compound-interest/growth-tool";
import {
  type IssueWording,
  issueText,
  type LoanToolDraft,
  optional,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";

const R = RETIREMENT_RULES;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (max: number, value: number) =>
  numberField({ min: 0, max, default: value, step: 0.001 });
const rate = (value: number) => numberField({ min: 0, max: 100, default: value, step: 0.001 });
const age = (value: number) => numberField({ min: 15, max: 120, default: value, step: 1 });

/**
 * Fragment fields. Defaults are an illustration, not a recommendation: the rate fields say so in
 * their hints, and no default is tied to a country's pension age or scheme.
 */
export const FIELDS = {
  currentAge: age(35),
  retirementAge: age(65),
  planUntilAge: age(95),
  currentSavings: money(R.currentSavings.max, 50_000),
  monthlyContribution: money(R.monthlyContribution.max, 500),
  returnBefore: rate(6),
  returnAfter: rate(4),
  inflation: rate(2.5),
  desiredIncome: money(R.desiredIncome.max, 3_000),
  otherIncome: money(R.otherIncome.max, 1_000),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  currentAge: "a",
  retirementAge: "r",
  planUntilAge: "u",
  currentSavings: "s",
  monthlyContribution: "m",
  returnBefore: "b",
  returnAfter: "d",
  inflation: "i",
  desiredIncome: "w",
  otherIncome: "o",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The model's input from the fields: empty optional numbers count as 0. */
function toInput(draft: LoanToolDraft, currency: string): RetirementInput {
  return {
    currentAge: required(draft["currentAge"]),
    retirementAge: required(draft["retirementAge"]),
    planUntilAge: required(draft["planUntilAge"]),
    currentSavings: optional(draft["currentSavings"]),
    monthlyContribution: optional(draft["monthlyContribution"]),
    returnBefore: required(draft["returnBefore"]),
    returnAfter: required(draft["returnAfter"]),
    inflation: optional(draft["inflation"]),
    desiredIncome: required(draft["desiredIncome"]),
    otherIncome: optional(draft["otherIncome"]),
    currency,
  };
}

const whole = (key: string, label: UiKey, hint?: UiKey): GrowthFieldSpec => ({
  kind: "number",
  key,
  label,
  ...(hint ? { hint } : {}),
  required: true,
  inputmode: "numeric",
  max: 120,
  step: 1,
});

const decimal = (
  key: string,
  label: UiKey,
  hint: UiKey,
  options: { required?: boolean; max?: number } = {},
): GrowthFieldSpec => ({
  kind: "number",
  key,
  label,
  hint,
  inputmode: "decimal",
  step: "any",
  ...options,
});

const FIELD_SPECS: readonly GrowthFieldSpec[] = [
  whole("currentAge", "rt.currentAge"),
  whole("retirementAge", "rt.retirementAge"),
  whole("planUntilAge", "rt.planUntilAge", "rt.planUntilAge.hint"),
  decimal("currentSavings", "rt.currentSavings", "rt.currentSavings.hint"),
  decimal("monthlyContribution", "ci.monthlyContribution", "rt.monthlyContribution.hint"),
  decimal("desiredIncome", "rt.desiredIncome", "rt.desiredIncome.hint", { required: true }),
  decimal("otherIncome", "rt.otherIncome", "rt.otherIncome.hint"),
  decimal("returnBefore", "rt.returnBefore", "rt.returnBefore.hint", { required: true, max: 100 }),
  decimal("returnAfter", "rt.returnAfter", "rt.returnAfter.hint", { required: true, max: 100 }),
  decimal("inflation", "rt.inflation", "rt.inflation.hint", { max: 100 }),
];

const WHOLE: IssueWording = { range: "gr.error.whole", decimals: "gr.error.whole" };
const WORDING: Partial<Record<keyof RetirementInput, IssueWording>> = {
  currentAge: WHOLE,
  retirementAge: { ...WHOLE, order: "rt.error.retirementAge" },
  planUntilAge: { ...WHOLE, order: "rt.error.planUntilAge" },
};

/** An age in years and months as "74 years and 7 months". */
const ageText = (value: Age, locale: Locale, format: GrowthFormats) =>
  duration(value.years * 12 + value.months, locale, format.number);

/** The sentence above the figures: whether the savings last to the end of the plan. */
function verdict(
  input: RetirementInput,
  result: RetirementResult,
  locale: Locale,
  format: GrowthFormats,
): string {
  const until = format.number(input.planUntilAge);
  if (result.monthlyWithdrawal === 0) return t("rt.message.covered", {}, locale);
  if (result.runOutAge === null || (result.monthsLasting ?? 0) >= result.monthsInRetirement) {
    return t("rt.message.lasts", { until }, locale);
  }
  return t("rt.message.short", { age: ageText(result.runOutAge, locale, format), until }, locale);
}

/** The model, run again only when its input changes (not on a locale switch). */
const calculateOnce = lastResult(calculateRetirement);

export const config: GrowthToolConfig = {
  codec,
  fields: FIELD_SPECS,
  evaluate(draft, { currency, locale, format }) {
    const input = toInput(draft, currency);
    const issues = validateRetirement(input);
    if (issues.length > 0) {
      return {
        ok: false,
        errors: new Map(
          issues.map((issue) => [
            issue.key,
            issueText(
              issue,
              issue.key === "currency" ? undefined : R[issue.key],
              locale,
              format.number,
              WORDING[issue.key],
            ),
          ]),
        ),
      };
    }
    const result = calculateOnce(input);
    const label = (key: UiKey) => t(key, {}, locale);
    const retire = format.number(input.retirementAge);
    const until = format.number(input.planUntilAge);
    const items: SummaryItem[] = [
      {
        key: "savingsAtRetirement",
        label: label("rt.savingsAtRetirement"),
        value: format.money(result.savingsAtRetirement),
        note: t(
          "rt.savingsAtRetirement.hint",
          { nominal: format.money(result.savingsAtRetirementNominal) },
          locale,
        ),
        primary: true,
      },
      {
        key: "neededAtRetirement",
        label: label("rt.needed"),
        value: format.money(result.neededAtRetirement),
        note:
          result.monthlyWithdrawal > 0
            ? t(
                "rt.needed.hint",
                { withdrawal: format.money(result.monthlyWithdrawal), retire, until },
                locale,
              )
            : label("rt.needed.none"),
      },
      result.gap > 0
        ? {
            key: "gap",
            label: label("rt.gap"),
            value: format.money(result.gap),
            note: label("rt.gap.hint"),
          }
        : {
            key: "surplus",
            label: label("rt.surplus"),
            value: format.money(result.surplus),
            note: label("rt.surplus.hint"),
          },
    ];
    if (result.gap > 0 && result.extraMonthly !== null) {
      items.push({
        key: "monthlyNeeded",
        label: label("rt.monthlyNeeded"),
        value: format.money(input.monthlyContribution + result.extraMonthly),
        note: t(
          "rt.monthlyNeeded.hint",
          { extra: format.money(result.extraMonthly), retire },
          locale,
        ),
      });
    }
    // Past the end of the plan the exact age says little (it can be 162), so the page says
    // "After age …" instead.
    const outlasts =
      result.runOutAge !== null && (result.monthsLasting ?? 0) >= result.monthsInRetirement;
    let runOut: Pick<SummaryItem, "value" | "note">;
    if (result.runOutAge === null) {
      runOut = {
        value: label("rt.runOutAge.never"),
        note: label(result.monthlyWithdrawal > 0 ? "rt.runOutAge.growth" : "rt.runOutAge.none"),
      };
    } else if (outlasts) {
      runOut = {
        value: t("rt.runOutAge.after", { until }, locale),
        note: label("rt.runOutAge.outlasts"),
      };
    } else {
      runOut = {
        value: ageText(result.runOutAge, locale, format),
        note: t("rt.runOutAge.hint", { until }, locale),
      };
    }
    items.push({ key: "runOutAge", label: label("rt.runOutAge"), ...runOut });
    return {
      ok: true,
      items,
      message: verdict(input, result, locale, format),
      table: {
        file: "retirement-plan.csv",
        caption: "rt.table.caption",
        columns: [
          { key: "age", label: "gr.col.age", kind: "number" },
          { key: "paidIn", label: "gr.col.paidIn", kind: "money" },
          { key: "withdrawn", label: "gr.col.withdrawn", kind: "money" },
          { key: "growth", label: "gr.col.growth", kind: "money" },
          { key: "balance", label: "gr.col.balance", kind: "money" },
        ],
        rows: result.yearly.map((row) => ({ ...row })),
      },
    };
  },
};
