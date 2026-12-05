// Shared input checks for the models built on the loan engine (mortgage, car loan, personal loan),
// on the compound engine (investment, retirement, savings goal), for margin and markup and for
// inflation. Pure: no DOM, no I/O.

export interface NumberRule {
  readonly min: number;
  readonly max: number;
  /** Most decimals allowed; 0 means a whole number. No limit when absent. */
  readonly decimals?: number;
}

/**
 * `number`: not finite. `range`, `decimals`: outside the field's rule. `choice`: unknown option.
 * `date`: not a real date. `exceeds`: the amounts taken off leave less than the loan engine's
 * smallest principal to borrow, or nothing to receive.
 * `total`: what the inputs add up to is out of range: a loan over the loan engine's maximum, a time
 * to a savings goal under one month.
 * `order`: a value that must come after another one does not (a retirement age below the
 * current age).
 * `zero`: an amount a percentage is taken of is 0 (a margin of a price of 0, a markup on a cost
 * of 0), so the percentage does not exist.
 * `gap`: a month the price index has no value for (the agency did not publish it).
 */
type IssueCode =
  | "number"
  | "range"
  | "decimals"
  | "choice"
  | "date"
  | "exceeds"
  | "total"
  | "order"
  | "zero"
  | "gap";

export interface FinanceIssue<K extends string = string> {
  readonly key: K;
  readonly code: IssueCode;
}

/** The problem with one number against its rule, or undefined when it passes. */
export function numberIssue(
  value: number,
  rule: NumberRule,
): "number" | "range" | "decimals" | undefined {
  if (!Number.isFinite(value)) return "number";
  if (value < rule.min || value > rule.max) return "range";
  if (rule.decimals !== undefined && Number(value.toFixed(rule.decimals)) !== value) {
    return "decimals";
  }
  return undefined;
}

/** A RangeError naming every issue, thrown by the calculate functions on invalid input. */
export function inputError(model: string, issues: readonly FinanceIssue[]): RangeError {
  return new RangeError(
    `${model} input: ${issues.map(({ key, code }) => `"${key}" (${code})`).join("; ")}`,
  );
}
