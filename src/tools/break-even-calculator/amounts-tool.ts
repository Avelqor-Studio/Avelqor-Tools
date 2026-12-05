// The contract of the amounts shell (AmountsTool.svelte), shared by the break-even page
// and the ROI page: a few amount fields, the currency, results that follow the input, the
// share link with every input, Copy link and Reset. Each page brings its fields, its codec and an
// `evaluate` that maps the fields to its engine and its results. This module imports no engine
// and no page strings, so each page loads only its own. It is a sibling of the pricing shell
// (../profit-margin-calculator/PricingTool.svelte) rather than a use of it: sharing that shell
// splits the margin and markup pages' chunk and adds to their initial JS (measured).
// No DOM, so it is tested in node.
import type { Locale, UiKey } from "../../i18n";
import type { CurrencyCode } from "../../lib/finance/currency";
import { defineUrlState, type Fields, type UrlStateCodec } from "../../lib/url-state";
import type { DraftValue, LoanToolDraft, SummaryItem } from "../loan-calculator/loan-tool";

export type ShellDraft = LoanToolDraft;

/** Debounce between typing and new results, as on the other finance pages. */
export const DEBOUNCE_MS = 120;
/** Quiet time before the screen-reader status announces the headline figure. */
export const ANNOUNCE_MS = 1000;

/** One amount or count field, in display order. The shell adds the currency selector last. */
export interface ShellFieldSpec {
  readonly key: string;
  readonly label: UiKey;
  readonly hint: UiKey;
  readonly min: number;
  readonly max: number;
  /** Amounts take the decimal keypad, whole numbers the numeric one. */
  readonly inputmode: "decimal" | "numeric";
  /** Not required: an empty field counts as 0. */
  readonly optional?: true;
  /**
   * Lines kept for the hint in every face, for a page whose hints are up to two lines. In the
   * desktop grid the input boxes of a row then line up whatever each hint's length, and a hint
   * near a line break can't wrap one line more in the fallback face than in Avelqor Sans and move
   * everything below when the web font arrives (font-swap CLS, tests/e2e/layout.spec.ts).
   */
  readonly hintLines?: 2;
}

/** Formatting for the results, in the island's locale and currency. */
export interface ShellFormats {
  /** In the currency, with its ISO 4217 minor unit. */
  readonly money: (value: number) => string;
  /** A value in percent units (40 means 40 %), up to 3 decimals. */
  readonly percent: (value: number) => string;
  readonly number: (value: number) => string;
}

interface ShellContext {
  readonly currency: CurrencyCode;
  readonly locale: Locale;
  readonly format: ShellFormats;
}

type ShellOutcome =
  | { readonly ok: false; readonly errors: ReadonlyMap<string, string> }
  | {
      readonly ok: true;
      readonly items: readonly SummaryItem[];
      /** A sentence above the figures: no break-even, a loss. */
      readonly message?: string;
    };

export interface ShellConfig {
  readonly codec: UrlStateCodec<Fields>;
  readonly fields: readonly ShellFieldSpec[];
  /** Validates the draft and, when it is valid, computes the results. */
  readonly evaluate: (draft: ShellDraft, context: ShellContext) => ShellOutcome;
}

/** A field's value as a number, or null while it is empty. */
export const numberValue = (value: DraftValue | undefined): number | null =>
  typeof value === "number" ? value : null;

/**
 * `calculate` that keeps its last result: the shell evaluates again when only the formatting
 * changes (the browser locale after mount), and the model need not run twice.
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

/**
 * A codec whose links carry every input (as the inflation page's), so a later change of a
 * default can't change an old link's result. The default state is still an empty fragment, and
 * reading is the plain codec's. Number fields in `unset` are left out while they are 0: optional
 * fields whose 0 means "not given", which no default change can move.
 */
export function everyInputCodec<F extends Fields>(
  fields: F,
  stateKeys: Readonly<Record<keyof F & string, string>>,
  unset: readonly (keyof F & string)[] = [],
): UrlStateCodec<F> {
  const meta = { stateKeys, sensitiveKeys: [] };
  const codec = defineUrlState(fields, meta);
  // The same fields with a number default one step below the minimum, which no valid input has,
  // so the encoder writes each of them.
  const every = defineUrlState(
    Object.fromEntries(
      Object.entries(fields).map(([name, field]) => {
        if (field.type !== "number" || (unset as readonly string[]).includes(name)) {
          return [name, field];
        }
        const below = field.min - field.step;
        return [name, { ...field, min: below, default: below }];
      }),
    ) as Fields,
    meta,
  );
  return {
    ...codec,
    encode: (state, options) =>
      codec.encode(state, options) === "" ? "" : every.encode(state, options),
  };
}
