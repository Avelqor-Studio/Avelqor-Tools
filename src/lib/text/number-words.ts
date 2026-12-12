// Numbers written out in English words: as a number ("one thousand two hundred thirty-four point
// five six"), as an amount of money ("… dollars and fifty-six cents") or as the amount line of a
// check ("… and 56/100"). The number is read from its digits as a string, never as a
// floating-point value, so every digit typed is the digit written out. Large numbers use the short
// scale (a billion is a thousand millions), as English does today.

/** A number as typed, reduced to its sign and digits. */
export interface ParsedNumber {
  readonly negative: boolean;
  /** The whole part without leading zeros; "0" when there is none. */
  readonly integer: string;
  /** The digits after the point as typed, trailing zeros kept; empty when there are none. */
  readonly fraction: string;
  /** The currency symbol typed in front, or empty. */
  readonly symbol: CurrencySymbol;
  /** Whether the whole part was grouped in threes with commas or spaces. */
  readonly grouped: boolean;
}

const SYMBOLS = ["$", "£", "€"] as const;
export type CurrencySymbol = (typeof SYMBOLS)[number] | "";

type ParseError =
  | "empty"
  /** Not a number: letters, two points, a sign in the wrong place, an exponent. */
  | "format"
  /** A comma or space that cannot be a thousands separator, as in "1,5" or "12,34". */
  | "separator"
  | "tooLarge"
  | "tooManyDecimals";

export type ParseResult =
  | { readonly ok: true; readonly value: ParsedNumber }
  | { readonly ok: false; readonly error: ParseError };

/** The names of the groups of three digits, short scale, up to 10^18. */
const SCALES = [
  "",
  "thousand",
  "million",
  "billion",
  "trillion",
  "quadrillion",
  "quintillion",
] as const;

/** The most digits before the point: 999 quintillion and change. */
export const MAX_INTEGER_DIGITS = SCALES.length * 3;
/** The most digits after the point in the Words style; amounts of money take 2. */
export const MAX_DECIMALS = 10;
export const MONEY_DECIMALS = 2;

const ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
] as const;

const TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
] as const;

/** Spaces a number may be grouped with: a space, a no-break space, a narrow no-break space. */
const SPACES = /[ \u00a0\u202f]/gu;
/**
 * A sign (a hyphen-minus or the minus sign U+2212), a currency symbol and the digits, in either
 * order of sign and symbol.
 */
const SHAPE = /^([+\u2212-]?)\s*([$£€]?)\s*([+\u2212-]?)([\d.][\d,. \u00a0\u202f]*)$/u;
/** Digits grouped in threes by one kind of separator, or not grouped at all. */
const GROUPED = /^\d{1,3}(?:(,|[ \u00a0\u202f])\d{3})?(?:\1\d{3})*$/u;
const PLAIN = /^\d+$/u;

/**
 * Reads a number as people type it: digits, optionally grouped in threes by commas or spaces, a
 * point before decimals, an optional sign and an optional $, £ or € in front. A comma is never a
 * decimal separator: "1,5" is refused rather than guessed, because it means 1.5 in much of Europe
 * and a mistyped 15 elsewhere. `maxDecimals` caps the digits after the point.
 */
export function parseNumber(text: string, maxDecimals: number = MAX_DECIMALS): ParseResult {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, error: "empty" };
  const shape = SHAPE.exec(trimmed);
  if (!shape) return { ok: false, error: "format" };
  const [, signBefore = "", symbol = "", signAfter = "", body = ""] = shape;
  if (signBefore !== "" && signAfter !== "") return { ok: false, error: "format" };
  const point = body.indexOf(".");
  if (point !== body.lastIndexOf(".")) return { ok: false, error: "format" };
  const whole = point === -1 ? body : body.slice(0, point);
  const fraction = point === -1 ? "" : body.slice(point + 1);
  if (!PLAIN.test(fraction) && fraction !== "") {
    return { ok: false, error: /[, \u00a0\u202f]/u.test(fraction) ? "separator" : "format" };
  }
  if (whole === "" && fraction === "") return { ok: false, error: "format" };
  if (whole !== "" && !PLAIN.test(whole) && !GROUPED.test(whole)) {
    return { ok: false, error: /^[\d, \u00a0\u202f]+$/u.test(whole) ? "separator" : "format" };
  }
  const integer =
    whole
      .replace(/,/gu, "")
      .replace(SPACES, "")
      .replace(/^0+(?=\d)/u, "") || "0";
  if (integer.length > MAX_INTEGER_DIGITS) return { ok: false, error: "tooLarge" };
  if (fraction.length > maxDecimals) return { ok: false, error: "tooManyDecimals" };
  const zero = integer === "0" && /^0*$/u.test(fraction);
  return {
    ok: true,
    value: {
      negative: (signBefore || signAfter) !== "+" && (signBefore || signAfter) !== "" && !zero,
      integer,
      fraction,
      symbol: symbol as CurrencySymbol,
      grouped: !PLAIN.test(whole) && whole !== "",
    },
  };
}

export interface WordOptions {
  /**
   * British style: "and" before the tens and units of a hundred ("one hundred and five") and
   * before a last group under a hundred ("one thousand and five"). American style leaves it out.
   */
  readonly and: boolean;
}

/** 0–999 in words; empty for 0. `and` puts "and" between the hundreds and the rest. */
function hundredWords(value: number, and: boolean): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(`${ONES[hundreds]} hundred`);
  if (rest > 0) {
    if (hundreds > 0 && and) parts.push("and");
    const tens = Math.floor(rest / 10);
    const ones = rest % 10;
    parts.push(
      rest < 20
        ? (ONES[rest] as string)
        : ones === 0
          ? (TENS[tens] as string)
          : `${TENS[tens]}-${ONES[ones]}`,
    );
  }
  return parts.join(" ");
}

