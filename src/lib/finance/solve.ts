// Closed-form money math for the savings family (investment, retirement, savings goal), on the
// compound engine's conventions: one rate per month, contributions at the end (default) or the
// start of each month. These are the spreadsheet functions FV, PMT, NPER and PV written out, and
// their tests check them against the forward simulation and Microsoft's published examples.
// Pure: no DOM, no I/O. Rates are fractions per month unless a name says percent.

import type { Timing } from "./compound";

/** 1 + i: payments at the start of the month earn one more month (spreadsheet type 1). */
const timingFactor = (monthlyRate: number, timing: Timing) =>
  timing === "start" ? 1 + monthlyRate : 1;

/** (1 + i)^m − 1, exact at small rates. */
const growthMinusOne = (monthlyRate: number, months: number) =>
  Math.expm1(months * Math.log1p(monthlyRate));

/**
 * The monthly rate left after a yearly fee taken as a share of the balance: the year's growth
 * factor (1 + r)(1 − f), spread evenly over 12 months. `annualReturn` is an effective annual
 * rate in percent, `annualFee` a percent of the balance a year below 100. With no fee it is the
 * compound engine's `annually` rate.
 */
export function netMonthlyRate(annualReturn: number, annualFee: number): number {
  return Math.expm1((1 / 12) * (Math.log1p(annualReturn / 100) + Math.log1p(-annualFee / 100)));
}

/**
 * The real monthly rate: what money grows by after inflation, in today's money. The year's real
 * factor is (1 + r) / (1 + π) (both effective annual rates in percent), spread evenly over 12
 * months. Below 0 when inflation is above the return.
 */
export function realMonthlyRate(annualReturn: number, annualInflation: number): number {
  return Math.expm1(
    (1 / 12) * (Math.log1p(annualReturn / 100) - Math.log1p(annualInflation / 100)),
  );
}

/** How much prices rise over `months` at an effective annual inflation rate in percent: (1 + π)^(months / 12). */
export function inflationFactor(annualInflation: number, months: number): number {
  return Math.exp((months / 12) * Math.log1p(annualInflation / 100));
}

/** An amount `months` from now in today's money: amount ÷ (1 + π)^(months / 12). */
export function todaysMoney(amount: number, annualInflation: number, months: number): number {
  return amount / inflationFactor(annualInflation, months);
}

export interface Saving {
  /** What is saved already, earning from the first month. */
  readonly initial: number;
  readonly monthlyRate: number;
  readonly timing: Timing;
}

/**
 * The balance after `months` with a level monthly contribution (spreadsheet FV, signs positive):
 * P(1 + i)^m + C·k·((1 + i)^m − 1) / i, k = 1 + i at the start of the month; P + C·m at 0 %.
 */
export function futureValue(saving: Saving, contribution: number, months: number): number {
  const { initial, monthlyRate: i, timing } = saving;
  if (i === 0) return initial + contribution * months;
  const gain = growthMinusOne(i, months);
  return initial * (gain + 1) + (contribution * timingFactor(i, timing) * gain) / i;
}

/**
 * The level monthly contribution that grows to `target` in `months` months (spreadsheet PMT
 * with a future value): (FV − P(1 + i)^m) · i / (((1 + i)^m − 1) · k), or (FV − P) / m at 0 %.
 * 0 when what is saved already reaches the target by then. `months` is at least 1.
 */
export function requiredContribution(saving: Saving, target: number, months: number): number {
  const { initial, monthlyRate: i, timing } = saving;
  if (i === 0) return Math.max(0, (target - initial) / months);
  const gain = growthMinusOne(i, months);
  const shortfall = target - initial * (gain + 1);
  return shortfall <= 0 ? 0 : (shortfall * i) / (gain * timingFactor(i, timing));
}

/**
 * The whole months a level monthly contribution needs to reach `target`: the first month whose
 * end balance is at least the target (spreadsheet NPER rounded up, checked against the closed
 * form so float noise never adds or drops a month). 0 when what is saved already reaches it;
 * null when it is not reached within `maxMonths`. The rate is 0 or more.
 */
export function monthsToTarget(
  saving: Saving,
  contribution: number,
  target: number,
  maxMonths: number,
): number | null {
  const { initial, monthlyRate: i, timing } = saving;
  if (initial >= target) return 0;
  let exact: number;
  if (i === 0) {
    exact = contribution > 0 ? (target - initial) / contribution : Number.POSITIVE_INFINITY;
  } else {
    // (1 + i)^n = (T·i + C·k) / (P·i + C·k)
    const paid = contribution * timingFactor(i, timing);
    exact = Math.log((target * i + paid) / (initial * i + paid)) / Math.log1p(i);
  }
  if (!Number.isFinite(exact) || exact > maxMonths + 1) return null;
  let months = Math.max(1, Math.ceil(exact));
  while (months > 1 && futureValue(saving, contribution, months - 1) >= target) months--;
  while (months <= maxMonths && futureValue(saving, contribution, months) < target) months++;
  return months > maxMonths ? null : months;
}

/**
 * What a level monthly payment for `months` months is worth today at a monthly rate (spreadsheet
 * PV, sign positive): W·(1 − (1 + i)^−m) / i · k, or W·m at 0 %.
 */
export function presentValue(
  payment: number,
  monthlyRate: number,
  months: number,
  timing: Timing,
): number {
  const i = monthlyRate;
  if (i === 0) return payment * months;
  return ((payment * -Math.expm1(-months * Math.log1p(i))) / i) * timingFactor(i, timing);
}

/**
 * How many months a balance pays a level monthly withdrawal before it is used up (spreadsheet
 * NPER with a present value, not rounded): with a = 1 + i and withdrawals taken at the start of
 * the month (k = a) or the end (k = 1), n = −ln(1 − B·i / (W·k)) / ln(a); B / W at 0 %.
 * Infinity when the balance never runs out: no withdrawal, or growth that pays for it. A
 * negative rate (a real return below inflation) always runs out.
 */
export function drawdownMonths(
  balance: number,
  withdrawal: number,
  monthlyRate: number,
  timing: Timing,
): number {
  if (withdrawal <= 0) return Number.POSITIVE_INFINITY;
  if (balance <= 0) return 0;
  const i = monthlyRate;
  if (i === 0) return balance / withdrawal;
  const share = (balance * i) / (withdrawal * timingFactor(i, timing));
  if (share >= 1) return Number.POSITIVE_INFINITY;
  return -Math.log1p(-share) / Math.log1p(i);
}
