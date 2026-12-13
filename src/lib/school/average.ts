// Averages of a list of numbers: the mean, median, mode, range, sum, smallest and largest, and the
// weighted average of values and their weights. Every number is read from its digits into a whole
// number of millionths (BigInt), so sums, sorting and ties are exact, and a mean or median is
// rounded from its exact fraction, half away from zero, the way a person working it out by hand
// would round it. Floating-point sums never decide a digit. Kept apart from the grade module so the
// grade and GPA pages don't load it.
import type { Ratio } from "./grades";

/** Digits after the point a number may have: every number is held in millionths. */
export const MAX_DECIMALS = 6;
/** Digits before the point a number may have, leading zeros aside. */
export const MAX_INTEGER_DIGITS = 12;
const SCALE = 10n ** BigInt(MAX_DECIMALS);

/** An optional sign (a hyphen, a plus or the minus sign), digits, an optional point and decimals. */
const NUMBER = /^([+\-−]?)(\d*)(?:\.(\d*))?$/u;

export type NumberError =
  /** Not a number: letters, two points, a sign alone. */
  | "format"
  /** More than MAX_INTEGER_DIGITS before the point or MAX_DECIMALS after it. */
  | "tooLong"
  /** A weight below zero. */
  | "negative";

export type ParsedNumber =
  | { readonly kind: "empty" }
  | { readonly kind: "ok"; readonly value: bigint }
  | { readonly kind: "error"; readonly error: NumberError };

const EMPTY = { kind: "empty" } as const;
const fail = (error: NumberError) => ({ kind: "error", error }) as const;

/**
 * A number as typed ("92", "-3.5", "+0.25", ".5", "−2"), in millionths. Leading zeros before the
 * point and trailing zeros after it don't count toward the digit limits. Empty means none.
 */
export function parseNumber(text: string): ParsedNumber {
  const trimmed = text.trim();
  if (trimmed === "") return EMPTY;
  const match = NUMBER.exec(trimmed);
  if (!match) return fail("format");
  const [, sign = "", integer = "", fraction = ""] = match;
  if (integer === "" && fraction === "") return fail("format");
  const whole = integer.replace(/^0+/u, "");
  const decimals = fraction.replace(/0+$/u, "");
  if (whole.length > MAX_INTEGER_DIGITS || decimals.length > MAX_DECIMALS) return fail("tooLong");
  const magnitude = BigInt(whole || "0") * SCALE + BigInt(decimals.padEnd(MAX_DECIMALS, "0"));
  return { kind: "ok", value: sign === "" || sign === "+" ? magnitude : -magnitude };
}

/** A weight as typed: a number of 0 or more, with an optional percent sign ("20", "20%"). */
export function parseWeight(text: string): ParsedNumber {
  const parsed = parseNumber(text.replace(/\s*%\s*$/u, ""));
  return parsed.kind === "ok" && parsed.value < 0n ? fail("negative") : parsed;
}

/** What separates the numbers of a list: commas, semicolons and any white space. */
const SEPARATORS = /[\s,;]+/u;

/**
 * A comma right between two digits, as in a thousands separator ("1,000") or a decimal comma
 * ("3,5"): in a list it separates two numbers, so the person may get other numbers than meant.
 */
const DIGIT_COMMA = /\d,\d/u;

export interface ParsedList {
  readonly values: readonly bigint[];
  /** The pieces that are not numbers, in order, each with the reason. */
  readonly errors: readonly { readonly text: string; readonly error: NumberError }[];
  /** True when a comma sits right between two digits ("1,000", "3,5"). */
  readonly digitComma: boolean;
}

/** The numbers in a text, separated by commas, semicolons, spaces, tabs or new lines. */
export function parseList(text: string): ParsedList {
  const values: bigint[] = [];
  const errors: { text: string; error: NumberError }[] = [];
  for (const piece of text.split(SEPARATORS)) {
    if (piece === "") continue;
    const parsed = parseNumber(piece);
    if (parsed.kind === "ok") values.push(parsed.value);
    else if (parsed.kind === "error") errors.push({ text: piece, error: parsed.error });
  }
  return { values, errors, digitComma: DIGIT_COMMA.test(text) };
}

const byValue = (a: bigint, b: bigint): number => (a < b ? -1 : a > b ? 1 : 0);

