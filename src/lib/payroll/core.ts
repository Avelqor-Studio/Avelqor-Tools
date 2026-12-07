// Gross-to-net building blocks shared by every country's take-home pay model: exact percentages of
// amounts in whole minor units (pence, cents), progressive bands, the rounding modes payroll rules
// use and the split of a yearly figure into pay periods. A country's model (uk.ts, au.ts) reads its
// figures from its rules file and combines these. Pure: no DOM, no I/O.
//
// - Amounts are BigInt minor units, so a yearly pay of 52,000,000,000 (a weekly 1,000,000,000)
//   times a rate numerator stays exact.
// - Rates are percent decimal strings ("8", "1.85"), turned into exact fractions n / d with a
//   power-of-ten d (rateFraction). Several bands are summed exactly before one rounding.

import { rateFraction } from "../../data/tax-rates/rate";

/** How a computed amount becomes whole minor units. */
type RoundingMode =
  /** To the nearest unit; an exact half goes down. */
  | "half-down"
  /** To the nearest unit; an exact half goes up. */
  | "half-up"
  /** Down to the unit below (never more than the exact amount). */
  | "down";

export interface Rounding {
  readonly mode: RoundingMode;
  /** The unit in minor units: 1n for a penny, 100n for a whole pound. */
  readonly step: bigint;
}

/** An exact fraction n / d, d > 0; n ≥ 0 unless a function says otherwise. */
export interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
}

/** A percent string as an exact fraction of the amount: "8" → 8 / 100, "1.85" → 185 / 10000. */
function percent(rate: string): Fraction {
  const { numerator, denominator } = rateFraction(rate);
  return { n: BigInt(numerator), d: BigInt(denominator) };
}

/** `n / d` minor units, rounded to a whole number of `step`s. n ≥ 0, d > 0. */
export function divideRounded(n: bigint, d: bigint, rounding: Rounding): bigint {
  if (n < 0n || d <= 0n || rounding.step <= 0n) throw new RangeError("divideRounded: bad input");
  const unit = d * rounding.step;
  const whole = n / unit;
  const rest = n % unit;
  const up =
    rounding.mode === "down"
      ? false
      : rounding.mode === "half-up"
        ? 2n * rest >= unit
        : 2n * rest > unit;
  return (up ? whole + 1n : whole) * rounding.step;
}

/** `rate` percent of `amount`, exactly. */
export const percentFraction = (amount: bigint, rate: string): Fraction => {
  const { n, d } = percent(rate);
  return { n: amount * n, d };
};

/** a + b, or a − b with `sign` -1n; the result can be negative. */
export const addFractions = (a: Fraction, b: Fraction, sign: 1n | -1n = 1n): Fraction => ({
  n: a.n * b.d + sign * b.n * a.d,
  d: a.d * b.d,
});

/** The fraction, or 0 when it is negative. */
export const atLeastZero = (value: Fraction): Fraction => (value.n < 0n ? { n: 0n, d: 1n } : value);

/** A fraction of minor units, n ≥ 0, rounded to a whole number of `step`s. */
export const roundFraction = (value: Fraction, rounding: Rounding): bigint =>
  divideRounded(value.n, value.d, rounding);

/** `rate` percent of `amount`, rounded once. */
export const percentOf = (amount: bigint, rate: string, rounding: Rounding): bigint => {
  const { n, d } = percent(rate);
  return divideRounded(amount * n, d, rounding);
};

/** The amount above `floor`, or 0. */
export const above = (amount: bigint, floor: bigint): bigint =>
  amount > floor ? amount - floor : 0n;

/** One band of a progressive schedule: `rate` up to `upTo` (minor units), the last without a limit. */
export interface Band {
  readonly rate: string;
  readonly upTo?: bigint;
}

/** The part of `amount` that falls in each band, in order; the parts add up to `amount`. */
export function bandParts(amount: bigint, bands: readonly Band[]): bigint[] {
  let lower = 0n;
  return bands.map((band, index) => {
    const last = index === bands.length - 1;
    if (!last && band.upTo === undefined) throw new RangeError("only the last band has no limit");
    if (band.upTo !== undefined && band.upTo < lower) throw new RangeError("bands must rise");
    const top = band.upTo === undefined || amount < band.upTo ? amount : band.upTo;
    const part = top > lower ? top - lower : 0n;
    lower = band.upTo ?? lower;
    return part;
  });
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));

/**
 * The tax on `amount` across `bands`: each part at its band's rate, summed exactly and rounded
 * once, so rounding never builds up from band to band.
 */
export function bandTax(
  amount: bigint,
  bands: readonly Band[],
  rounding: Rounding,
): { parts: bigint[]; tax: bigint } {
  const parts = bandParts(amount, bands);
  const fractions = bands.map((band) => percent(band.rate));
  const d = fractions.reduce((lcm, { d: each }) => (lcm * each) / gcd(lcm, each), 1n);
  const n = fractions.reduce(
    (sum, fraction, index) => sum + (parts[index] ?? 0n) * fraction.n * (d / fraction.d),
    0n,
  );
  return { parts, tax: divideRounded(n, d, rounding) };
}

/** A deduction from gross pay for a year, in minor units. */
export interface Deduction<Id extends string = string> {
  readonly id: Id;
  readonly amount: bigint;
}

/** One pay period's figures: gross, each deduction, and the pay left; the deductions add up exactly. */
export interface PeriodFigures<Id extends string = string> {
  readonly gross: bigint;
  readonly deductions: readonly Deduction<Id>[];
  readonly net: bigint;
}

/** Nearest penny, an exact half down: how a yearly figure is shared between pay periods. */
const PERIOD_ROUNDING: Rounding = { mode: "half-down", step: 1n };

/**
 * The yearly figures as one of `periods` equal pay periods (12 for a month, 52 for a week): the
 * gross pay and each deduction divided and rounded to the minor unit, and the net pay as the
 * rounded gross minus the rounded deductions. So each period's lines add up exactly; twelve months
 * can differ from the year by a few minor units.
 */
export function perPeriod<Id extends string>(
  gross: bigint,
  deductions: readonly Deduction<Id>[],
  periods: number,
): PeriodFigures<Id> {
  if (!Number.isInteger(periods) || periods < 1)
    throw new RangeError("periods: a whole number ≥ 1");
  const count = BigInt(periods);
  const share = (amount: bigint) =>
    periods === 1 ? amount : divideRounded(amount, count, PERIOD_ROUNDING);
  const shared = deductions.map(({ id, amount }) => ({ id, amount: share(amount) }));
  const grossShare = share(gross);
  return {
    gross: grossShare,
    deductions: shared,
    net: shared.reduce((net, { amount }) => net - amount, grossShare),
  };
}
