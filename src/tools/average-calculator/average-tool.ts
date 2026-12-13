// The average calculator's state: the mode (the mean, median and mode of a list, or a weighted
// average), the decimal places, the list of numbers and the rows of values and weights; their
// share-link keys, the checks with their messages, and the results as the island and the worked
// example show them. No DOM, so it is tested in node.
import "../../i18n/average-calculator";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  isExactAt,
  MAX_DECIMALS,
  MAX_INTEGER_DIGITS,
  type NumberError,
  parseList,
  parseNumber,
  parseWeight,
  roundTo,
  summarize,
  type WeightedValue,
  weightedAverage,
} from "../../lib/school/average";
import type { Ratio } from "../../lib/school/grades";
import {
  defineUrlState,
  enumField,
  type Fields,
  numberField,
  stringField,
} from "../../lib/url-state";

export const MODES = ["list", "weighted"] as const;
export type Mode = (typeof MODES)[number];

/** The longest list of numbers, in characters: about 2,000 numbers of a few digits. */
export const MAX_TEXT = 10_000;
/** The most rows of values and weights. */
export const MAX_ROWS = 20;
const ROW_INDEXES = Array.from({ length: MAX_ROWS }, (_, index) => index);
/** Longest value or weight, in characters: 12 digits, a point, 6 decimals and a sign. */
export const MAX_NUMBER_TEXT = 20;
/** The decimal places a mean, median or weighted average can be rounded to. */
export const DECIMAL_CHOICES = [0, 1, 2, 3, 4, 5, 6] as const;
/** Sorted lists longer than this are not written out. */
export const MAX_SORTED = 100;
/** Modes past this many are counted, not listed. */
export const MAX_MODES = 10;

export interface RowDraft {
  value: string;
  weight: string;
}

export interface AverageDraft {
  mode: Mode;
  decimals: number;
  numbers: string;
  rows: RowDraft[];
}

/** The page opens on its worked example (the frontmatter `example` of the content). */
const DEFAULT_NUMBERS = "7, 4, 15, 2, 9, 4";
const DEFAULT_ROWS: readonly RowDraft[] = [
  { value: "3.20", weight: "10" },
  { value: "3.45", weight: "12" },
  { value: "2.95", weight: "8" },
];

export const defaultDraft = (): AverageDraft => ({
  mode: "list",
  decimals: 2,
  numbers: DEFAULT_NUMBERS,
  rows: DEFAULT_ROWS.map((row) => ({ ...row })),
});

export const emptyRow = (): RowDraft => ({ value: "", weight: "" });

/** State field → fragment key: `a0`…`a19` values, `w0`…`w19` weights (`v` is the version). */
export const STATE_KEYS: Readonly<Record<string, string>> = {
  mode: "m",
  decimals: "d",
  numbers: "x",
  rows: "r",
  ...Object.fromEntries(
    ROW_INDEXES.flatMap((i) => [
      [`value${i}`, `a${i}`],
      [`weight${i}`, `w${i}`],
    ]),
  ),
};

/**
 * A link carries every input that is not empty, and always the number of rows (its default, 0,
 * is no valid count), so an input left out of a link is empty, never the page's example.
 */