export interface Summary {
  readonly count: number;
  /** In millionths, as every value below that is not a fraction. */
  readonly sum: bigint;
  /** Σ values ÷ count. */
  readonly mean: Ratio;
  /** The middle value, or the mean of the two middle values of an even count. */
  readonly median: Ratio;
  /** The one or two values the median comes from, smallest first. */
  readonly middle: readonly bigint[];
  /**
   * Every value that appears most often, smallest first, when that is more than once; empty when
   * each value appears once.
   */
  readonly modes: readonly bigint[];
  /** How often each mode appears; 1 when there is no mode. */
  readonly modeCount: number;
  readonly min: bigint;
  readonly max: bigint;
  /** max − min. */
  readonly range: bigint;
  readonly sorted: readonly bigint[];
}

/** The summary of a list of numbers in millionths; null for an empty list. */
export function summarize(values: readonly bigint[]): Summary | null {
  const count = values.length;
  if (count === 0) return null;
  const sorted = [...values].sort(byValue);
  const sum = sorted.reduce((total, value) => total + value, 0n);
  const half = Math.floor(count / 2);
  const middle = count % 2 === 1 ? sorted.slice(half, half + 1) : sorted.slice(half - 1, half + 1);
  const median: Ratio = {
    n: middle.reduce((total, value) => total + value, 0n),
    d: BigInt(middle.length) * SCALE,
  };

  // Equal values sit next to each other once sorted: count each run.
  let modeCount = 1;
  let modes: bigint[] = [];
  let run = 0;
  sorted.forEach((value, i) => {
    run = i > 0 && sorted[i - 1] === value ? run + 1 : 1;
    if (run > modeCount) {
      modeCount = run;
      modes = [value];
    } else if (run === modeCount && run > 1) {
      modes.push(value);
    }
  });

  const min = sorted[0] ?? 0n;
  const max = sorted[count - 1] ?? 0n;
  return {
    count,
    sum,
    mean: { n: sum, d: BigInt(count) * SCALE },
    median,
    middle,
    modes,
    modeCount,
    min,
    max,
    range: max - min,
    sorted,
  };
}

/** One value with its weight, both in millionths. */
export interface WeightedValue {
  readonly value: bigint;
  readonly weight: bigint;
}

export type WeightedAverage =
  | {
      readonly ok: true;
      /** Σ(value × weight) ÷ Σ(weight). */
      readonly average: Ratio;
      /** Σ(value × weight), exactly. */
      readonly products: Ratio;
      /** Σ(weight), in millionths. */
      readonly totalWeight: bigint;
      /** The plain mean of the values, every value counted the same. */
      readonly mean: Ratio;
      readonly count: number;
    }
  | { readonly ok: false; readonly error: "noValues" | "zeroWeight" };

/** The weighted average of values and their weights (each 0 or more, not all 0). */
export function weightedAverage(items: readonly WeightedValue[]): WeightedAverage {
  if (items.length === 0) return { ok: false, error: "noValues" };
  const totalWeight = items.reduce((total, item) => total + item.weight, 0n);
  if (totalWeight === 0n) return { ok: false, error: "zeroWeight" };
  const products = items.reduce((total, item) => total + item.value * item.weight, 0n);
  const values = items.reduce((total, item) => total + item.value, 0n);
  return {
    ok: true,
    // Σ(v × w) is in millionths squared and Σ(w) in millionths, so one SCALE is left over.
    average: { n: products, d: totalWeight * SCALE },
    products: { n: products, d: SCALE * SCALE },
    totalWeight,
    mean: { n: values, d: BigInt(items.length) * SCALE },
    count: items.length,
  };
}

/**
 * A fraction rounded half away from zero to `decimals` places, as a whole number of
 * 10^-decimals (84.333… to 2 places → 8433n; −2.5 to 0 places → −3n).
 */
export function roundTo(value: Ratio, decimals: number): bigint {
  const scaled = value.n * 10n ** BigInt(decimals);
  const negative = scaled < 0n !== value.d < 0n;
  const n = scaled < 0n ? -scaled : scaled;
  const d = value.d < 0n ? -value.d : value.d;
  const q = n / d + ((n % d) * 2n >= d ? 1n : 0n);
  return negative ? -q : q;
}

/** A value in millionths as a fraction. */
export const millionths = (value: bigint): Ratio => ({ n: value, d: SCALE });

/** True when the fraction has no more than `decimals` places, so rounding leaves it unchanged. */
export const isExactAt = (value: Ratio, decimals: number): boolean =>
  (value.n * 10n ** BigInt(decimals)) % value.d === 0n;
