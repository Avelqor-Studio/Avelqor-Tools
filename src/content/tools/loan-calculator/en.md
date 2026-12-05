---
title: "Loan Calculator: Payment, Interest and Amortization Schedule"
description: "Calculate your loan payment, total interest and payoff date in any currency. See the full amortization schedule, test an extra payment and download it as CSV."
h1: "Loan Calculator"
subtitle: "Work out your payment, the total interest and the payoff date, then see every payment in a schedule."
primaryKeyword: "loan calculator"
directAnswer: "A loan calculator turns a loan amount, an annual interest rate and a term into a regular payment. Enter the three numbers and choose how often you pay. It then shows the payment, the total interest, the total you repay and the payoff date. An optional extra payment shows how much interest and how many payments you save, and an amortization schedule lists every payment."
updated: 2026-11-14
example:
  principal: 20000
  annualRate: 6
  years: 5
  months: 0
  frequency: "monthly"
  extraPayment: 100
  firstPaymentDate: "2027-01-15"
  currency: "USD"
workedExample:
  inputs:
    - label: "Loan amount"
      value: "{{example.principal}}"
    - label: "Currency"
      value: "{{example.currency}}"
    - label: "Annual interest rate"
      value: "{{example.annualRate}}"
    - label: "Term"
      value: "{{example.years}} years"
    - label: "Payment frequency"
      value: "{{example.frequency}}"
    - label: "Extra payment each period"
      value: "{{example.extraPayment}}"
    - label: "First payment date"
      value: "{{example.firstPaymentDate}}"
  results:
    - label: "Regular payment"
      value: "{{result.payment}}"
    - label: "Last payment"
      value: "{{result.finalPayment}}"
    - label: "Total interest"
      value: "{{result.totalInterest}}"
    - label: "Total paid"
      value: "{{result.totalPaid}}"
    - label: "Number of payments"
      value: "{{result.periods}}"
    - label: "Payoff date"
      value: "{{result.payoffDate}}"
    - label: "Interest saved by the extra payment"
      value: "{{result.interestSaved}}"
    - label: "Payments saved"
      value: "{{result.periodsSaved}}"
faq:
  - q: "How is a loan payment calculated?"
    a: "The regular payment is the same every period, and the last payment clears what is left. It depends on the loan amount, the rate for one payment period and the number of payments. For {{example.principal}} at {{example.annualRate}} over {{example.years}} years, the regular payment is {{result.payment}}, and the extra payment of {{example.extraPayment}} is added on top."
  - q: "Why does more of each early payment go to interest?"
    a: "Interest for each period is charged on the balance still owed, and the balance is largest at the start. So early payments carry the most interest, and each payment shifts more toward principal. On long loans or at high rates, most of an early payment can be interest. The amortization schedule shows the split for every payment."
  - q: "What happens to my loan if I add an extra payment each period?"
    a: "Extra amounts go straight to the balance, so the loan ends sooner. With {{example.extraPayment}} extra each period, the example ends after {{result.periods}} payments instead of {{result.scheduledPeriods}} and saves {{result.interestSaved}} in interest. Some loans charge for early repayment. In the European Union you have the right to repay most consumer credit early, but the lender may ask for limited compensation."
  - q: "Do weekly or every-two-weeks payments change the result?"
    a: "Only slightly. For every two weeks (fortnightly) or weekly, the calculator divides the annual rate by 26 or 52 and recalculates a level payment for the same term, which lowers total interest slightly. Paying half the monthly payment every two weeks is different: it adds one extra monthly payment a year. Test that with the Extra payment field."
  - q: "Why is my lender's payment different from the result?"
    a: "Lenders can differ in how they count days, round and treat the first period, and some include fees, insurance or taxes in the payment. This calculator leaves those out and uses a fixed rate with level payments. Enter the nominal annual rate, not an APR: an APR includes some fees, so it would overstate the payment."
  - q: "Can I enter a flat interest rate in this calculator?"
    a: "No. This calculator charges each period's interest only on the balance still owed (reducing balance). A flat rate charges interest on the original amount for the whole term, so the same quoted number costs more as a flat rate. If a lender quotes a flat rate, ask for the equivalent reducing-balance annual rate and enter that."
  - q: "How do I calculate a loan payment in Excel or Google Sheets?"
    a: "Use the PMT function: enter =-PMT(rate/12, years*12, amount) for monthly payments. Divide the annual rate by the number of payments a year and multiply the years by the same number. The schedule's CSV download opens in both programs, so you can compare the two line by line."
  - q: "Can this calculator handle a variable rate or an interest-only loan?"
    a: "No. It uses one fixed rate for the whole term and level payments, with a last payment that clears the balance. For a variable rate, run it again with the new rate and the remaining balance and term. An interest-only period needs a different calculation."
---

