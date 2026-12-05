// The inflation calculator's state and results: the fragment schema, the month
// and year choices, and the mapping from the fields to the model (src/lib/finance/inflation.ts).
// No DOM, so it is tested in node. The index values come from the CPI dataset, which the island
// loads with loadCpiDataset() after hydration; until then only the default months' values, which
// the page passes in (island-data.ts), so the server render shows the default result.
import "../../i18n/inflation";
import { isPeriod, monthIndex } from "../../data/cpi/schema";
import { contentFormatters, type Locale, t } from "../../i18n";
import { currencyName } from "../../lib/finance/currency";
import {
  amountRule,
  calculateInflation,
  INFLATION_CURRENCIES,
  type InflationCurrency,
  type InflationInput,
  type InflationIssue,
  isInflationCurrency,
  MAX_AMOUNT,
  periodIssue,
  type SeriesSpan,
  validateInflation,
} from "../../lib/finance/inflation";
import { localeCurrency } from "../../lib/finance/locale-currency";
import { defineUrlState, enumField, numberField, stringField } from "../../lib/url-state";
import {
  type DraftValue,
  issueText,
  type LoanToolDraft,
  required,
  type SummaryItem,
} from "../loan-calculator/loan-tool";

export type InflationDraft = LoanToolDraft;

/** Debounce between typing and new results, as on the other finance pages. */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the headline figure. */
export const ANNOUNCE_MS = 1000;

/** The defaults, which are the page's worked example (`example` in its en.md; a test checks). */
export const DEFAULTS = { amount: 100, from: "2000-01", to: "2026-10" } as const;

/** One series as the island gets it from the page: its months, gaps and credit line. */
export interface IslandSeries extends SeriesSpan {
  /** The agency's note for each gap month. */
  readonly gapNotes: Readonly<Record<string, string>>;
  /** The credit line from the dataset (`source.attribution`). */
  readonly attribution: string;
  /** The index values of the default months, so the default result needs no download. */
  readonly seed: Readonly<Record<string, number>>;
}

export type IslandData = Readonly<Record<InflationCurrency, IslandSeries>>;

/** Fragment fields. Months are text: a month the series has no value for is kept and reported. */
export const FIELDS = {
  amount: numberField({ min: 0, max: MAX_AMOUNT, default: DEFAULTS.amount, step: 0.001 }),
  // `auto`: the visitor's locale picks the currency.
  currency: enumField(["auto", ...INFLATION_CURRENCIES], "auto"),
  from: stringField({ maxLength: 7, default: DEFAULTS.from }),
  to: stringField({ maxLength: 7, default: DEFAULTS.to }),
};

/** State field → fragment key. */
export const STATE_KEYS = {
  amount: "a",
  currency: "c",
  from: "f",
  to: "t",
} as const satisfies Record<keyof typeof FIELDS, string>;

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** Writes every valid month: no month string is empty, so `f` and `t` are never left out. */
const monthsCodec = defineUrlState(
  {
    ...FIELDS,
    from: stringField({ maxLength: 7, default: "" }),
    to: stringField({ maxLength: 7, default: "" }),
  },
  { stateKeys: STATE_KEYS, sensitiveKeys: [] },
);

/**
 * The codec the island writes the fragment with: a link always carries both months, so it keeps
 * its result when the default To month moves in a yearly CPI refresh. The default state
 * is still an empty fragment; reading (`codec.decode`) is unchanged, so an old link without `t`
 * opens on DEFAULTS.to.
 */
export const shareCodec: typeof codec = {
  ...codec,
  encode: (state, options) =>
    codec.encode(state, options) === "" ? "" : monthsCodec.encode(state, options),
};

/**
 * A decoded fragment with every month in "YYYY-MM" form: a malformed one is replaced with its
 * default and reported, like any unreadable value. A well-formed month outside the series or in a
 * gap is kept, so the page can say why it has no result.
 */
export function decodeState(hash: string): { state: InflationDraft; replaced: boolean } {
  const { state, issues } = codec.decode(hash);
  const draft: InflationDraft = { ...state };
  let replaced = issues.length > 0;
  for (const key of ["from", "to"] as const) {
    if (!isPeriod(draft[key])) {
      draft[key] = DEFAULTS[key];
      replaced = true;
    }
  }
  return { state: draft, replaced };
}

/** The currency of the visitor's locale when it has an index here, USD otherwise. */
export function defaultCurrency(locale: string): InflationCurrency {
  const code = localeCurrency(locale);
  return isInflationCurrency(code) ? code : "USD";
}

