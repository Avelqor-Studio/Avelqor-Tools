// Island state of the loan calculator: the fragment schema, the currency choice and the
// mapping from what the fields hold to the engine's input. No DOM, so it is tested in node.
// tool.ts imports STATE_KEYS from here instead of redefining them.
import { type Locale, t } from "../../i18n";
import {
  CURRENCY_CODES,
  type CurrencyCode,
  type Frequency,
  LOAN_NUMBER_RULES,
  type LoanInput,
  type LoanIssue,
  localeCurrency,
  PERIODS_PER_YEAR,
} from "../../lib/finance";
import {
  defineUrlState,
  enumField,
  numberField,
  type StateOf,
  stringField,
} from "../../lib/url-state";

/** Debounce between typing and new results (at most 150 ms). */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the payment. */
export const ANNOUNCE_MS = 1000;

export const FREQUENCIES = Object.keys(PERIODS_PER_YEAR) as Frequency[];

/** Amounts take up to 3 decimals, the most any ISO 4217 minor unit has, so KWD links round-trip. */
const money = (key: "principal" | "extraPayment", value: number) =>
  numberField({
    min: LOAN_NUMBER_RULES[key].min,
    max: LOAN_NUMBER_RULES[key].max,
    default: value,
    step: 0.001,
  });

/** Fragment fields. Defaults are a generic starting loan, not tied to a country. */
export const FIELDS = {
  principal: money("principal", 20_000),
  annualRate: numberField({ min: 0, max: 100, default: 6, step: 0.001 }),
  years: numberField({ min: 0, max: 100, default: 5, step: 1 }),
  months: numberField({ min: 0, max: 11, default: 0, step: 1 }),
  frequency: enumField(FREQUENCIES, "monthly"),
  extraPayment: money("extraPayment", 0),
  // Empty: one payment period after today, so a link never carries a date that has gone stale.
  firstPaymentDate: stringField({ default: "", maxLength: 10 }),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCY_CODES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  principal: "a",
  annualRate: "r",
  years: "y",
  months: "n",
  frequency: "f",
  extraPayment: "x",
  firstPaymentDate: "d",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

export type State = StateOf<typeof FIELDS>;

/** What the fields hold: an empty number field is `null`. */
export type Draft = {
  -readonly [K in keyof State]: State[K] extends number ? number | null : State[K];
};

export const toDraft = (state: State): Draft => ({ ...state });

/**
 * The engine's input. Empty years, months and extra count as 0 (a term of 0 fails validation on
 * the years field); empty required fields fail validation. `firstPaymentDate` is the date the
 * schedule starts from, already resolved from the empty "auto" value.
 */
export function toInput(draft: Draft, currency: string, firstPaymentDate: string): LoanInput {
  return {
    principal: draft.principal ?? Number.NaN,
    annualRate: draft.annualRate ?? Number.NaN,
    termMonths: (draft.years ?? 0) * 12 + (draft.months ?? 0),
    frequency: draft.frequency,
    currency,
    extraPayment: draft.extraPayment ?? 0,
    firstPaymentDate,
  };
}

/** The currency shown: the choice, or the locale's currency for `auto`. */
export const shownCurrency = (choice: State["currency"], locale: string): CurrencyCode =>
  choice === "auto" ? localeCurrency(locale) : choice;

/**
 * The state written to the fragment, from a valid draft. Once any value differs from the
 * defaults the link carries the currency the sender sees, so the recipient sees the same; the
 * default state keeps `auto` and an empty fragment.
 */
export function shareState(draft: Draft, locale: string): State {
  const { defaults } = codec;
  const state = {
    ...draft,
    principal: draft.principal ?? defaults.principal,
    annualRate: draft.annualRate ?? defaults.annualRate,
    years: draft.years ?? 0,
    months: draft.months ?? 0,
    extraPayment: draft.extraPayment ?? 0,
  };
  const allDefault = (Object.keys(defaults) as (keyof State)[]).every(
    (key) => key === "currency" || state[key] === defaults[key],
  );
  return {
    ...state,
    currency:
      draft.currency === "auto" && allDefault ? "auto" : shownCurrency(draft.currency, locale),
  };
}

/** The field an engine issue is shown on: the term is two fields, reported on the years one. */
export function issueField(issue: LoanIssue): keyof Draft {
  return issue.key === "termMonths" ? "years" : issue.key;
}

/** The inline error for an engine issue; `format` writes min and max. */
export function issueMessage(
  issue: LoanIssue,
  locale: Locale,
  format: (value: number) => string,
): string {
  if (issue.code === "choice") return t("ln.error.choice", {}, locale);
  if (issue.code === "number") return t("ln.error.number", {}, locale);
  if (issue.code === "date") return t("ln.error.date", {}, locale);
  if (issue.key === "termMonths") return t("ln.error.term", {}, locale);
  const key = issue.key as keyof typeof LOAN_NUMBER_RULES;
  const { min, max, decimals } = LOAN_NUMBER_RULES[key];
  if (issue.code === "decimals") return t("ln.error.decimals", { decimals: decimals ?? 0 }, locale);
  return t("ln.error.range", { min: format(min), max: format(max) }, locale);
}
