// Dividend calculator state: the fragment schema, the fields, and the mapping from the fields to
// the dividend model and its results. The island is the shared growth shell
// (src/tools/compound-interest/GrowthTool.svelte). No DOM, so it is tested in node.
import "../../i18n/dividend";
import { t, type UiKey } from "../../i18n";
import { CURRENCY_CODES } from "../../lib/finance";
import { fromMinor, toMinor } from "../../lib/finance/currency";
import {
  calculateDividend,
  DIVIDEND_RULES,
  type DividendInput,
  FREQUENCIES,
  validateDividend,
  YIELD_RULE,
} from "../../lib/finance/dividend";
import { type FinanceIssue, type NumberRule, numberIssue } from "../../lib/finance/rules";
import { defineUrlState, enumField, numberField } from "../../lib/url-state";
import {
  choice,
  type GrowthDraft,
  type GrowthFieldSpec,
  type GrowthToolConfig,
  lastResult,
} from "../compound-interest/growth-tool";
import {
  type IssueWording,
  issueText,
  optional,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";

const R = DIVIDEND_RULES;
const SOURCES = ["yield", "price"] as const;
const FREQUENCY_VALUES = Object.keys(FREQUENCIES) as (keyof typeof FREQUENCIES)[];
const REINVEST = ["yes", "no"] as const;

/**
 * A share price and a dividend per share: amounts, from above 0 for the price; 3 decimals, as the
 * link keeps.
 */
const PRICE_RULE: NumberRule = { min: 0, max: 1_000_000_000, decimals: 3 };

/** Amounts and rates take up to 3 decimals, the most any ISO 4217 minor unit has. */
const number = (min: number, max: number, value: number) =>
  numberField({ min, max, default: value, step: 0.001 });

/**
 * Fragment fields. Defaults are an illustration, not a recommendation: the yield and growth
 * fields say so in their hints, and no default is tied to a country. A share price of 50 with a
 * dividend of 2 is the same 4 % as the yield.
 */
export const FIELDS = {
  source: enumField(SOURCES, "yield"),
  initialAmount: number(0, R.initialAmount.max, 10_000),
  monthlyContribution: number(0, R.monthlyContribution.max, 100),
  dividendYield: number(0, YIELD_RULE.max, 4),
  sharePrice: number(0, PRICE_RULE.max, 50),
  dividendPerShare: number(0, PRICE_RULE.max, 2),
  dividendGrowth: number(R.dividendGrowth.min, R.dividendGrowth.max, 5),
  priceGrowth: number(R.priceGrowth.min, R.priceGrowth.max, 4),
  years: numberField({ min: 1, max: 100, default: 10, step: 1 }),
  frequency: enumField(FREQUENCY_VALUES, "quarterly"),
  reinvest: enumField(REINVEST, "yes"),
  dividendTax: number(0, R.dividendTax.max, 0),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key; the shared fields keep the investment calculator's keys. */
export const STATE_KEYS = {
  source: "s",
  initialAmount: "d",
  monthlyContribution: "m",
  dividendYield: "p",
  sharePrice: "q",
  dividendPerShare: "k",
  dividendGrowth: "g",
  priceGrowth: "a",
  years: "y",
  frequency: "f",
  reinvest: "r",
  dividendTax: "x",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

const byPrice = (draft: GrowthDraft) => choice(draft["source"]) === "price";

type PageKey = keyof DividendInput | "sharePrice" | "dividendPerShare";

/** The yield the draft gives, with the issues of the fields it comes from. */
function yieldOf(draft: GrowthDraft): {
  readonly value: number;
  readonly issues: FinanceIssue<PageKey>[];
} {
  if (!byPrice(draft)) {
    const value = required(draft["dividendYield"]);
    const code = numberIssue(value, YIELD_RULE);
    return { value, issues: code ? [{ key: "dividendYield", code }] : [] };
  }
  const price = required(draft["sharePrice"]);
  const dividend = required(draft["dividendPerShare"]);
  const issues: FinanceIssue<PageKey>[] = [];
  const priceCode = numberIssue(price, PRICE_RULE) ?? (price === 0 ? "zero" : undefined);
  if (priceCode) issues.push({ key: "sharePrice", code: priceCode });
  const dividendCode = numberIssue(dividend, PRICE_RULE);
  if (dividendCode) issues.push({ key: "dividendPerShare", code: dividendCode });
  else if (!priceCode && dividend > price) {
    issues.push({ key: "dividendPerShare", code: "exceeds" });
  }
  return { value: issues.length > 0 ? 0 : (dividend / price) * 100, issues };
}

/** The model's input from the fields: empty optional numbers count as 0. */
export function toInput(draft: GrowthDraft, dividendYield: number): DividendInput {
  return {
    initialAmount: required(draft["initialAmount"]),
    monthlyContribution: optional(draft["monthlyContribution"]),
    dividendYield,
    dividendGrowth: optional(draft["dividendGrowth"]),
    priceGrowth: optional(draft["priceGrowth"]),
    years: required(draft["years"]),
    frequency: choice(draft["frequency"]) as DividendInput["frequency"],
    reinvest: choice(draft["reinvest"]) !== "no",
    dividendTax: optional(draft["dividendTax"]),
  };
}

const amount = (
  key: string,
  label: UiKey,
  options: Partial<Pick<GrowthFieldSpec, "hint" | "shown">> & { readonly required?: boolean } = {},
): GrowthFieldSpec => ({
  kind: "number",
  key,
  label,
  ...options,
  required: options.required ?? true,
  inputmode: "decimal",
  step: "any",
});

const percent = (
  key: string,
  label: UiKey,
  hint: UiKey,
  max: number,
  options: {
    readonly required?: boolean;
    readonly shown?: (draft: GrowthDraft) => boolean;
    /** The lowest value when it is below 0: no decimal keypad then, which has no minus sign. */
    readonly min?: number;
  } = {},
): GrowthFieldSpec => ({
  kind: "number",
  key,
  label,
  hint,
  required: options.required ?? false,
  ...(options.shown ? { shown: options.shown } : {}),
  ...(options.min === undefined ? { inputmode: "decimal" as const } : { min: options.min }),
  max,
  step: "any",
});

const FIELD_SPECS: readonly GrowthFieldSpec[] = [
  amount("initialAmount", "iv.initialAmount"),
  amount("monthlyContribution", "ci.monthlyContribution", { required: false }),
  {
    kind: "radio",
    key: "source",
    label: "dv.source",
    options: [
      { value: "yield", label: "dv.source.yield" },
      { value: "price", label: "dv.source.price" },
    ],
  },
  percent("dividendYield", "dv.yield", "dv.yield.hint", YIELD_RULE.max, {
    required: true,
    shown: (draft) => !byPrice(draft),
  }),
  amount("sharePrice", "dv.price", { hint: "dv.price.hint", shown: byPrice }),
  amount("dividendPerShare", "dv.dividend", { hint: "dv.dividend.hint", shown: byPrice }),
  {
    kind: "select",
    key: "frequency",
    label: "dv.frequency",
    options: FREQUENCY_VALUES.map((value) => ({
      value,
      label: `dv.frequency.${value}` as UiKey,
    })),
  },
  percent("dividendGrowth", "dv.dividendGrowth", "dv.dividendGrowth.hint", R.dividendGrowth.max, {
    min: R.dividendGrowth.min,
  }),
  percent("priceGrowth", "dv.priceGrowth", "dv.priceGrowth.hint", R.priceGrowth.max, {
    min: R.priceGrowth.min,
  }),
  {
    kind: "number",
    key: "years",
    label: "ci.years",
    required: true,
    inputmode: "numeric",
    max: 100,
    step: 1,
  },
  {
    kind: "radio",
    key: "reinvest",
    label: "dv.reinvest",
    options: [
      { value: "yes", label: "dv.reinvest.yes" },
      { value: "no", label: "dv.reinvest.no" },
    ],
  },
  percent("dividendTax", "dv.tax", "dv.tax.hint", R.dividendTax.max),
];

const WHOLE: IssueWording = { range: "gr.error.whole", decimals: "gr.error.whole" };
const WORDING: Partial<Record<PageKey, IssueWording>> = {
  years: { ...WHOLE, total: "dv.error.total" },
  sharePrice: { zero: "dv.error.price" },
  dividendPerShare: { exceeds: "dv.error.dividend" },
};
const RULES: Partial<Record<PageKey, NumberRule>> = {
  ...R,
  dividendYield: YIELD_RULE,
  sharePrice: PRICE_RULE,
  dividendPerShare: PRICE_RULE,
};

/** The model, run again only when its input changes (not on a locale switch). */
const calculateOnce = lastResult(calculateDividend);

export const config: GrowthToolConfig = {
  codec,
  fields: FIELD_SPECS,
  evaluate(draft, { currency, locale, format }) {
    const source = yieldOf(draft);
    const input = toInput(draft, source.value);
    // The yield's own issues come from the fields it is typed or worked out in.
    const issues: FinanceIssue<PageKey>[] = [
      ...validateDividend(input).filter((issue) => issue.key !== "dividendYield"),
      ...source.issues,
    ];
    if (issues.length > 0) {
      return {
        ok: false,
        errors: new Map(
          issues.map((issue) => [
            issue.key,
            issueText(issue, RULES[issue.key], locale, format.number, WORDING[issue.key]),
          ]),
        ),
      };
    }
    const result = calculateOnce(input);
    const label = (key: UiKey) => t(key, {}, locale);
    const years = t(input.years === 1 ? "gr.year" : "gr.years", { count: input.years }, locale);
    const taxed = input.dividendTax > 0;
    const items: SummaryItem[] = [
      {
        key: "finalValue",
        label: label("dv.result.value"),
        value: format.money(result.finalValue),
        note: input.reinvest
          ? t("dv.note.value.reinvest", { years }, locale)
          : t("dv.note.value.cash", { years, cash: format.money(result.cashDividends) }, locale),
        primary: true,
      },
      {
        key: "finalYearDividends",
        label: label("dv.result.income"),
        value: format.money(result.finalYearDividends),
        note: t(
          taxed ? "dv.note.income.tax" : "dv.note.income",
          { amount: format.money(result.finalYearDividends / 12) },
          locale,
        ),
      },
      {
        key: "totalDividends",
        label: label("dv.result.total"),
        value: format.money(result.totalDividends),
        note: taxed
          ? t("dv.note.total.tax", { tax: format.money(result.totalTax) }, locale)
          : label("dv.note.total"),
      },
      {
        key: "totalInvested",
        label: label("ci.totalContributions"),
        value: format.money(result.totalInvested),
        note: label("iv.totalContributions.hint"),
      },
    ];
    if (byPrice(draft)) {
      items.push({
        key: "dividendYield",
        label: label("dv.result.yield"),
        value: format.percent(input.dividendYield),
        note: t(
          "dv.note.yield",
          {
            dividend: format.money(required(draft["dividendPerShare"])),
            price: format.money(required(draft["sharePrice"])),
          },
          locale,
        ),
      });
    }
    items.push(
      {
        key: "yieldOnCost",
        label: label("dv.result.yieldOnCost"),
        value: format.percent(result.yieldOnCost),
        note: label("dv.note.yieldOnCost"),
      },
      {
        key: "reinvestDifference",
        label: label("dv.result.compare"),
        // From the two values as shown, so subtracting them by hand gives the same last digit.
        value: format.money(
          fromMinor(
            toMinor(result.reinvestedValue, currency) - toMinor(result.cashValue, currency),
            currency,
          ),
        ),
        note: label("dv.note.compare"),
      },
    );
    return {
      ok: true,
      items,
      table: {
        file: "dividend-plan.csv",
        caption: "dv.table.caption",
        columns: [
          { key: "year", label: "gr.col.year", kind: "number" },
          { key: "contributions", label: "gr.col.paidIn", kind: "money" },
          { key: "dividends", label: "dv.col.dividends", kind: "money" },
          { key: "value", label: "dv.col.value", kind: "money" },
        ],
        rows: result.yearly.map((row) => ({ ...row })),
      },
    };
  },
};
