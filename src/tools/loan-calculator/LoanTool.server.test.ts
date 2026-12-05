import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import { calculateCarLoan } from "../../lib/finance/car-loan";
import { calculatePersonalLoan } from "../../lib/finance/personal-loan";
import CarLoanCalculator from "../car-loan-calculator/CarLoanCalculator.svelte";
import MortgageCalculator from "../mortgage-calculator/MortgageCalculator.svelte";
import PersonalLoanCalculator from "../personal-loan-calculator/PersonalLoanCalculator.svelte";

// The server render is the page's HTML before hydration: page locale, the locale's currency (USD
// for "en") and no date, since today is only known in the browser.
const usd = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
const anyDate = "2027-01-01";

const cases = [
  {
    name: "mortgage",
    island: MortgageCalculator,
    primary: ["totalMonthlyPayment", "$1,546.33"],
    labels: [
      "Home price",
      "Down payment (optional)",
      "Down payment entered as",
      "Term (years)",
      "Property tax per month (optional)",
      "Home insurance per month (optional)",
      "Other monthly costs (optional)",
      "Extra payment each month (optional)",
    ],
  },
  {
    name: "personal loan",
    island: PersonalLoanCalculator,
    primary: [
      "payment",
      usd.format(
        calculatePersonalLoan({
          amount: 10_000,
          annualRate: 10,
          termMonths: 36,
          fee: 0,
          feeMode: "percent",
          feeTreatment: "deducted",
          firstPaymentDate: anyDate,
          currency: "USD",
        }).loan.payment,
      ),
    ],
    labels: ["Loan amount", "Term (months)", "Upfront fee (optional)", "How the fee is paid"],
  },
  {
    name: "car loan",
    island: CarLoanCalculator,
    primary: [
      "payment",
      usd.format(
        calculateCarLoan({
          vehiclePrice: 30_000,
          downPayment: 3_000,
          tradeIn: 0,
          salesTaxRate: 0,
          taxBase: "price",
          annualRate: 7,
          termMonths: 60,
          firstPaymentDate: anyDate,
          currency: "USD",
        }).loan.payment,
      ),
    ],
    labels: [
      "Vehicle price",
      "Trade-in value (optional)",
      "Sales tax (%, optional)",
      "Sales tax is charged on",
    ],
  },
] as const;

describe.each(cases)("$name island (server render)", ({ island, primary, labels }) => {
  const { body } = render(island, { props: { locale: "en" } });

  it("shows the default results and no date", () => {
    const [key, value] = primary;
    expect(body).toMatch(new RegExp(`data-result="${key}"[^>]*>${value.replace("$", "\\$")}<`));
    expect(body).toMatch(/data-result="payoffDate"[^>]*>–</);
  });

  it("labels every control, the shared ones included", () => {
    for (const label of [
      ...labels,
      "Annual interest rate (%)",
      "First payment date (optional)",
      "Currency",
    ]) {
      expect(body).toContain(`>${label}`);
    }
  });

  it("leaves the YMYL notice to ToolLayout", () => {
    expect(body).not.toContain("not financial advice");
  });
});