/** The currency shown: the choice, or the locale's for `auto`. */
export const shownCurrency = (choice: DraftValue | undefined, locale: string): InflationCurrency =>
  isInflationCurrency(choice) ? choice : defaultCurrency(locale);

const text = (value: DraftValue | undefined): string => (typeof value === "string" ? value : "");

// --- Months --------------------------------------------------------------------------------------

const monthFormats = new Map<string, Intl.DateTimeFormat>();

/** A formatter in the page locale: month names are copy, so they follow the page language. */
function monthFormat(locale: Locale, withYear: boolean): Intl.DateTimeFormat {
  const key = `${locale}|${withYear}`;
  let format = monthFormats.get(key);
  if (!format) {
    format = contentFormatters(locale).date({
      month: "long",
      ...(withYear ? { year: "numeric" } : {}),
      timeZone: "UTC",
    });
    monthFormats.set(key, format);
  }
  return format;
}

const utcMonth = (period: string) => {
  const index = monthIndex(period);
  return new Date(Date.UTC(Math.floor(index / 12), index % 12, 1));
};

/** "October 2026" for "2026-10", in the page locale. */
export const monthName = (period: string, locale: Locale): string =>
  monthFormat(locale, true).format(utcMonth(period));

export interface Choice {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

/** "01" … "12". */
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));

/** The year and month of a "YYYY-MM" draft value. */
export function periodParts(value: DraftValue | undefined): { year: string; month: string } {
  const period = text(value);
  return isPeriod(period)
    ? { year: period.slice(0, 4), month: period.slice(5, 7) }
    : { year: "", month: "" };
}

/**
 * The year choices: every year of the series, plus the chosen year when it is outside the series
 * (disabled), so the field always shows what the state holds.
 */
export function yearChoices(series: SeriesSpan, chosen: string): Choice[] {
  const first = Number(series.firstPeriod.slice(0, 4));
  const last = Number(series.lastPeriod.slice(0, 4));
  const years: Choice[] = [];
  for (let year = last; year >= first; year -= 1)
    years.push({ value: String(year), label: String(year) });
  const outside = chosen !== "" && (Number(chosen) < first || Number(chosen) > last);
  if (outside) {
    years.push({ value: chosen, label: chosen, disabled: true });
    years.sort((a, b) => Number(b.value) - Number(a.value));
  }
  return years;
}

/** The month choices of a year: a month outside the series or without a value is disabled. */
export function monthChoices(series: SeriesSpan, year: string, locale: Locale): Choice[] {
  const names = monthFormat(locale, false);
  return MONTHS.map((month, index) => {
    const period = `${year.padStart(4, "0")}-${month}`;
    const label = names.format(new Date(Date.UTC(2000, index, 1)));
    return periodIssue(series, period) === undefined
      ? { value: month, label }
      : { value: month, label, disabled: true };
  });
}

// --- Results -------------------------------------------------------------------------------------

/** Formatting for the results, in the island's locale and currency. */
export interface InflationFormats {
  /** In the currency, with its ISO 4217 minor unit. */
  readonly money: (value: number) => string;
  /** Percent units with CHANGE_DECIMALS and a sign: "+99.95%", "-6.80%". */
  readonly change: (value: number) => string;
  /** Percent units with CHANGE_DECIMALS, signed only below zero. */
  readonly percent: (value: number) => string;
  readonly number: (value: number) => string;
}

/** Index values by currency and month: the dataset once loaded, else the page's seed. */
type IndexLookup = (currency: InflationCurrency, period: string) => number | undefined;

export interface InflationContext {
  readonly currency: InflationCurrency;
  readonly locale: Locale;
  readonly format: InflationFormats;
  readonly data: IslandData;
  readonly lookup: IndexLookup;
}

export type InflationOutcome =
  | { readonly kind: "invalid"; readonly errors: ReadonlyMap<string, string> }
  /** Valid, but a month's index value has not loaded yet (or failed to). */
  | { readonly kind: "pending" }
  | {
      readonly kind: "ok";
      /** The sentence above the figures. */
      readonly message: string;
      readonly items: readonly SummaryItem[];
    };

/** The first month of the euro (Council Regulation (EC) No 974/98). */
const EURO_START = "1999-01";
/**
 * The launch of the UK CPI; ONS figures for 1988 to 1995 are historical estimates (ONS, Consumer
 * Prices Indices Technical Manual, 2019).
 */
