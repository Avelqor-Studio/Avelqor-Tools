// Public entry of the shared finance model: currencies, CSV and loan amortization. The mortgage,
// car loan and personal loan models (mortgage.ts, car-loan.ts, personal-loan.ts) are imported from
// their own modules, not re-exported here: a page that imports this entry loads every module it
// re-exports, so the loan calculator would ship the three models it never uses.

export { csvText } from "./csv";
export {
  CURRENCY_CODES,
  type CurrencyChoice,
  type CurrencyCode,
  currencyChoices,
  currencyName,
  formatMoney,
  fromMinor,
  isCurrencyCode,
  minorDigits,
  toFixedMinor,
  toMinor,
} from "./currency";
export {
  calculateLoan,
  type Frequency,
  type Issue as LoanIssue,
  isLoanDate,
  type LoanInput,
  type LoanResult,
  type LoanRow,
  NUMBER_RULES as LOAN_NUMBER_RULES,
  onePeriodAfter,
  PERIODS_PER_YEAR,
  validate as validateLoan,
} from "./loan";
export { localeCurrency } from "./locale-currency";
export type { FinanceIssue, NumberRule } from "./rules";
