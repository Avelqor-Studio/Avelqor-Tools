// Shared currency model for every finance tool: the ISO 4217 list, minor units, exact
// conversion between major and minor units, and formatting through Intl. No conversion rates,
// no default currency, no browser APIs outside Intl.

/**
 * Circulating ISO 4217 currencies with their minor unit (decimal places), as one fixed table so a
 * shared link decodes and every schedule rounds the same in every browser. Intl is not used for
 * either: its currency list and its digits differ between engines (ICU 78 gives HUF, IDR, COP,
 * IQD, LBP and ALL 0 digits; ISO 4217 gives 2, 2, 2, 3, 2 and 2). Source: ISO 4217 list one
 * (SIX Group maintenance agency), minor-unit column, List One published 2026-09-17: ANG is
 * withdrawn (XCG replaces it) and VED is listed. Funds, metals and test codes are left out.
 * Entries are in code order.
 */
export const CURRENCY_DIGITS = {
  AED: 2,
  AFN: 2,
  ALL: 2,
  AMD: 2,
  AOA: 2,
  ARS: 2,
  AUD: 2,
  AWG: 2,
  AZN: 2,
  BAM: 2,
  BBD: 2,
  BDT: 2,
  BHD: 3,
  BIF: 0,
  BMD: 2,
  BND: 2,
  BOB: 2,
  BRL: 2,
  BSD: 2,
  BTN: 2,
  BWP: 2,
  BYN: 2,
  BZD: 2,
  CAD: 2,
  CDF: 2,
  CHF: 2,
  CLP: 0,
  CNY: 2,
  COP: 2,
  CRC: 2,
  CUP: 2,
  CVE: 2,
  CZK: 2,
  DJF: 0,
  DKK: 2,
  DOP: 2,
  DZD: 2,
  EGP: 2,
  ERN: 2,
  ETB: 2,
  EUR: 2,
  FJD: 2,
  FKP: 2,
  GBP: 2,
  GEL: 2,
  GHS: 2,
  GIP: 2,
  GMD: 2,
  GNF: 0,
  GTQ: 2,
  GYD: 2,
  HKD: 2,
  HNL: 2,
  HTG: 2,
  HUF: 2,
  IDR: 2,
  ILS: 2,
  INR: 2,
  IQD: 3,
  IRR: 2,
  ISK: 0,
  JMD: 2,
  JOD: 3,
  JPY: 0,
  KES: 2,
  KGS: 2,
  KHR: 2,
  KMF: 0,
  KPW: 2,
  KRW: 0,
  KWD: 3,
  KYD: 2,
  KZT: 2,
  LAK: 2,
  LBP: 2,
  LKR: 2,
  LRD: 2,
  LSL: 2,
  LYD: 3,
  MAD: 2,
  MDL: 2,
  MGA: 2,
  MKD: 2,
  MMK: 2,
  MNT: 2,
  MOP: 2,
  MRU: 2,
  MUR: 2,
  MVR: 2,
  MWK: 2,
  MXN: 2,
  MYR: 2,
  MZN: 2,
  NAD: 2,
  NGN: 2,
  NIO: 2,
  NOK: 2,
  NPR: 2,
  NZD: 2,
  OMR: 3,
  PAB: 2,
  PEN: 2,
  PGK: 2,
  PHP: 2,
  PKR: 2,
  PLN: 2,
  PYG: 0,
  QAR: 2,
  RON: 2,
  RSD: 2,
  RUB: 2,
  RWF: 0,
  SAR: 2,
  SBD: 2,
  SCR: 2,
  SDG: 2,
  SEK: 2,
  SGD: 2,
  SHP: 2,
  SLE: 2,
  SOS: 2,
  SRD: 2,
  SSP: 2,
  STN: 2,
  SVC: 2,
  SYP: 2,
  SZL: 2,
  THB: 2,
  TJS: 2,
  TMT: 2,
  TND: 3,
  TOP: 2,
  TRY: 2,
  TTD: 2,
  TWD: 2,
  TZS: 2,
  UAH: 2,
  UGX: 0,
  USD: 2,
  UYU: 2,
  UZS: 2,
  VED: 2,
  VES: 2,
  VND: 0,
  VUV: 0,
  WST: 2,
  XAF: 0,
  XCD: 2,
  XCG: 2,
  XOF: 0,
  XPF: 0,
  YER: 2,
  ZAR: 2,
  ZMW: 2,
  ZWG: 2,
} as const;

