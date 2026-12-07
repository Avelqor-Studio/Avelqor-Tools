---
title: "Personal Loan Calculator: Payment, Fees and True Cost"
description: "Calculate a personal loan payment in any currency, add an upfront fee and see what the loan really costs: total cost and the annual rate including the fee."
h1: "Personal Loan Calculator"
subtitle: "Work out the monthly payment, then see how an upfront fee changes the money you receive, the total cost and the real annual rate."
primaryKeyword: "personal loan calculator"
directAnswer: "A personal loan calculator shows the monthly payment and the true cost of a loan with an upfront fee. Enter the loan amount, the interest rate and the term in months, then the fee as an amount or a percentage. Choose whether the fee is taken from the money you receive or added to the loan, and it shows the total cost and the annual rate including the fee."
updated: 2026-11-14
example:
  amount: 15000
  annualRate: 8.9
  termMonths: 48
  fee: 3
  feeMode: "percent"
  feeTreatment: "deducted"
  firstPaymentDate: "2027-01-05"
  currency: "USD"
workedExample:
  inputs:
    - label: "Loan amount (US dollars)"
      value: "{{example.amount}}"
    - label: "Currency"
      value: "{{example.currency}}"
    - label: "Annual interest rate"
      value: "{{example.annualRate}}"
    - label: "Term"
      value: "{{example.termMonths}} months"
    - label: "Upfront fee"
      value: "{{example.fee}} of the loan amount, taken from the money you receive"
  results:
    - label: "Monthly payment"
      value: "{{result.payment}}"
    - label: "Upfront fee"
      value: "{{result.fee}}"
    - label: "Money you receive"
      value: "{{result.amountReceived}}"
    - label: "Total interest"
      value: "{{result.totalInterest}}"
    - label: "Total cost of the loan (interest plus fee)"
      value: "{{result.totalCost}}"
    - label: "Annual rate with the fee"
      value: "{{result.annualRateWithFee}}"
    - label: "Effective annual rate with the fee"
      value: "{{result.effectiveAnnualRate}}"
    - label: "Payoff date"
      value: "{{result.payoffDate}}"
faq:
  - q: "How does an upfront fee change the cost of a personal loan?"
    a: "An upfront fee makes the loan cost more than its interest rate suggests. If the fee is taken from the loan, you pay interest on money you never receive. If it is added to the loan, you borrow the fee and pay interest on it. In the example, a {{result.fee}} fee raises the annual rate from {{example.annualRate}} to {{result.annualRateWithFee}}."
  - q: "Is it better to have the fee taken from the loan or added to it?"
    a: "It depends on what you compare. A fee taken from the loan leaves you less money. A fee added to the loan is borrowed too, so you receive the full amount and the total cost is a little higher, but the annual rate with the fee is usually slightly lower. Switch How the fee is paid to compare the results."
  - q: "What is the difference between the interest rate and the APR?"
    a: "The interest rate is what the lender charges on the balance. An APR also counts fees charged when the loan is made, such as an origination or processing fee. Compare an APR with another APR, not with an interest rate. Enter the interest rate here, not the APR."
  - q: "Why are there two annual rates with the fee?"
    a: "Both come from the same monthly rate. The annual rate with the fee is that monthly rate × 12, the way the rate you enter is quoted, so you can compare the two directly. The effective annual rate compounds the monthly rate over 12 months, so it is higher. Lenders' official figures follow local rules and can differ slightly."
  - q: "Is a personal loan good for debt consolidation?"
    a: "It can be, if the loan's rate with the fee is lower than the rates on the debts it replaces and no new debt builds up. Enter the offer here, including any upfront fee, and compare its Annual rate with the fee and Total cost of the loan with what your current debts would cost."
  - q: "How much will I actually receive from the loan?"
    a: "If the fee is taken from the loan, you receive the loan amount minus the fee: {{result.amountReceived}} in the example. If the fee is added to the loan, you receive the full loan amount, and the amount you repay grows by the fee. Money you receive in the results shows the figure for your inputs."
---

A personal loan calculator, also called a personal loan EMI or repayment calculator, works out the monthly payment and what the loan costs once its fees are counted. Borrow {{example.amount}} at {{example.annualRate}} for {{example.termMonths}} months and the monthly payment is {{result.payment}}. A {{example.fee}} fee taken from the loan leaves {{result.amountReceived}} in your account, so the loan costs {{result.totalCost}} in interest and the fee, an annual rate of {{result.annualRateWithFee}} with the fee.

## How to use the calculator