const FIELDS: Fields = {
  mode: enumField(MODES, "list"),
  decimals: numberField({ min: 0, max: MAX_DECIMALS, step: 1, default: 2 }),
  numbers: stringField({ maxLength: MAX_TEXT, default: "" }),
  rows: numberField({ min: 0, max: MAX_ROWS, step: 1, default: 0 }),
  ...Object.fromEntries(
    ROW_INDEXES.flatMap((i) => [
      [`value${i}`, stringField({ maxLength: MAX_NUMBER_TEXT, default: "" })],
      [`weight${i}`, stringField({ maxLength: MAX_NUMBER_TEXT, default: "" })],
    ]),
  ),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The draft as the codec's flat fields; rows past the count stay empty. */
export function toState(draft: AverageDraft): Record<string, string | number> {
  const state: Record<string, string | number> = {
    mode: draft.mode,
    decimals: draft.decimals,
    numbers: draft.numbers,
    rows: draft.rows.length,
  };
  draft.rows.forEach((row, i) => {
    state[`value${i}`] = row.value;
    state[`weight${i}`] = row.weight;
  });
  return state;
}

/** The draft in a shared link; `invalid` when the link held a value that is not allowed. */
export function readFragment(hash: string): { draft: AverageDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  const value = (key: string): string => {
    const text = state[key];
    return typeof text === "string" ? text : "";
  };
  // The page writes a count of 1 to 20; a link without one is not complete. It opens with every
  // row the link has data for, and at least one.
  const count = Number(state["rows"]);
  const filled = ROW_INDEXES.filter((i) => value(`value${i}`) !== "" || value(`weight${i}`) !== "");
  const needed = (filled.at(-1) ?? 0) + 1;
  const length = Math.max(count, needed, 1);
  return {
    draft: {
      mode: state["mode"] as Mode,
      decimals: Number(state["decimals"]),
      numbers: value("numbers"),
      rows: Array.from({ length }, (_, i) => ({
        value: value(`value${i}`),
        weight: value(`weight${i}`),
      })),
    },
    // A count below the last row with data would hide that data: open every row, and say so.
    invalid: issues.length > 0 || count === 0 || count < needed,
  };
}

const latn = { numberingSystem: "latn" } as const;

/**
 * A whole number of 10^-decimals as text, exactly, without trailing zeros: 8433n at 2 places is
 * "84.33", 8650n "86.5". `grouping` adds thousands separators to figures; lists go without them,
 * as their numbers are separated by commas. `pad` keeps the trailing zeros ("3.20"), for prices.
 */
export function formatScaled(
  value: bigint,
  decimals: number,
  locale: Locale,
  grouping = true,
  pad = false,
): string {
  const unit = 10n ** BigInt(decimals);
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  const format = new Intl.NumberFormat(locale, { ...latn, useGrouping: grouping });
  const parts = format.formatToParts(-1.5);
  const minus = parts.find((part) => part.type === "minusSign")?.value ?? "-";
  const point = parts.find((part) => part.type === "decimal")?.value ?? ".";
  const digits = (magnitude % unit).toString().padStart(decimals, "0");
  const fraction = pad || decimals === 0 ? digits.slice(0, decimals) : digits.replace(/0+$/u, "");
  const text = format.format(magnitude / unit) + (fraction ? `${point}${fraction}` : "");
  return negative ? `${minus}${text}` : text;
}

/** A number in millionths, exactly: "92", "-2.5", "0.000001". */
const formatNumber = (value: bigint, locale: Locale, grouping = true): string =>
  formatScaled(value, MAX_DECIMALS, locale, grouping);

/** A fraction rounded to `decimals` places, half away from zero. */
const formatRounded = (value: Ratio, decimals: number, locale: Locale): string =>
  formatScaled(roundTo(value, decimals), decimals, locale);

/** A count: "6", "1,250". */
const formatCount = (value: number, locale: Locale): string =>
  new Intl.NumberFormat(locale, latn).format(value);

export interface ListView {
  readonly kind: "list";
  readonly count: string;
  readonly sum: string;
  readonly mean: string;
  /** True when the mean shown is rounded, not exact. */
  readonly meanRounded: boolean;
  readonly median: string;
  /** The two middle numbers of an even count, or the middle one of an odd count. */
  readonly middle: readonly string[];
  /** The modes as shown ("92", "1, 2", or the first ten and a count), or null with no mode. */
  readonly mode: string | null;
  readonly modes: number;
  readonly modeCount: string;
  readonly range: string;
  readonly min: string;
  readonly max: string;
  /** The numbers sorted, for a list of at most MAX_SORTED; null for a longer one. */
  readonly sorted: string | null;
  /** True when a comma sits right between two digits ("1,000", "3,5"). */
  readonly digitComma: boolean;
}

export interface WeightedView {
  readonly kind: "weighted";
  readonly count: string;
  readonly average: string;
  readonly averageRounded: boolean;
  /** Σ(value × weight), to 6 decimals. */
  readonly products: string;
  /** True when Σ(value × weight) has more than 6 decimals, so `products` is rounded. */
  readonly productsRounded: boolean;
  readonly totalWeight: string;
  /** The values counted the same. */
  readonly mean: string;
}

type RowField = "value" | "weight";

/** A row's message and the input it is about, which alone is marked invalid. */
interface RowError {
  readonly field: RowField;
  readonly message: string;
}

export type AverageOutcome =
  | { readonly ok: true; readonly view: ListView | WeightedView }
  | {
      readonly ok: false;
      /** The list's message (mean, median and mode). */
      readonly numbers: string | null;
      /** Messages by row index (weighted average). */
      readonly rows: ReadonlyMap<number, RowError>;
      /** A message for all the rows, when no row is to blame. */
      readonly error: string | null;
    };

const message = (key: string, locale: Locale, values: Record<string, string> = {}): string =>
  t(key as UiKey, values, locale);

const limits = (locale: Locale) => ({
  maxInteger: formatCount(MAX_INTEGER_DIGITS, locale),
  maxDecimals: formatCount(MAX_DECIMALS, locale),
});

function listOutcome(draft: AverageDraft, locale: Locale): AverageOutcome {
  const fail = (text: string): AverageOutcome => ({
    ok: false,
    numbers: text,
    rows: new Map(),
    error: null,
  });
  // The box has no maxlength, which would cut a long paste off without a word.
  if ([...draft.numbers].length > MAX_TEXT) {
    return fail(message("av.error.tooMuch", locale, { max: formatCount(MAX_TEXT, locale) }));
  }
  const list = parseList(draft.numbers);
  const first = list.errors[0];
  if (first) {
    return fail(
      message(`av.error.${first.error}`, locale, {
        text: first.text,
        ...limits(locale),
      }),
    );
  }
  const summary = summarize(list.values);
  if (!summary) return fail(message("av.error.empty", locale));
  const plain = (value: bigint) => formatNumber(value, locale, false);
  const shownModes = summary.modes.slice(0, MAX_MODES).map(plain).join(", ");
  const more = summary.modes.length - MAX_MODES;
  return {
    ok: true,
    view: {
      kind: "list",
      count: formatCount(summary.count, locale),
      sum: formatNumber(summary.sum, locale),
      mean: formatRounded(summary.mean, draft.decimals, locale),
      meanRounded: !isExactAt(summary.mean, draft.decimals),
      median: formatRounded(summary.median, draft.decimals, locale),
      middle: summary.middle.map((value) => formatNumber(value, locale)),
      mode:
        summary.modes.length === 0
          ? null
          : more > 0
            ? message("av.result.modesMore", locale, {
                list: shownModes,
                more: formatCount(more, locale),
              })
            : shownModes,
      modes: summary.modes.length,
      modeCount: formatCount(summary.modeCount, locale),
      range: formatNumber(summary.range, locale),
      min: formatNumber(summary.min, locale),
      max: formatNumber(summary.max, locale),
      sorted: summary.count <= MAX_SORTED ? summary.sorted.map(plain).join(", ") : null,
      digitComma: list.digitComma,
    },
  };
}

function weightedOutcome(draft: AverageDraft, locale: Locale): AverageOutcome {
  const rows = new Map<number, RowError>();
  const items: WeightedValue[] = [];
  const rowError = (field: RowField, error: NumberError) =>
    message(error === "tooLong" ? "av.error.row.tooLong" : `av.error.${field}.${error}`, locale, {
      ...limits(locale),
    });
  draft.rows.forEach((row, i) => {
    const value = parseNumber(row.value);
    const weight = parseWeight(row.weight);
    if (value.kind === "error") {
      rows.set(i, { field: "value", message: rowError("value", value.error) });
    } else if (weight.kind === "error") {
      rows.set(i, { field: "weight", message: rowError("weight", weight.error) });
    } else if (value.kind === "ok" && weight.kind === "empty") {
      rows.set(i, { field: "weight", message: message("av.error.missingWeight", locale) });
    } else if (value.kind === "empty" && weight.kind === "ok") {
      rows.set(i, { field: "value", message: message("av.error.missingValue", locale) });
    } else if (value.kind === "ok" && weight.kind === "ok") {
      items.push({ value: value.value, weight: weight.value });
    }
  });
  if (rows.size > 0) return { ok: false, numbers: null, rows, error: null };
  const result = weightedAverage(items);
  if (!result.ok) {
    return { ok: false, numbers: null, rows, error: message(`av.error.${result.error}`, locale) };
  }
  return {
    ok: true,
    view: {
      kind: "weighted",
      count: formatCount(result.count, locale),
      average: formatRounded(result.average, draft.decimals, locale),
      averageRounded: !isExactAt(result.average, draft.decimals),
      products: formatRounded(result.products, MAX_DECIMALS, locale),
      productsRounded: !isExactAt(result.products, MAX_DECIMALS),
      totalWeight: formatNumber(result.totalWeight, locale),
      mean: formatRounded(result.mean, draft.decimals, locale),
    },
  };
}

/** The results of the chosen mode, or the messages that say what to fix. */
export function evaluate(draft: AverageDraft, locale: Locale): AverageOutcome {
  return draft.mode === "list" ? listOutcome(draft, locale) : weightedOutcome(draft, locale);
}

/** The result as plain text for Copy result. */
export function resultText(draft: AverageDraft, locale: Locale): string | null {
  const outcome = evaluate(draft, locale);
  if (!outcome.ok) return null;
  const view = outcome.view;
  if (view.kind === "weighted") {
    return message("av.copy.weighted", locale, {
      average: view.average,
      weight: view.totalWeight,
    });
  }
  return message("av.copy.list", locale, {
    mean: view.mean,
    median: view.median,
    mode: view.mode ?? message("av.result.noMode", locale),
    range: view.range,
    count: view.count,
    sum: view.sum,
  });
}