/** A whole number written as digits ("1234", no leading zeros) in words: "one thousand two hundred thirty-four". */
export function integerWords(digits: string, options: WordOptions): string {
  if (!/^(?:0|[1-9]\d*)$/u.test(digits) || digits.length > MAX_INTEGER_DIGITS) {
    throw new RangeError(`not a whole number of up to ${MAX_INTEGER_DIGITS} digits: ${digits}`);
  }
  if (digits === "0") return ONES[0];
  const groups: number[] = [];
  for (let end = digits.length; end > 0; end -= 3) {
    groups.push(Number(digits.slice(Math.max(0, end - 3), end)));
  }
  const parts: string[] = [];
  for (let scale = groups.length - 1; scale >= 0; scale -= 1) {
    const group = groups[scale] as number;
    if (group === 0) continue;
    // "one thousand and five": the last group joins with "and" when it has no hundreds.
    if (options.and && scale === 0 && group < 100 && parts.length > 0) parts.push("and");
    parts.push(hundredWords(group, options.and));
    if (scale > 0) parts.push(SCALES[scale] as string);
  }
  return parts.join(" ");
}

/** Digits read one by one: "05" → "zero five". */
const digitWords = (digits: string): string =>
  [...digits].map((digit) => ONES[Number(digit)]).join(" ");

/**
 * The number in words: "minus twelve point zero five". Decimals are read digit by digit after
 * "point", as they are written, so "1.50" is "one point five zero".
 */
export function numberWords(value: ParsedNumber, options: WordOptions): string {
  const whole = integerWords(value.integer, options);
  const words = value.fraction === "" ? whole : `${whole} point ${digitWords(value.fraction)}`;
  return value.negative ? `minus ${words}` : words;
}

export const CURRENCIES = ["USD", "CAD", "AUD", "NZD", "GBP", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

interface Units {
  readonly main: readonly [one: string, other: string];
  readonly minor: readonly [one: string, other: string];
}

const DOLLARS: Units = { main: ["dollar", "dollars"], minor: ["cent", "cents"] };

/** The unit names an amount is written with. */
const CURRENCY_UNITS: Readonly<Record<Currency, Units>> = {
  USD: DOLLARS,
  CAD: DOLLARS,
  AUD: DOLLARS,
  NZD: DOLLARS,
  GBP: { main: ["pound", "pounds"], minor: ["penny", "pence"] },
  EUR: { main: ["euro", "euros"], minor: ["cent", "cents"] },
};

/** The symbol each currency is written with. */
export const CURRENCY_SYMBOLS: Readonly<Record<Currency, CurrencySymbol>> = {
  USD: "$",
  CAD: "$",
  AUD: "$",
  NZD: "$",
  GBP: "£",
  EUR: "€",
};

/** The two digits of the minor unit: "5" → "50", "" → "00". */
const cents = (value: ParsedNumber): string => value.fraction.padEnd(MONEY_DECIMALS, "0");

function moneyCheck(value: ParsedNumber): void {
  if (value.negative || value.fraction.length > MONEY_DECIMALS) {
    throw new RangeError("an amount of money is not negative and has at most 2 decimals");
  }
}

/**
 * An amount of money in words: "one thousand two hundred thirty-four dollars and fifty-six cents".
 * No minor units are written for a whole amount ("five dollars"), and no main units for an amount
 * under one ("fifty cents"); zero is "zero dollars".
 */
export function currencyWords(
  value: ParsedNumber,
  currency: Currency,
  options: WordOptions,
): string {
  moneyCheck(value);
  const units = CURRENCY_UNITS[currency];
  const minor = Number(cents(value));
  const unit = (names: readonly [string, string], count: string, words: string) =>
    `${words} ${count === "1" ? names[0] : names[1]}`;
  const main = unit(units.main, value.integer, integerWords(value.integer, options));
  if (minor === 0) return main;
  const small = unit(units.minor, String(minor), integerWords(String(minor), options));
  return value.integer === "0" ? small : `${main} and ${small}`;
}

/**
 * The amount line of a cheque: the whole amount in words, then the cents as a fraction of 100,
 * "one thousand two hundred thirty-four and 56/100", with "and 00/100" for a whole amount. The
 * currency word is printed after the line on the cheque, so it is not written here.
 */
export function checkWords(value: ParsedNumber, options: WordOptions): string {
  moneyCheck(value);
  return `${integerWords(value.integer, options)} and ${cents(value)}/100`;
}

export const LETTER_CASES = ["lower", "sentence", "title", "upper"] as const;
export type LetterCase = (typeof LETTER_CASES)[number];

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * The words in a letter case. The words are ASCII, so the case changes letter for letter. Title
 * case capitalizes each word and each part of a hyphenated one ("Twenty-Four"), but not "and".
 */
export function letterCase(words: string, kind: LetterCase): string {
  switch (kind) {
    case "lower":
      return words;
    case "sentence":
      return capital(words);
    case "upper":
      return words.toUpperCase();
    case "title":
      return words
        .split(" ")
        .map((word) => (word === "and" ? word : word.split("-").map(capital).join("-")))
        .join(" ");
  }
}

/** The number as it was read, grouped in threes, with the symbol typed: "-$1,234.56". */
export function groupedNumber(value: ParsedNumber): string {
  const whole = value.integer.replace(/\B(?=(?:\d{3})+$)/gu, ",");
  const number = `${value.symbol}${value.fraction === "" ? whole : `${whole}.${value.fraction}`}`;
  return value.negative ? `-${number}` : number;
}