/** The supported ISO 4217 codes, in code order. */
export const CURRENCY_CODES = Object.keys(CURRENCY_DIGITS) as (keyof typeof CURRENCY_DIGITS)[];

export type CurrencyCode = keyof typeof CURRENCY_DIGITS;

const codeSet: ReadonlySet<string> = new Set(CURRENCY_CODES);

export function isCurrencyCode(value: string): value is CurrencyCode {
  return codeSet.has(value);
}

/** Fraction digits of a currency's minor unit (ISO 4217 table above): USD 2, JPY 0, KWD 3. */
export function minorDigits(currency: string): number {
  if (!isCurrencyCode(currency)) throw new RangeError(`Unsupported currency: ${currency}`);
  return CURRENCY_DIGITS[currency];
}

/**
 * An amount in major units as a whole number of minor units (cents, yen, fils). Rounding to 15
 * significant digits first drops float noise, so 1.005 USD is 101 cents as typed, not 100.
 */
export function toMinor(amount: number, currency: string): number {
  return Math.round(Number((amount * 10 ** minorDigits(currency)).toPrecision(15)));
}

/** Whole minor units as an amount in major units. */
export function fromMinor(minor: number, currency: string): number {
  return minor / 10 ** minorDigits(currency);
}

/**
 * An amount rounded up to the currency's minor unit, so paying it is never short (a solved
 * monthly saving). A value within float noise of a whole minor unit counts as that unit, so an
 * exact 100.00 stays 100.00: the tolerance is 1e-7 of a minor unit, or 1e-14 of the value when
 * that is larger. Nothing is trimmed to a fixed number of digits, which would round down large
 * amounts (above about 1e9 in a 3-decimal currency).
 */
export function ceilMinor(value: number, currency: string): number {
  const scaled = value * 10 ** minorDigits(currency);
  const nearest = Math.round(scaled);
  const noise = Math.abs(scaled - nearest) <= Math.max(1e-7, Math.abs(scaled) * 1e-14);
  return fromMinor(noise ? nearest : Math.ceil(scaled), currency);
}

const fixedFormats = new Map<number, Intl.NumberFormat>();

/**
 * The value rounded to `digits` decimals as plain text with a "." separator and no grouping or
 * exponent, for export. Rounds half away from zero on the exact value (Intl `halfExpand`), the
 * rule Intl applies when the island and the build format the same value for display.
 */
export function toFixedMinor(value: number, digits: number): string {
  let format = fixedFormats.get(digits);
  if (!format) {
    format = new Intl.NumberFormat("en-US", {
      useGrouping: false,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      roundingMode: "halfExpand",
    });
    fixedFormats.set(digits, format);
  }
  return format.format(value);
}

/** An amount formatted with the table's minor unit as exact fraction digits, in Western digits. */
export function formatMoney(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: minorDigits(currency),
    maximumFractionDigits: minorDigits(currency),
    numberingSystem: "latn",
  }).format(amount);
}

export interface CurrencyChoice {
  readonly code: CurrencyCode;
  /** The currency's name in `locale`, or the code where Intl has no name. */
  readonly name: string;
}

/** One currency's name in `locale`, or its code where Intl has no name, as in currencyChoices. */
export function currencyName(code: CurrencyCode, locale: string): string {
  return new Intl.DisplayNames(locale, { type: "currency" }).of(code) ?? code;
}

/** Lists by locale: the names and their sort are slow on a phone, and the list never changes. */
const choiceLists = new Map<string, readonly CurrencyChoice[]>();

/** Every currency with its localized name, sorted by name in `locale`, for a selector. */
export function currencyChoices(locale: string): readonly CurrencyChoice[] {
  let list = choiceLists.get(locale);
  if (list === undefined) {
    const names = new Intl.DisplayNames(locale, { type: "currency" });
    const collator = new Intl.Collator(locale);
    list = Object.freeze(
      CURRENCY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort(
        (a, b) => collator.compare(a.name, b.name) || a.code.localeCompare(b.code),
      ),
    );
    choiceLists.set(locale, list);
  }
  return list;
}