const UK_CPI_START = "1996-01";

/** True when either valid month of a `code` result is before `start`. */
function reachesBefore(
  code: InflationCurrency,
  start: string,
  currency: InflationCurrency,
  draft: InflationDraft,
): boolean {
  if (currency !== code) return false;
  return ["from", "to"].some((key) => {
    const period = text(draft[key]);
    return isPeriod(period) && monthIndex(period) < monthIndex(start);
  });
}

/** True when a EUR result reaches before the euro existed: the result is index-based only. */
export const beforeEuro = (currency: InflationCurrency, draft: InflationDraft): boolean =>
  reachesBefore("EUR", EURO_START, currency, draft);

/** True when a GBP result reaches before the UK CPI started: earlier months are ONS estimates. */
export const beforeUkCpi = (currency: InflationCurrency, draft: InflationDraft): boolean =>
  reachesBefore("GBP", UK_CPI_START, currency, draft);

function errorText(
  issue: InflationIssue,
  input: InflationInput,
  series: IslandSeries,
  locale: Locale,
  format: InflationFormats,
): string {
  const currency = input.currency as InflationCurrency;
  if (issue.key === "amount") {
    const rule = amountRule(currency);
    return issueText(issue, rule, locale, format.number, { range: "in.error.amount" });
  }
  if (issue.key === "from" || issue.key === "to") {
    const period = input[issue.key];
    if (issue.code === "gap") {
      const note = series.gapNotes[period] ?? "";
      return t("in.error.gap", { month: monthName(period, locale), note }, locale);
    }
    if (issue.code === "range") {
      return t(
        "in.error.range",
        {
          currency,
          first: monthName(series.firstPeriod, locale),
          last: monthName(series.lastPeriod, locale),
        },
        locale,
      );
    }
  }
  return issueText(issue, undefined, locale, format.number);
}

/** Validates the draft and, when it is valid and both index values are at hand, the results. */
export function evaluate(draft: InflationDraft, context: InflationContext): InflationOutcome {
  const { currency, locale, format, data, lookup } = context;
  const series = data[currency];
  const input: InflationInput = {
    amount: required(draft["amount"]),
    currency,
    from: text(draft["from"]),
    to: text(draft["to"]),
  };
  const issues = validateInflation(input, data);
  if (issues.length > 0) {
    return {
      kind: "invalid",
      errors: new Map(
        issues.map((issue) => [issue.key, errorText(issue, input, series, locale, format)]),
      ),
    };
  }
  const from = lookup(currency, input.from);
  const to = lookup(currency, input.to);
  if (from === undefined || to === undefined) return { kind: "pending" };
  const result = calculateInflation(input, { from, to });
  const fromName = monthName(input.from, locale);
  const toName = monthName(input.to, locale);
  const [earlier, later] = result.months < 0 ? [toName, fromName] : [fromName, toName];
  const items: SummaryItem[] = [
    {
      key: "value",
      label: t("in.result.value", { month: toName }, locale),
      value: format.money(result.value),
      primary: true,
    },
    {
      key: "change",
      label: t("in.result.change", {}, locale),
      value: format.change(result.change),
      note: t("in.note.change", { from: fromName, to: toName }, locale),
    },
  ];
  if (result.annual !== null) {
    items.push({
      key: "annual",
      label: t("in.result.annual", {}, locale),
      value: format.percent(result.annual),
      note: t("in.note.annual", { from: earlier, to: later }, locale),
    });
  }
  return {
    kind: "ok",
    message: t(
      "in.message",
      {
        amount: format.money(result.amount),
        from: fromName,
        value: format.money(result.value),
        to: toName,
      },
      locale,
    ),
    items,
  };
}

/** The currency selector's three options, by name. */
export function currencyOptions(locale: Locale): Choice[] {
  return INFLATION_CURRENCIES.map((code) => ({
    value: code,
    label: t("ln.currency.option", { name: currencyName(code, locale), code }, locale),
  }));
}

/** "USD data through October 2026.": each currency's own last month (series may end apart). */
export const throughText = (currency: InflationCurrency, data: IslandData, locale: Locale) =>
  t("in.through", { currency, month: monthName(data[currency].lastPeriod, locale) }, locale);

/** A month string from year and month choices. */
export const joinPeriod = (year: string, month: string) => `${year.padStart(4, "0")}-${month}`;

/** A field's value as a number, or null while it is empty. */
export const numberValue = (value: DraftValue | undefined): number | null =>
  typeof value === "number" ? value : null;
