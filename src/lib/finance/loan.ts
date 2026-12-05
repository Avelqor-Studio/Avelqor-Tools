// Level-payment loan amortization. Pure: no DOM, no I/O. Every amount is handled as a whole
// number of the currency's minor units, so each payment is exact to the minor unit and the
// schedule adds up to principal plus interest with no float drift. The annual rate is nominal,
// compounded once per payment period. The level payment is rounded up to the minor unit, so the
// last payment is never larger than the others (it can be smaller, or come a period early).

import { fromMinor, isCurrencyCode, toMinor } from "./currency";

export const PERIODS_PER_YEAR = { monthly: 12, biweekly: 26, weekly: 52 } as const;

export type Frequency = keyof typeof PERIODS_PER_YEAR;

export interface LoanInput {
  /** Amount borrowed, in major units of `currency`. */
  readonly principal: number;
  /** Nominal annual rate in percent: 6 means 6 %. 0 is allowed. */
  readonly annualRate: number;
  /** Term in whole months. Periods = months × periods per year ÷ 12, at least 1. */
  readonly termMonths: number;
  readonly frequency: Frequency;
  /** ISO 4217 code from CURRENCY_CODES. */
  readonly currency: string;
  /** Fixed extra amount paid with every regular payment, in major units; 0 for none. */
  readonly extraPayment: number;
  /** Date of the first payment, `YYYY-MM-DD`. Monthly dates keep this day of the month. */
  readonly firstPaymentDate: string;
}

type NumberKey = "principal" | "annualRate" | "termMonths" | "extraPayment";

interface NumberRule {
  readonly min: number;
  readonly max: number;
  /** Most decimals allowed; 0 means a whole number. No limit when absent. */
  readonly decimals?: number;
}

export const NUMBER_RULES: Readonly<Record<NumberKey, NumberRule>> = {
  principal: { min: 0.01, max: 10_000_000_000 },
  annualRate: { min: 0, max: 100, decimals: 3 },
  termMonths: { min: 1, max: 1200, decimals: 0 },
  extraPayment: { min: 0, max: 10_000_000_000 },
};

/** `number`: not finite. `range`, `decimals`: outside NUMBER_RULES. `choice`: unknown option. `date`: not a real date. */
type IssueCode = "number" | "range" | "decimals" | "choice" | "date";

export interface Issue {
  readonly key: keyof LoanInput;
  readonly code: IssueCode;
}

/**
 * The smallest loan the engine takes, in whole minor units of `currency`: the 0.01 minimum
 * (10 fils in KWD), and never less than 1 (0.01 rounds to 0 yen in JPY, and a loan of 0 cannot be
 * amortized). `currency` must be a code from CURRENCY_CODES.
 */
export function smallestLoanMinor(currency: string): number {
  return Math.max(1, toMinor(NUMBER_RULES.principal.min, currency));
}

/** Every invalid input, in input order; empty when the input is valid. */
export function validate(input: LoanInput): Issue[] {
  const issues: Issue[] = [];
  for (const [key, rule] of Object.entries(NUMBER_RULES) as [NumberKey, NumberRule][]) {
    const value = input[key];
    if (!Number.isFinite(value)) issues.push({ key, code: "number" });
    else if (value < rule.min || value > rule.max) issues.push({ key, code: "range" });
    else if (rule.decimals !== undefined && Number(value.toFixed(rule.decimals)) !== value) {
      issues.push({ key, code: "decimals" });
    } else if (
      // An amount that rounds below the smallest loan (0.4 in JPY is 0 yen) can't be amortized.
      key === "principal" &&
      isCurrencyCode(input.currency) &&
      toMinor(value, input.currency) < smallestLoanMinor(input.currency)
    ) {
      issues.push({ key, code: "range" });
    }
  }
  if (!Object.hasOwn(PERIODS_PER_YEAR, input.frequency)) {
    issues.push({ key: "frequency", code: "choice" });
  }
  if (!isCurrencyCode(input.currency)) issues.push({ key: "currency", code: "choice" });
  if (parseDate(input.firstPaymentDate) === undefined) {
    issues.push({ key: "firstPaymentDate", code: "date" });
  }
  return issues;
}

function describe({ key, code }: Issue): string {
  if (key === "frequency") {
    return `"frequency" must be one of ${Object.keys(PERIODS_PER_YEAR).join(", ")}`;
  }
  if (key === "currency") return `"currency" must be an ISO 4217 code from CURRENCY_CODES`;
  if (key === "firstPaymentDate") return `"firstPaymentDate" must be a real date as YYYY-MM-DD`;
  const { min, max, decimals } = NUMBER_RULES[key];
  if (code === "decimals") {
    return decimals === 0
      ? `"${key}" must be a whole number`
      : `"${key}" allows at most ${decimals} decimals`;
  }
  return `"${key}" must be a number from ${min} to ${max}`;
}

// --- Dates: UTC calendar days, so the time zone never shifts a payment ----------------------

interface Day {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function parseDate(text: string): Day | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  const real =
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day;
  return real ? { year, month, day } : undefined;
}

/** The payment date of period `index` (0 = first). Months clamp to the month's last day. */
function paymentDate(first: Day, frequency: Frequency, index: number): string {
  if (frequency === "monthly") {
    const months = first.month - 1 + index;
    const year = first.year + Math.floor(months / 12);
    const month = months % 12;
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(first.day, last))).toISOString().slice(0, 10);
  }
  const step = frequency === "biweekly" ? 14 : 7;
  return new Date(Date.UTC(first.year, first.month - 1, first.day + step * index))
    .toISOString()
    .slice(0, 10);
}