Borrow {{example.principal}} at {{example.annualRate}} for {{example.years}} years and the regular payment is {{result.payment}}. Adding {{example.extraPayment}} to every payment clears the loan on {{result.payoffDate}}, {{result.periodsSaved}} payments early, and saves {{result.interestSaved}} in interest.

## How to use the calculator

1. Enter the Loan amount and the Annual interest rate (%).
2. Set the loan term in Years, and add Extra months (optional) if it is not a whole number of years.
3. Choose the Payment frequency: monthly, every two weeks or weekly.
4. To test an overpayment, enter an Extra payment each period (optional). Optionally enter the First payment date, and choose the Currency.
5. Read the Results: the payment, Total interest, Total paid, Payoff date and Number of payments. With an extra payment you also see Interest saved and Payments saved.
6. Open the Payment schedule (the amortization schedule) and pick the year in Year shown. Select Download CSV for every payment, or Copy link to share the same inputs.

## How it works

The calculator works out a level payment. The rate for one payment period is the annual rate divided by the number of payments in a year: 12, 26 or 52. The payment is set for the term in months times the payments a year, divided by 12 and rounded to a whole number of payments. In some countries the regular payment is called an EMI (equated monthly installment) or a repayment.

Each period it charges interest on the remaining balance, takes that interest out of the payment and uses the rest to repay principal. The last payment pays exactly what is still owed. The regular payment is rounded up to the currency's minor unit, and raised by one more unit when that is still not enough, so the last payment is never larger than the others. Without an extra payment it is often a little smaller, and the difference grows with the rate and the term. At high rates or over very long terms the loan can end before the full term. The Payment schedule shows the exact last payment and the payoff date. With an extra payment the loan ends early, so the last payment is usually much smaller. Amounts use the currency's minor unit from the ISO 4217 table: two decimals for most currencies, three for currencies such as KWD and none for currencies such as JPY. Interest is rounded half up to that unit.

An extra payment is added to every regular payment and goes entirely to principal. Interest saved and payments saved compare the schedule with the same loan without the extra payment.

The payment schedule, also called an amortization schedule, lists every payment with its date, the amount, the part that repays principal, the interest, any extra payment and the balance after it.

Payment dates are calendar days in UTC, so your time zone never shifts a date. Monthly payments keep the day of the month of the first payment and fall on the last day of shorter months. Every-two-weeks and weekly payments step 14 and 7 days.

## The formula

The level payment is:

Payment = P × r / (1 − (1 + r)^−n)

- **P** is the loan amount.
- **r** is the rate for one payment period: the annual rate as a decimal divided by payments a year (for monthly payments, divide the annual rate by 12).
- **n** is the number of payments in the term.

At a 0% rate there is no interest, and the payment is P / n. The interest in each period is the balance before the payment times r. This is the same calculation as the spreadsheet function PMT before the payment is rounded up to the minor unit. The calculator's tests check these cases against independent values.

## Payment frequency

| Payment frequency | Payments a year | Rate for one period | Payment dates |
| --- | --- | --- | --- |
| Monthly | 12 | annual rate ÷ 12 | Same day each month, or the last day of a shorter month |
| Every two weeks (fortnightly) | 26 | annual rate ÷ 26 | Every 14 days |
| Weekly | 52 | annual rate ÷ 52 | Every 7 days |

The worked example pays monthly: {{example.principal}} is repaid in {{result.scheduledPeriods}} payments of {{result.payment}} without the extra payment. The last of them is a little smaller.

## What the calculator assumes

- The rate is a fixed nominal annual rate, compounded once per payment period.
- Payments are level. The first one falls on the First payment date you enter, or one payment period after today when you leave it empty.
- Fees, insurance, taxes and penalties are not included.
- The currency list changes only how amounts are written. It does not convert money.
- Your lender's offer and contract set the actual rate, fees and payments, so they can differ from these estimates. Lenders may also count days or round differently.
- Results are estimates for planning. They are not financial advice.

## Sources

- [What is a prepayment penalty?](https://www.consumerfinance.gov/ask-cfpb/what-is-a-prepayment-penalty-en-1957/) (Consumer Financial Protection Bureau, United States; last reviewed 2024-09-11; accessed 2026-11-14). Supports: some loans charge a prepayment penalty.
- [Consumer credits and loans](https://europa.eu/youreurope/citizens/consumers/financial-products-and-services/consumer-credits-and-loans/index_en.htm) (Your Europe, European Union; last checked 2026-06-30; accessed 2026-11-14). Supports: the right to repay consumer credit early in the European Union, and the lender's compensation, which the law caps.
- [PMT function](https://support.microsoft.com/en-us/office/pmt-function-0214da64-9a63-4996-bc20-214433fa6441) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the level-payment formula.
- [PMT](https://support.google.com/docs/answer/3093185) (Google Docs Editors Help; no date on the page; accessed 2026-11-14). Supports: the same PMT function in Google Sheets.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-14). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it. The CSV is built on your device too.
