// The number to words page's state: the number as typed, how it is written (words, an amount of
// money or a check's amount line), the currency, British "and", "only" and the letter case; their
// share-link keys, the check of the number with its message, and the words as the island and the
// worked example show them.
import "../../i18n/number-to-words";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  CURRENCIES,
  CURRENCY_SYMBOLS,
  type Currency,
  checkWords,
  currencyWords,
  groupedNumber,
  LETTER_CASES,
  type LetterCase,
  letterCase,
  MAX_DECIMALS,
  MAX_INTEGER_DIGITS,
  MONEY_DECIMALS,
  numberWords,
  type ParsedNumber,
  parseNumber,
} from "../../lib/text/number-words";
import { booleanField, defineUrlState, enumField, stringField } from "../../lib/url-state";

export const STATE_KEYS = {
  number: "n",
  style: "s",
  currency: "c",
  and: "a",
  only: "o",
  letterCase: "l",
} as const;

export const STYLES = ["words", "currency", "check"] as const;
export type Style = (typeof STYLES)[number];

/** The number the page opens with. */
const DEFAULT_NUMBER = "1234.56";
/** Room for the largest number with its separators, sign, symbol and decimals. */
export const MAX_LENGTH = 64;

const FIELDS = {
  number: stringField({ default: DEFAULT_NUMBER, maxLength: MAX_LENGTH }),
  style: enumField(STYLES, "words"),
  currency: enumField(CURRENCIES, "USD"),
  and: booleanField(false),
  only: booleanField(false),
  letterCase: enumField(LETTER_CASES, "lower"),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

export interface WordsDraft {
  readonly number: string;
  readonly style: Style;
  readonly currency: Currency;
  /** British "and"; not used on a check's amount line, where "and" comes before the cents. */
  readonly and: boolean;
  /** "only" after an amount of money, so nothing can be added after it. */
  readonly only: boolean;
  readonly letterCase: LetterCase;
}

export const defaultDraft = (): WordsDraft => ({ ...codec.defaults });

/** Which options apply in a style: the island disables the others. */
export const usesAnd = (style: Style): boolean => style !== "check";
export const usesOnly = (style: Style): boolean => style === "currency";

interface WordsView {
  /** The words in the chosen letter case. */
  readonly words: string;
  /** The number as it was read, grouped in threes: "1,234.56". */
  readonly read: string;
  /**
   * A point followed by exactly 3 digits in an ungrouped number ("1.500"): read as a decimal,
   * though in much of Europe it groups thousands. Null otherwise.
   */
  readonly pointHint: string | null;
}

export type WordsOutcome =
  | { readonly ok: true; readonly value: ParsedNumber; readonly view: WordsView }
  | { readonly ok: false; readonly error: string };

/** The words for a number already read, in the draft's style, before the letter case. */
function writeWords(value: ParsedNumber, draft: WordsDraft): string {
  const options = { and: draft.and && usesAnd(draft.style) };
  switch (draft.style) {
    case "words":
      return numberWords(value, options);
    case "currency": {
      const words = currencyWords(value, draft.currency, options);
      return draft.only ? `${words} only` : words;
    }
    case "check":
      return checkWords(value, options);
  }
}

const numbers = (locale: Locale) => new Intl.NumberFormat(locale, { numberingSystem: "latn" });

/** Reads the number and writes it out, or says what is wrong with it. */
export function evaluate(draft: WordsDraft, locale: Locale): WordsOutcome {
  const money = draft.style !== "words";
  const parsed = parseNumber(draft.number, money ? MONEY_DECIMALS : MAX_DECIMALS);
  if (!parsed.ok) {
    const key = `nw.error.${parsed.error === "tooManyDecimals" && money ? "cents" : parsed.error}`;
    const max = numbers(locale).format(
      parsed.error === "tooLarge" ? MAX_INTEGER_DIGITS : MAX_DECIMALS,
    );
    const error = t(key as UiKey, { max }, locale);
    // "1.500" as money: in much of Europe that groups thousands, so say what to type for them
    // rather than only asking for the amount to be rounded to a thousandth of it.
    const wide = parsed.error === "tooManyDecimals" ? parseNumber(draft.number) : null;
    const thousands = wide?.ok ? hint(wide.value, locale) : null;
    return { ok: false, error: thousands ? `${error} ${thousands}` : error };
  }
  const value = parsed.value;
  if (money && value.negative) return { ok: false, error: t("nw.error.negative", {}, locale) };
  // A symbol typed in front must match the currency the words name: "£12" never becomes dollars.
  // A check's amount line is in dollars, so only $ goes with it.
  if (value.symbol !== "" && draft.style !== "words") {
    if (draft.style === "check" && value.symbol !== "$") {
      return { ok: false, error: t("nw.error.checkSymbol", { symbol: value.symbol }, locale) };
    }
    if (draft.style === "currency" && value.symbol !== CURRENCY_SYMBOLS[draft.currency]) {
      const currency = t(`nw.currency.${draft.currency}` as UiKey, {}, locale);
      return {
        ok: false,
        error: t("nw.error.symbol", { symbol: value.symbol, currency }, locale),
      };
    }
  }
  const words = letterCase(writeWords(value, draft), draft.letterCase);
  const pointHint = draft.style === "words" ? hint(value, locale) : null;
  return { ok: true, value, view: { words, read: groupedNumber(value), pointHint } };
}

/**
 * An ungrouped number with 1 to 3 digits, not 0, then a point and exactly 3 digits ("1.500"):
 * the thousands it may have meant, "If you meant 1,500, …". Null for any other number.
 */
function hint(value: ParsedNumber, locale: Locale): string | null {
  if (value.grouped || value.fraction.length !== 3) return null;
  if (value.integer === "0" || value.integer.length > 3) return null;
  const thousands = groupedNumber({
    ...value,
    integer: `${value.integer}${value.fraction}`,
    fraction: "",
    symbol: "",
  });
  return t("nw.pointHint", { number: thousands }, locale);
}

/** The draft in a shared link; `invalid` when the link held a value that is not allowed. */
export function readFragment(hash: string): { draft: WordsDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  return { draft: { ...state }, invalid: issues.length > 0 };
}
