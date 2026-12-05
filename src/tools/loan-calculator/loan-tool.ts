// What the mortgage, car loan and personal loan pages share: the contract between
// LoanTool.svelte and each tool's state.ts, and the helpers every one of them needs. Each tool
// brings its own fields, engine and results; the shell brings currency, dates, the share link,
// the schedule and the CSV, as on the loan calculator. No DOM, so it is tested in node.
import { type Locale, t, type UiKey } from "../../i18n";
import {
  type CurrencyCode,
  currencyChoices,
  currencyName,
  type FinanceIssue,
  type LoanResult,
  localeCurrency,
  type NumberRule,
} from "../../lib/finance";
import type { Fields, UrlStateCodec } from "../../lib/url-state";
import type { CsvColumn } from "./csv";

/** A field's value while the user edits: an empty number field is `null`. */
export type DraftValue = number | string | boolean | null;

/** The fields' values by state key. Every tool's state has `currency` and `firstPaymentDate`. */
export type LoanToolDraft = Record<string, DraftValue>;

interface FieldBase {
  /** The state key the field edits. */
  readonly key: string;
  readonly label: UiKey;
  readonly hint?: UiKey;
}

/** One input, in display order. The currency selector is always added last by the shell. */
export type FieldSpec =
  | (FieldBase & {
      readonly kind: "number";
      readonly required?: boolean;
      readonly inputmode: "decimal" | "numeric";
      readonly max?: number;
      /** `"any"` for amounts and rates, 1 for whole numbers. */
      readonly step: number | "any";
    })
  | (FieldBase & {
      readonly kind: "select";
      readonly options: readonly { readonly value: string; readonly label: UiKey }[];
    })
  | (FieldBase & { readonly kind: "date" });

/** Formatting for the results, in the island's locale and currency. */
export interface Formats {
  /** In the currency, with its ISO 4217 minor unit. */
  readonly money: (value: number) => string;
  /** A value in percent units (6 means 6 %). */
  readonly percent: (value: number) => string;
  readonly number: (value: number) => string;
  /** A `YYYY-MM-DD` date, or "–" while today is not known yet. */
  readonly date: (iso: string) => string;
}

export interface SummaryItem {
  /** `data-result` key, for tests and the announcement. */
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly note?: string;
  /** The headline figure: shown heavier and announced to screen readers. */
  readonly primary?: boolean;
}

export interface EvaluateContext {
  readonly currency: CurrencyCode;
  /** The first payment date, already resolved from the empty "one month from today" value. */
  readonly firstPaymentDate: string;
  readonly locale: Locale;
  readonly format: Formats;
}

type Outcome =
  | { readonly ok: false; readonly errors: ReadonlyMap<string, string> }
  | { readonly ok: true; readonly loan: LoanResult; readonly items: readonly SummaryItem[] };

export interface LoanToolConfig {
  readonly codec: UrlStateCodec<Fields>;
  readonly fields: readonly FieldSpec[];
  /** Validates the draft and, when it is valid, computes the results. */
  readonly evaluate: (draft: LoanToolDraft, context: EvaluateContext) => Outcome;
  readonly schedule: {
    /** CSV file name. */
    readonly file: string;
    readonly columns: readonly CsvColumn[];
    readonly caption: UiKey;
  };
}

/** A required number: empty fails validation. */
export const required = (value: DraftValue | undefined): number =>
  typeof value === "number" ? value : Number.NaN;

/** An optional number: empty counts as 0. */
export const optional = (value: DraftValue | undefined): number =>
  typeof value === "number" ? value : 0;

/**
 * The currency selector's options. Until the visitor first focuses or presses the selector (`all`
 * false) only the shown currency, so load renders one option instead of every ISO 4217 code with
 * its localized name and their sort (TBT, PERF budgets). Without JavaScript the selector shows the
 * currency the results use. With `all`, every currency sorted by name.
 */
export function currencyOptions(
  shown: CurrencyCode,
  all: boolean,
  locale: Locale,
): { value: string; label: string }[] {
  const choices = all
    ? currencyChoices(locale)
    : [{ code: shown, name: currencyName(shown, locale) }];
  return choices.map(({ code, name }) => ({
    value: code,
    label: t("ln.currency.option", { name, code }, locale),
  }));
}

/** `now` as `YYYY-MM-DD` in the visitor's time zone. */
export function localToday(now = new Date()): string {
  const pad = (value: number, size: number) => String(value).padStart(size, "0");
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`;
}

/** The currency shown: the choice, or the locale's currency for `auto`. */
export const shownCurrency = (choice: DraftValue | undefined, locale: string): CurrencyCode =>
  typeof choice === "string" && choice !== "auto"
    ? (choice as CurrencyCode)
    : localeCurrency(locale);

/**
 * The state written to the fragment, from a valid draft: empty optional numbers as 0. Once any
 * value differs from the defaults the link carries the currency the sender sees; the default
 * state keeps `auto` and an empty fragment (as on the loan calculator).
 */
export function shareState(
  draft: LoanToolDraft,
  defaults: Readonly<Record<string, unknown>>,
  locale: string,
): Record<string, unknown> {
  const state: Record<string, unknown> = {};
  for (const key of Object.keys(defaults)) state[key] = draft[key] ?? 0;
  const allDefault = Object.keys(defaults).every(
    (key) => key === "currency" || state[key] === defaults[key],
  );
  state["currency"] =
    draft["currency"] === "auto" && allDefault ? "auto" : shownCurrency(draft["currency"], locale);
  return state;
}

/** UI string keys for the issue codes a field reports with its own wording. */
export type IssueWording = Partial<Record<FinanceIssue["code"], UiKey>>;

/**
 * The inline error for an engine issue. `rule` gives min, max and decimals for number issues;
 * `wording` overrides the shared message for a code (all messages take `min` and `max`).
 */
export function issueText(
  issue: FinanceIssue,
  rule: NumberRule | undefined,
  locale: Locale,
  format: (value: number) => string,
  wording: IssueWording = {},
): string {
  const params = rule ? { min: format(rule.min), max: format(rule.max) } : {};
  const own = wording[issue.code];
  if (own) return t(own, params, locale);
  switch (issue.code) {
    case "number":
      return t("ln.error.number", {}, locale);
    case "date":
      return t("ln.error.date", {}, locale);
    case "decimals":
      return t("ln.error.decimals", { decimals: rule?.decimals ?? 0 }, locale);
    case "range":
      return t("ln.error.range", params, locale);
    default:
      return t("ln.error.choice", {}, locale);
  }
}
