// What the investment, retirement and savings goal pages share: the contract
// between GrowthTool.svelte and each tool's state.ts. Each tool brings its own fields, model and
// results; the shell brings the currency (any ISO 4217 code), the share link, the year table and
// its CSV, as the loan shell does for the loan pages. No DOM, so it is tested in node.
import { type Locale, t, type UiKey } from "../../i18n";
import type { CurrencyCode } from "../../lib/finance";
import type { Fields, UrlStateCodec } from "../../lib/url-state";
import type { DraftValue, LoanToolDraft, SummaryItem } from "../loan-calculator/loan-tool";

export type GrowthDraft = LoanToolDraft;

/** Debounce between typing and new results (as on the compound interest and loan pages). */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the headline figure. */
export const ANNOUNCE_MS = 1000;

interface FieldBase {
  /** The state key the field edits. */
  readonly key: string;
  readonly label: UiKey;
  readonly hint?: UiKey;
  /** Shown only while this holds (the savings goal's two modes); always shown when absent. */
  readonly shown?: (draft: GrowthDraft) => boolean;
}

/** One input, in display order. The currency selector is always added last by the shell. */
export type GrowthFieldSpec =
  | (FieldBase & {
      readonly kind: "number";
      readonly required?: boolean;
      /** The phone keypad; none for a value that may be negative (the decimal keypad has no minus). */
      readonly inputmode?: "decimal" | "numeric";
      /** 0 when absent: only growth rates go below it. */
      readonly min?: number;
      readonly max?: number;
      /** `"any"` for amounts and rates, 1 for whole numbers. */
      readonly step: number | "any";
    })
  | (FieldBase & {
      readonly kind: "select" | "radio";
      readonly options: readonly { readonly value: string; readonly label: UiKey }[];
    });

/** Formatting for the results, in the island's locale and currency. */
export interface GrowthFormats {
  /** In the currency, with its ISO 4217 minor unit. */
  readonly money: (value: number) => string;
  /** A value in percent units (6 means 6 %). */
  readonly percent: (value: number) => string;
  readonly number: (value: number) => string;
}

interface GrowthContext {
  readonly currency: CurrencyCode;
  readonly locale: Locale;
  readonly format: GrowthFormats;
}

/** A column of the year table: `money` in the currency (CSV header with the ISO code), `number` as is. */
interface TableColumn {
  readonly key: string;
  readonly label: UiKey;
  readonly kind: "money" | "number";
}

export interface GrowthTable {
  /** CSV file name. */
  readonly file: string;
  /** UI string key of the table caption; takes `count`, the number of rows. */
  readonly caption: UiKey;
  readonly columns: readonly TableColumn[];
  readonly rows: readonly Readonly<Record<string, number>>[];
}

type GrowthOutcome =
  | { readonly ok: false; readonly errors: ReadonlyMap<string, string> }
  | {
      readonly ok: true;
      readonly items: readonly SummaryItem[];
      /** A sentence above the figures: the goal is met, the money never runs out. */
      readonly message?: string;
      /** The year table; null when there is nothing to list. */
      readonly table: GrowthTable | null;
    };

export interface GrowthToolConfig {
  readonly codec: UrlStateCodec<Fields>;
  readonly fields: readonly GrowthFieldSpec[];
  /** Validates the draft and, when it is valid, computes the results. */
  readonly evaluate: (draft: GrowthDraft, context: GrowthContext) => GrowthOutcome;
}

/** Whether a field is on screen for this draft. */
export const isShown = (spec: GrowthFieldSpec, draft: GrowthDraft): boolean =>
  spec.shown?.(draft) ?? true;

/** A choice field's value as text. */
export const choice = (value: DraftValue | undefined): string =>
  typeof value === "string" ? value : "";

/**
 * `calculate` that keeps its last result: the shell evaluates again when only the formatting
 * changes (the switch to the browser locale after mount), and the model need not run twice for
 * the same input. Inputs are plain data (numbers and strings), compared by their JSON text.
 */
export function lastResult<I, R>(calculate: (input: I) => R): (input: I) => R {
  let lastKey: string | undefined;
  let last: R | undefined;
  return (input) => {
    const key = JSON.stringify(input);
    if (key !== lastKey || last === undefined) {
      last = calculate(input);
      lastKey = key;
    }
    return last;
  };
}

/** Whole months as "3 years and 4 months", "1 year" or "7 months" in `locale`. */
export function duration(
  months: number,
  locale: Locale,
  number: (value: number) => string,
): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearText =
    years === 1 ? t("gr.year", {}, locale) : t("gr.years", { count: number(years) }, locale);
  const monthText =
    rest === 1 ? t("gr.month", {}, locale) : t("gr.months", { count: number(rest) }, locale);
  if (years === 0) return monthText;
  if (rest === 0) return yearText;
  return t("gr.duration", { years: yearText, months: monthText }, locale);
}
