// Island state of compound-interest: the fragment schema, the currency choice and the
// mapping from what the fields hold to logic.ts input. No DOM, so it is tested in node.
// tool.ts imports FIELDS and STATE_KEYS from here instead of redefining them.
import { type Locale, t } from "../../i18n";
import { localeCurrency } from "../../lib/finance";
import { monthlyRate } from "../../lib/finance/compound";
import { defineUrlState, enumField, numberField, type StateOf } from "../../lib/url-state";
import type { NextStep } from "../types";
import {
  COMPOUNDING,
  type Compounding,
  type Input,
  type Issue,
  NUMBER_RULES,
  TIMINGS,
} from "./logic";

/** Debounce between typing and new results (at most 150 ms). */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the final balance. */
export const ANNOUNCE_MS = 1000;

/**
 * Offered currencies: formatting only, no conversion. Fixed, so links decode anywhere.
 * SAR, EGP and AED are appended for the Arabic page: a link holds the code
 * itself, so every older link decodes as before.
 */
export const CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "CHF",
  "CAD",
  "AUD",
  "CNY",
  "INR",
  "BRL",
  "MXN",
  "SEK",
  "NOK",
  "PLN",
  "TRY",
  "SAR",
  "EGP",
  "AED",
] as const;

type Currency = (typeof CURRENCIES)[number];

/** The currency of the locale's region when it is offered, else USD. `de` → DE → EUR. */
export function defaultCurrency(locale: string): Currency {
  const code: string = localeCurrency(locale);
  return (CURRENCIES as readonly string[]).includes(code) ? (code as Currency) : "USD";
}

const money = (key: "initialDeposit" | "monthlyContribution", value: number) =>
  numberField({ ...NUMBER_RULES[key], default: value, step: 0.01 });
const ranged = (
  key: "annualRate" | "years" | "months" | "contributionIncrease",
  value: number,
  step: number,
) => numberField({ min: NUMBER_RULES[key].min, max: NUMBER_RULES[key].max, default: value, step });

/** Fragment fields. Defaults: 10,000 plus 100 a month at 5 % monthly for 10 years. */
export const FIELDS = {
  initialDeposit: money("initialDeposit", 10_000),
  monthlyContribution: money("monthlyContribution", 100),
  annualRate: ranged("annualRate", 5, 0.001),
  compounding: enumField(Object.keys(COMPOUNDING) as Compounding[], "monthly"),
  years: ranged("years", 10, 1),
  months: ranged("months", 0, 1),
  timing: enumField(TIMINGS, "end"),
  contributionIncrease: ranged("contributionIncrease", 0, 0.001),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...CURRENCIES], "auto"),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  initialDeposit: "d",
  monthlyContribution: "m",
  annualRate: "r",
  compounding: "f",
  years: "y",
  months: "n",
  timing: "t",
  contributionIncrease: "g",
  currency: "c",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

type State = StateOf<typeof FIELDS>;

/** What the fields hold: an empty number field is `null`. */
export type Draft = {
  -readonly [K in keyof State]: State[K] extends number ? number | null : State[K];
};

export const toDraft = (state: State): Draft => ({ ...state });

/** Empty optional fields (months, increase) count as 0; empty required ones fail validation. */
export function toInput(draft: Draft): Input {
  return {
    initialDeposit: draft.initialDeposit ?? Number.NaN,
    monthlyContribution: draft.monthlyContribution ?? Number.NaN,
    annualRate: draft.annualRate ?? Number.NaN,
    compounding: draft.compounding,
    years: draft.years ?? Number.NaN,
    months: draft.months ?? 0,
    timing: draft.timing,
    contributionIncrease: draft.contributionIncrease ?? 0,
  };
}

/** The currency shown: the choice, or the locale's currency for `auto`. */
export const shownCurrency = (choice: State["currency"], locale: string): Currency =>
  choice === "auto" ? defaultCurrency(locale) : choice;

/**
 * The state written to the fragment and published for the next-step card, from valid input.
 * Once any value differs from the defaults the link carries the currency the sender sees, so
 * the recipient sees the same; the default state keeps `auto` and an empty fragment.
 */
export function shareState(input: Input, choice: State["currency"], locale: string): State {
  const { defaults } = codec;
  const allDefault = (Object.keys(input) as (keyof Input)[]).every(
    (key) => input[key] === defaults[key],
  );
  return {
    ...input,
    currency: choice === "auto" && allDefault ? "auto" : shownCurrency(choice, locale),
  };
}

/** The inline error for an issue from logic.ts validate(); `format` writes min and max. */
export function issueMessage(issue: Issue, locale: Locale, format: (value: number) => string) {
  if (issue.code === "choice") return t("ci.error.choice", {}, locale);
  if (issue.code === "number") return t("ci.error.number", {}, locale);
  const { min, max, decimals } = NUMBER_RULES[issue.key as keyof typeof NUMBER_RULES];
  if (issue.code === "decimals") {
    return decimals === 0
      ? t("ci.error.whole", {}, locale)
      : t("ci.error.decimals", { decimals: decimals ?? 0 }, locale);
  }
  return t("ci.error.range", { min: format(min), max: format(max) }, locale);
}

/**
 * The next-step card's fragment for the investment calculator (its fragment keys): the
 * same amounts, length, timing, increase and currency, and the rate as the effective annual
 * return it amounts to (6 decimals, so both pages agree to the cent), since the investment page
 * takes an effective annual return and has no compounding choice. A rate above the investment
 * page's 100 % and a value missing from the state are left out.
 */
export function investmentParams(state: Readonly<Record<string, unknown>>): Record<string, string> {
  const params: Record<string, string> = {};
  const put = (key: string, value: unknown) => {
    if (typeof value === "number" && Number.isFinite(value)) params[key] = String(value);
    else if (typeof value === "string" && value !== "") params[key] = value;
  };
  put("d", state["initialDeposit"]);
  put("m", state["monthlyContribution"]);
  const rate = state["annualRate"];
  const compounding = state["compounding"];
  if (typeof rate === "number" && typeof compounding === "string" && compounding in COMPOUNDING) {
    const effective = Math.expm1(12 * Math.log1p(monthlyRate(rate, compounding as Compounding)));
    // 6 decimals of a percent keep the investment page's result equal to the cent. Above its
    // 100 % (100 % compounded daily is 171.8 % effective) the rate is left out of the link, so
    // the page keeps its own default instead of a silently capped rate.
    const percent = Math.round(effective * 1e8) / 1e6;
    if (percent <= 100) put("r", percent);
  }
  put("y", state["years"]);
  put("n", state["months"]);
  put("t", state["timing"]);
  put("g", state["contributionIncrease"]);
  put("c", state["currency"]);
  return params;
}

/**
 * What the island publishes for the next-step card: the step to the investment
 * calculator and the fields a link must drop (none). tool.ts declares these same objects, so the
 * island does not import tool.ts and its client chunk carries none of the page's metadata.
 */
export const NEXT_STEP: NextStep = { to: "investment-calculator", map: investmentParams };
export const SENSITIVE_KEYS: readonly string[] = [];
