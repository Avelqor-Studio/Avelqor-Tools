// Investment calculator state: the fragment schema, the fields, and the mapping
// from the fields to the investment model and its results. The island is the shared growth shell
// (src/tools/compound-interest/GrowthTool.svelte). No DOM, so it is tested in node.
import { t, type UiKey } from "../../i18n";
import { CURRENCY_CODES } from "../../lib/finance";
import { TIMINGS } from "../../lib/finance/compound";
import {
  calculateInvestment,
  INVESTMENT_RULES,
  type InvestmentInput,
  validateInvestment,
} from "../../lib/finance/investment";
import { defineUrlState, enumField, numberField } from "../../lib/url-state";
import {
  type GrowthFieldSpec,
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

const R = INVESTMENT_RULES;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (max: number, value: number) =>
  numberField({ min: 0, max, default: value, step: 0.001 });
const rate = (max: number, value: number) =>
  numberField({ min: 0, max, default: value, step: 0.001 });

/**
 * Fragment fields. Defaults are an illustration, not a recommendation: the return and inflation
 * fields say so in their hints, and no default is tied to a country.
 */
export const FIELDS = {
  initialAmount: money(R.initialAmount.max, 10_000),
  monthlyContribution: money(R.monthlyContribution.max, 200),
  // 6 decimals: the compound interest page's next-step card passes its effective annual rate.
  annualReturn: numberField({ min: 0, max: R.annualReturn.max, default: 6, step: 0.000001 }),
  years: numberField({ min: 1, max: 100, default: 20, step: 1 }),
  months: numberField({ min: 0, max: 11, default: 0, step: 1 }),
  timing: enumField(TIMINGS, "end"),
  contributionIncrease: rate(R.contributionIncrease.max, 0),
  annualFee: rate(R.annualFee.max, 0),
  inflation: rate(R.inflation.max, 2.5),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key; the shared fields keep the compound interest page's keys. */
export const STATE_KEYS = {
  initialAmount: "d",
  monthlyContribution: "m",
  annualReturn: "r",
  years: "y",
  months: "n",
  timing: "t",
  contributionIncrease: "g",
  annualFee: "e",
  inflation: "i",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The model's input from the fields: empty optional numbers count as 0. */
function toInput(draft: LoanToolDraft): InvestmentInput {
  return {
    initialAmount: required(draft["initialAmount"]),
    monthlyContribution: required(draft["monthlyContribution"]),
    annualReturn: required(draft["annualReturn"]),
    years: required(draft["years"]),
    months: optional(draft["months"]),
    timing: draft["timing"] as InvestmentInput["timing"],
    contributionIncrease: optional(draft["contributionIncrease"]),
    annualFee: optional(draft["annualFee"]),
    inflation: optional(draft["inflation"]),
  };
}

const amount = (key: string, label: UiKey, hint?: UiKey): GrowthFieldSpec => ({
  kind: "number",
  key,
  label,
  ...(hint ? { hint } : {}),
  required: true,
  inputmode: "decimal",
  step: "any",
});

const percent = (
  key: string,
  label: UiKey,
  hint: UiKey,
  max: number,
  isRequired = false,
): GrowthFieldSpec => ({
  kind: "number",
  key,
  label,
  hint,
  required: isRequired,
  inputmode: "decimal",
  max,
  step: "any",
});

const FIELD_SPECS: readonly GrowthFieldSpec[] = [
  amount("initialAmount", "iv.initialAmount"),
  amount("monthlyContribution", "ci.monthlyContribution"),
  percent("annualReturn", "iv.annualReturn", "iv.annualReturn.hint", 100, true),
  {
    kind: "number",
    key: "years",
    label: "ci.years",
    required: true,
    inputmode: "numeric",
    max: 100,
    step: 1,
  },
  { kind: "number", key: "months", label: "ci.months", inputmode: "numeric", max: 11, step: 1 },
  {
    kind: "select",
    key: "timing",
    label: "ci.timing",
    options: [
      { value: "end", label: "ci.timing.end" },
      { value: "start", label: "ci.timing.start" },
    ],
  },
  percent("contributionIncrease", "iv.increase", "iv.increase.hint", 100),
  percent("annualFee", "iv.fee", "iv.fee.hint", 10),
  percent("inflation", "iv.inflation", "iv.inflation.hint", 100),
];

const WHOLE: IssueWording = { range: "gr.error.whole", decimals: "gr.error.whole" };
const WORDING: Partial<Record<keyof InvestmentInput, IssueWording>> = {
  years: WHOLE,
  months: WHOLE,
};

/** The model, run again only when its input changes (not on a locale switch). */
const calculateOnce = lastResult(calculateInvestment);

export const config: GrowthToolConfig = {
  codec,
  fields: FIELD_SPECS,
  evaluate(draft, { locale, format }) {
    const input = toInput(draft);
    const issues = validateInvestment(input);
    if (issues.length > 0) {
      return {
        ok: false,
        errors: new Map(
          issues.map((issue) => [
            issue.key,
            issueText(
              issue,
              issue.key === "timing" ? undefined : R[issue.key],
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
    const items: SummaryItem[] = [
      {
        key: "finalBalance",
        label: label("iv.finalBalance"),
        value: format.money(result.finalBalance),
        note: label("iv.finalBalance.hint"),
        primary: true,
      },
      {
        key: "realFinalBalance",
        label: label("iv.realBalance"),
        value: format.money(result.realFinalBalance),
        note:
          input.inflation > 0
            ? t("iv.realBalance.hint", { percent: format.percent(input.inflation) }, locale)
            : label("iv.realBalance.none"),
      },
      {
        key: "totalContributions",
        label: label("ci.totalContributions"),
        value: format.money(result.totalContributions),
        note: label("iv.totalContributions.hint"),
      },
      {
        key: "totalGrowth",
        label: label("iv.totalGrowth"),
        value: format.money(result.totalGrowth),
        note: label(input.annualFee > 0 ? "iv.totalGrowth.fee" : "iv.totalGrowth.hint"),
      },
    ];
    if (input.annualFee > 0) {
      items.push({
        key: "feeCost",
        label: label("iv.feeCost"),
        value: format.money(result.feeCost),
        note: t("iv.feeCost.hint", { percent: format.percent(input.annualFee) }, locale),
      });
    }
    return {
      ok: true,
      items,
      table: {
        file: "investment-growth.csv",
        caption: "iv.table.caption",
        columns: [
          { key: "year", label: "gr.col.year", kind: "number" },
          { key: "contributions", label: "gr.col.contributions", kind: "money" },
          { key: "growth", label: "gr.col.growth", kind: "money" },
          { key: "balance", label: "gr.col.balance", kind: "money" },
          { key: "realBalance", label: "gr.col.realBalance", kind: "money" },
        ],
        rows: result.yearly.map((row) => ({ ...row })),
      },
    };
  },
};
