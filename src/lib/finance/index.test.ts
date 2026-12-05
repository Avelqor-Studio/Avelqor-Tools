import { describe, expect, it } from "vitest";
import {
  CURRENCY_CODES,
  type CurrencyChoice,
  type CurrencyCode,
  calculateLoan,
  currencyChoices,
  type Frequency,
  formatMoney,
  fromMinor,
  isCurrencyCode,
  LOAN_NUMBER_RULES,
  type LoanInput,
  type LoanIssue,
  type LoanResult,
  type LoanRow,
  minorDigits,
  PERIODS_PER_YEAR,
  toFixedMinor,
  toMinor,
  validateLoan,
} from "./index";

// The public entry is what the finance tools import: one loan from input to formatted text.
describe("finance public entry", () => {
  it("runs a loan in any listed currency and formats it", () => {
    const currency: CurrencyCode = "KWD";
    const frequency: Frequency = "biweekly";
    const input: LoanInput = {
      principal: LOAN_NUMBER_RULES.principal.min * 1000,
      annualRate: 4.5,
      termMonths: 12,
      frequency,
      currency,
      extraPayment: 0,
      firstPaymentDate: "2027-02-01",
    };
    const issues: LoanIssue[] = validateLoan(input);
    expect(issues).toEqual([]);
    expect(isCurrencyCode(currency)).toBe(true);
    expect(CURRENCY_CODES).toContain(currency);
    expect(PERIODS_PER_YEAR[frequency]).toBe(26);

    const result: LoanResult = calculateLoan(input);
    const last: LoanRow | undefined = result.schedule.at(-1);
    expect(last?.balance).toBe(0);
    expect(toMinor(result.totalPaid, currency)).toBe(
      toMinor(input.principal, currency) + toMinor(result.totalInterest, currency),
    );
    expect(toFixedMinor(result.payment, minorDigits(currency))).toMatch(/^\d+\.\d{3}$/);
    expect(formatMoney(fromMinor(1234, currency), currency, "en")).toMatch(/1\.234/);
  });

  it("offers a selector list", () => {
    const first: CurrencyChoice | undefined = currencyChoices("en")[0];
    expect(first?.name).toBeTruthy();
  });
});