1. Enter the Loan amount and the Annual interest rate (%). Use the interest rate, not an APR that already includes the fee.
2. Enter the Term (months).
3. Enter the Upfront fee (optional), also called an origination, arrangement or processing fee. In Fee entered as, choose whether it is a Percentage of the loan amount (%) or an Amount.
4. In How the fee is paid, choose Taken from the money you receive or Added to the loan.
5. Optionally enter the First payment date, and choose the Currency.
6. Read the Results: the Monthly payment, Money you receive, Total cost of the loan and, with a fee, the Annual rate with the fee and the Effective annual rate with the fee. Open the Payment schedule, and select Download CSV or Copy link.

## How it works

A fee taken from the money you receive leaves the loan amount unchanged: you repay the full amount and receive the amount minus the fee. A fee added to the loan is borrowed too: you receive the full amount and repay the amount plus the fee, with interest on both. A fee entered as a percentage is that share of the loan amount, rounded to the currency's minor unit.

The loan is repaid in level monthly payments. Each month, interest is charged on the balance still owed at the annual rate divided by 12, and the last payment pays exactly what is left. The payment is rounded up to the currency's minor unit from the ISO 4217 table and interest is rounded half up, so the last payment is never larger than the others. Over a long term at a high rate, this rounding can also repay the loan a month or more early, and the Payoff date and the Payment schedule show when it ends.

The total cost of the loan is the total interest plus the fee: everything you pay beyond the money you receive.

## The rate with the fee

The calculator finds the monthly rate at which the money you receive equals the value of every payment you make, each discounted back to the day the loan is paid out. This is the internal rate of return of the loan, calculated from the real payments, last payment included.

- **Annual rate with the fee** = monthly rate × 12. Without a fee it equals the interest rate you entered, so the difference is the cost of the fee.
- **Effective annual rate with the fee** = (1 + monthly rate)^12 − 1. It counts interest on interest within the year.

The payment itself is Payment = P × r / (1 − (1 + r)^−n), where P is the amount borrowed, r the annual rate ÷ 12 and n the number of months. The spreadsheet function RATE finds the same kind of rate, and the calculator's tests check it against RATE's published example.

## Where the fee goes

| How the fee is paid | Money you receive | Amount borrowed | Interest charged on the fee |
| --- | --- | --- | --- |
| Taken from the money you receive | Loan amount minus the fee | Loan amount | No, but you pay interest on money you did not receive |
| Added to the loan | Loan amount | Loan amount plus the fee | Yes, for the whole term |
| No fee | Loan amount | Loan amount | No fee |

In the worked example, the {{result.fee}} fee is taken from the loan, so {{result.amountReceived}} is paid out and {{result.amountBorrowed}} is repaid.

## Limits

- The rate is fixed and payments are monthly and level. For payments every two weeks or weekly, use the [loan calculator](/loan-calculator/).
- Only one upfront fee is counted. Monthly fees, insurance, late fees and charges for repaying early are not included.
- The first payment is assumed one month after the loan is paid out. Official APR figures follow local rules for dates and day counts, so they can differ slightly from the rates shown here.
- Your lender's offer and contract set the actual rate, fees and payments, so they can differ from these estimates. Lenders may also count days or round differently.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [What is the difference between a loan interest rate and the APR?](https://www.consumerfinance.gov/ask-cfpb/what-is-the-difference-between-a-loan-interest-rate-and-the-apr-en-733/) (Consumer Financial Protection Bureau, United States; last reviewed 2026-08-28; accessed 2026-11-14). Supports: an APR is the interest rate plus fees such as origination charges, and APRs should be compared with APRs, not with interest rates.
- [Consumer credits and loans](https://europa.eu/youreurope/citizens/consumers/financial-products-and-services/consumer-credits-and-loans/index_en.htm) (Your Europe, European Union; last checked 2026-06-30; accessed 2026-11-14). Supports: in the EU, lenders give a standard document before you sign, with an annual rate that includes interest and other fees.
- [Key Facts Statement (KFS) for Loans & Advances](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12663&Mode=0) (Reserve Bank of India, circular RBI/2024-25/18; dated 2024-04-15; accessed 2026-11-14). Supports: in India, retail loans sanctioned from 2024-10-01 come with a Key Facts Statement whose APR includes the interest rate and all other charges.
- [RATE function](https://support.microsoft.com/en-us/office/rate-function-9f665657-4a7e-4bb7-a030-83fc59e748ce) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the internal-rate method; the worked example on that page is one of the calculator's test cases.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-14). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

Your loan offer stays in your browser: the calculation runs there and nothing you enter is sent to us. The inputs are saved after a # sign in the page address, which browsers never send to a server. Copy the link to share the same offer or to return to it later. The CSV is created on your device as well.