/** True when `text` is a real calendar date written `YYYY-MM-DD`. */
export function isLoanDate(text: string): boolean {
  return parseDate(text) !== undefined;
}

/** The date one payment period after `day` (`YYYY-MM-DD`, a real date): the default first payment. */
export function onePeriodAfter(day: string, frequency: Frequency): string {
  const first = parseDate(day);
  if (first === undefined) throw new RangeError(`"${day}" must be a real date as YYYY-MM-DD`);
  return paymentDate(first, frequency, 1);
}

// --- Engine ---------------------------------------------------------------------------------

export interface LoanRow {
  /** 1-based payment number. */
  readonly period: number;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  /** Everything paid this period, extra included. */
  readonly payment: number;
  readonly interest: number;
  /** The part of `payment` that reduces the balance. */
  readonly principal: number;
  /** The part of `payment` that is the optional extra amount. */
  readonly extra: number;
  /** Balance after this payment; 0 on the last row. */
  readonly balance: number;
}

export interface LoanResult {
  /** The regular payment per period, without extra. The last payment is never larger. */
  readonly payment: number;
  /** Payments in the schedule: fewer than `scheduledPeriods` when an extra payment shortens it. */
  readonly periods: number;
  /** Payments of the same loan without any extra payment. */
  readonly scheduledPeriods: number;
  /** The amount of the last payment, which absorbs the rounding remainder: at most `payment` plus the extra. */
  readonly finalPayment: number;
  readonly totalInterest: number;
  /** Principal plus total interest: the sum of every payment. */
  readonly totalPaid: number;
  readonly payoffDate: string;
  /** Interest avoided against the same loan without the extra payment; 0 without extra. */
  readonly interestSaved: number;
  /** Payments avoided against the same loan without the extra payment; 0 without extra. */
  readonly periodsSaved: number;
  readonly schedule: readonly LoanRow[];
}

interface MinorRow {
  readonly payment: number;
  readonly interest: number;
  readonly extra: number;
  readonly balance: number;
}

/** The level payment in minor units: P·r / (1 − (1 + r)^−n), or P / n at 0 %, rounded up. */
function levelPayment(principal: number, rate: number, periods: number): number {
  if (rate === 0) return Math.ceil(principal / periods);
  return Math.ceil((principal * rate) / -Math.expm1(-periods * Math.log1p(rate)));
}

/**
 * Pays the loan down one period at a time. Interest each period is the balance times the
 * period rate, rounded half up to a minor unit. A payment is the level amount plus the extra;
 * the payment that clears the balance (the last scheduled period, or an earlier one when the
 * balance is smaller than a payment) pays exactly what is owed, which is where the rounding
 * remainder goes.
 */
function amortize(
  principal: number,
  rate: number,
  periods: number,
  payment: number,
  extra: number,
): MinorRow[] {
  const rows: MinorRow[] = [];
  let balance = principal;
  for (let period = 1; period <= periods && balance > 0; period++) {
    const interest = Math.round(balance * rate);
    const owed = balance + interest;
    const scheduled = payment + extra;
    const paid = period === periods || scheduled >= owed ? owed : scheduled;
    balance = owed - paid;
    rows.push({
      payment: paid,
      interest,
      extra: Math.min(extra, Math.max(0, paid - payment)),
      balance,
    });
  }
  return rows;
}

function totalInterest(rows: readonly MinorRow[]): number {
  return rows.reduce((total, row) => total + row.interest, 0);
}

/** Builds the schedule. Throws a RangeError naming every invalid input. */
export function calculateLoan(input: LoanInput): LoanResult {
  const issues = validate(input);
  if (issues.length > 0) {
    throw new RangeError(`Loan input: ${issues.map(describe).join("; ")}`);
  }
  const { currency, frequency } = input;
  const perYear = PERIODS_PER_YEAR[frequency];
  const periods = Math.max(1, Math.round((input.termMonths * perYear) / 12));
  const rate = input.annualRate / 100 / perYear;
  const principal = toMinor(input.principal, currency);
  const extra = toMinor(input.extraPayment, currency);
  // Interest is rounded half up each period, so it can run up to half a minor unit above the
  // exact figure, and at high rates over long terms that drift compounds. A payment at least half
  // a unit above the exact one outweighs it, so the last payment cannot exceed the others. The
  // rounded-up payment is above the exact one by less than a unit. When that is not enough
  // (300,000 at 100 % over 1200 months), one more unit puts it at least half a unit above the
  // exact payment, which outweighs the at most half a unit of interest rounding each period.
  let payment = levelPayment(principal, rate, periods);
  let base = amortize(principal, rate, periods, payment, 0);
  while ((base[base.length - 1] as MinorRow).payment > payment) {
    payment += 1;
    base = amortize(principal, rate, periods, payment, 0);
  }
  const rows = extra === 0 ? base : amortize(principal, rate, periods, payment, extra);
  const interest = totalInterest(rows);
  const first = parseDate(input.firstPaymentDate) as Day;
  const major = (minor: number): number => fromMinor(minor, currency);

  const schedule = rows.map(
    (row, index): LoanRow => ({
      period: index + 1,
      date: paymentDate(first, frequency, index),
      payment: major(row.payment),
      interest: major(row.interest),
      principal: major(row.payment - row.interest),
      extra: major(row.extra),
      balance: major(row.balance),
    }),
  );
  const last = schedule[schedule.length - 1] as LoanRow;

  return {
    payment: major(payment),
    periods: rows.length,
    scheduledPeriods: base.length,
    finalPayment: last.payment,
    totalInterest: major(interest),
    totalPaid: major(principal + interest),
    payoffDate: last.date,
    interestSaved: major(totalInterest(base) - interest),
    periodsSaved: base.length - rows.length,
    schedule,
  };
}
