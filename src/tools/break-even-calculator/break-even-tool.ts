// The break-even page's state: the fragment schema, the fields and the mapping
// from the fields to the break-even model (src/lib/finance/break-even.ts) and its results. The
// island is the amounts shell (AmountsTool.svelte). No DOM, so it is tested in node.
import "../../i18n/break-even";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  amountRule,
  type BreakEvenInput,
  type BreakEvenIssue,
  type BreakEvenResult,
  calculateBreakEven,
  MAX_AMOUNT,
  validateBreakEven,
} from "../../lib/finance/break-even";
import { CURRENCY_CODES } from "../../lib/finance/currency";
import { enumField, numberField } from "../../lib/url-state";
import {
  type IssueWording,
  issueText,
  optional,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";
import {
  everyInputCodec,
  lastResult,
  type ShellConfig,
  type ShellDraft,
  type ShellFieldSpec,
  type ShellFormats,
} from "./amounts-tool";

/** The page's defaults: its worked example, generic amounts tied to no country. */
export const DEFAULTS = { fixedCosts: 5000, price: 25, variableCost: 15, targetProfit: 0 } as const;

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (value: number) =>
  numberField({ min: 0, max: MAX_AMOUNT, default: value, step: 0.001 });

const FIELDS = {
  fixedCosts: money(DEFAULTS.fixedCosts),
  price: money(DEFAULTS.price),
  variableCost: money(DEFAULTS.variableCost),
  targetProfit: money(DEFAULTS.targetProfit),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  fixedCosts: "f",
  price: "p",
  variableCost: "u",
  targetProfit: "t",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

/** Links carry every input; the target profit only when one is set. */
export const codec = everyInputCodec(FIELDS, STATE_KEYS, ["targetProfit"]);

type AmountKey = keyof typeof DEFAULTS;

const SPECS: readonly (readonly [AmountKey, UiKey, UiKey])[] = [
  ["fixedCosts", "be.fixed", "be.fixed.hint"],
  ["price", "be.price", "be.price.hint"],
  ["variableCost", "be.variable", "be.variable.hint"],
  ["targetProfit", "be.target", "be.target.hint"],
];

const FIELD_SPECS: readonly ShellFieldSpec[] = SPECS.map(([key, label, hint]) => ({
  key,
  label,
  hint,
  min: 0,
  max: MAX_AMOUNT,
  inputmode: "decimal",
  ...(key === "targetProfit" ? { optional: true } : {}),
  // Every hint keeps two lines: in the desktop grid the input boxes of a row then line up
  // whatever each hint's length, and a hint near a line break (Fixed costs fills 99.5% of its
  // line at 1280 px) can't wrap one line more in the fallback face and shift the page when the
  // web font arrives (font-swap CLS on CI).
  hintLines: 2,
}));

/** The model's input from the fields: the target profit is optional (empty is 0). */
function toInput(draft: ShellDraft, currency: string): BreakEvenInput {
  return {
    fixedCosts: required(draft["fixedCosts"]),
    price: required(draft["price"]),
    variableCost: required(draft["variableCost"]),
    targetProfit: optional(draft["targetProfit"]),
    currency,
  };
}

/** The inline error for an issue. */
function errorText(issue: BreakEvenIssue, currency: string, locale: Locale, format: ShellFormats) {
  if (issue.code === "total") return t("be.error.total", {}, locale);
  const rule = amountRule(currency);
  // A currency without a minor unit (JPY) takes whole amounts only.
  const wording: IssueWording = rule.decimals === 0 ? { decimals: "gr.error.whole" } : {};
  return issueText(issue, rule, locale, format.number, wording);
}

/** The result items, the headline first. */
function items(
  input: BreakEvenInput,
  result: BreakEvenResult,
  locale: Locale,
  format: ShellFormats,
): SummaryItem[] {
  const list: SummaryItem[] = [];
  const target = input.targetProfit > 0;
  if (result.kind === "units") {
    list.push(
      {
        key: "units",
        label: t(target ? "be.result.unitsTarget" : "be.result.units", {}, locale),
        value: format.number(result.units),
        note: t("be.note.units", {}, locale),
        primary: true,
      },
      {
        key: "sales",
        label: t(target ? "be.result.salesTarget" : "be.result.sales", {}, locale),
        value: format.money(result.sales),
        note: t("be.note.sales", {}, locale),
      },
    );
  }
  list.push(
    {
      key: "contribution",
      label: t("be.result.contribution", {}, locale),
      value: format.money(result.contribution),
      note: t("be.note.contribution", {}, locale),
    },
    result.ratio === null
      ? {
          key: "ratio",
          label: t("be.result.ratio", {}, locale),
          value: t("be.undefined", {}, locale),
          note: t("be.note.noRatio", {}, locale),
        }
      : {
          key: "ratio",
          label: t("be.result.ratio", {}, locale),
          value: format.percent(result.ratio),
          note: t("be.note.ratio", {}, locale),
        },
  );
  return list;
}

/** The sentence above the figures: no break-even, or nothing to cover. */
function message(result: BreakEvenResult, locale: Locale): string | undefined {
  if (result.kind === "none") {
    return t(result.contribution === 0 ? "be.message.equal" : "be.message.below", {}, locale);
  }
  return result.units === 0 ? t("be.message.nothing", {}, locale) : undefined;
}

/** The shell's config for the page. */
export function breakEvenConfig(): ShellConfig {
  const calculate = lastResult(calculateBreakEven);
  return {
    codec,
    fields: FIELD_SPECS,
    evaluate(draft, { currency, locale, format }) {
      const input = toInput(draft, currency);
      const issues = validateBreakEven(input);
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
      return {
        ok: true,
        items: items(input, result, locale, format),
        ...(text ? { message: text } : {}),
      };
    },
  };
}
