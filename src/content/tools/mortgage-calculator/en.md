---
title: "Mortgage Calculator: Monthly Payment, Deposit and Schedule"
description: "Work out your monthly mortgage payment, or home loan repayment, in any currency from the price and deposit. Add local costs and see the full schedule."
h1: "Mortgage Calculator"
subtitle: "Work out the monthly mortgage payment from the home price and down payment, with tax, insurance and other costs shown on their own."
primaryKeyword: "mortgage calculator"
directAnswer: "A mortgage calculator turns a home price, a down payment, an interest rate and a term into a monthly payment. Enter the down payment as an amount or a percentage of the price. It shows principal and interest and adds the property tax, insurance and other monthly costs you enter. An amortization schedule you can download lists every payment."
updated: 2026-11-14
example:
  homePrice: 350000
  downPayment: 20
  downPaymentMode: "percent"
  annualRate: 4.5
  termYears: 25
  propertyTax: 150
  homeInsurance: 40
  otherCosts: 0
  extraPayment: 100
  firstPaymentDate: "2027-01-01"
  currency: "USD"
workedExample:
  inputs:
    - label: "Home price (US dollars)"
      value: "{{example.homePrice}}"
    - label: "Down payment"
      value: "{{example.downPayment}} of the price"
    - label: "Currency"
      value: "{{example.currency}}"
    - label: "Annual interest rate"
      value: "{{example.annualRate}}"
    - label: "Term"
      value: "{{example.termYears}} years"
    - label: "Property tax per month"
      value: "{{example.propertyTax}}"
    - label: "Home insurance per month"
      value: "{{example.homeInsurance}}"
    - label: "Extra payment each month"
      value: "{{example.extraPayment}}"
  results:
    - label: "Total monthly payment"
      value: "{{result.totalMonthlyPayment}}"
    - label: "Principal and interest"
      value: "{{result.payment}}"
    - label: "Monthly costs"
      value: "{{result.monthlyCosts}}"
    - label: "Loan amount"
      value: "{{result.loanAmount}} ({{result.loanToValue}} loan-to-value)"
    - label: "Total interest"
      value: "{{result.totalInterest}}"
    - label: "Payoff date"
      value: "{{result.payoffDate}}"
    - label: "Interest saved by the extra payment"
      value: "{{result.interestSaved}}"
    - label: "Payments saved"
      value: "{{result.periodsSaved}}"
faq:
  - q: "What is included in the total monthly payment?"
    a: "Principal and interest on the loan, plus the property tax, home insurance and other monthly costs you enter. In the example, {{result.payment}} of principal and interest plus {{result.monthlyCosts}} of costs gives {{result.totalMonthlyPayment}}. The extra payment is shown separately, and mortgage insurance is not included."
  - q: "How does a bigger down payment change my mortgage?"
    a: "Every amount you put down is an amount you do not borrow, so the loan, the monthly payment and the total interest all fall. Loan-to-value, the loan as a share of the price, falls too. Change the down payment and compare the results."
  - q: "Is a 25-year or 30-year mortgage better?"
    a: "At the same rate, a 25-year term costs less interest in total, and a 30-year term has a smaller monthly payment. The longer term spreads the loan over more payments, but interest is charged for longer. Run the same mortgage at 25 and 30 years and compare Total interest and the payment."
  - q: "Why is mortgage insurance not in the result?"
    a: "It depends on the country, the lender and the down payment. In Canada, for example, a down payment under 20% of the price typically means buying mortgage loan insurance, added to the mortgage or paid up front. If it is added, enter the down payment as an Amount minus the premium. If it is monthly, use Other monthly costs."
  - q: "What happens when my fixed-rate mortgage ends?"
    a: "If the rate is fixed only for a set period, it then changes to the rate in your contract or a new rate you agree. For the new payment, enter the Payment schedule balance at that date as the Home price, with no down payment, the new rate and the whole years left. For part years, use the loan calculator."
  - q: "How do I enter a yearly property tax or insurance bill?"
    a: "Divide the yearly amount by 12 and enter the result in the monthly field. A bill paid twice a year is divided by 12 the same way, after adding both halves. The calculator adds these costs to each monthly payment but never adds them to the loan or charges interest on them."
  - q: "Is it better to overpay my mortgage or save?"
    a: "Overpaying saves more when your mortgage rate is higher than what your savings earn after tax, but savings stay available for emergencies. Tax relief on mortgage interest, if any, also matters. With {{example.extraPayment}} extra each month, the example saves {{result.interestSaved}} and ends {{result.periodsSaved}} payments early. Check your mortgage terms for overpayment limits or charges first."
---

A {{example.homePrice}} home with {{example.downPayment}} down leaves a {{result.loanAmount}} mortgage. At {{example.annualRate}} over {{example.termYears}} years, principal and interest are {{result.payment}} a month, and the property tax and insurance bring the total to {{result.totalMonthlyPayment}}.

## How to use the calculator

1. Enter the Home price and the Annual interest rate (%). Use the interest rate, not an APR that includes fees.
2. Enter the Down payment (optional), also called a deposit, and choose in Down payment entered as whether it is a Percentage of the price (%) or an Amount.
3. Set the Term (years), from 1 to 40.
4. Add any Property tax per month (optional), Home insurance per month (optional) and Other monthly costs (optional), such as service charges or association fees. To test an overpayment, enter an Extra payment each month (optional).
5. Optionally enter the First payment date, and choose the Currency.
6. Read the Results: the Total monthly payment, Principal and interest, Monthly costs, Loan amount, Total interest and Payoff date. Open the Payment schedule and pick the year in Year shown. Select Download CSV, or Copy link to share the same inputs.

## How it works

The loan amount is the home price minus the down payment. A down payment entered as a percentage is that share of the price, rounded to the currency's minor unit. Loan-to-value is the loan amount as a percentage of the price.

The loan is repaid in monthly payments of principal and interest that stay the same until the last one. Each month, interest is charged on the balance still owed at the annual rate divided by 12, and the rest of the payment repays the loan. The payment is rounded up to the currency's minor unit from the ISO 4217 table, and interest is rounded half up. The last payment pays exactly what is left, so it is never larger than the others and can be smaller. With a high rate and a long term, the mortgage can be paid off before the term ends, as the Payment schedule shows.

The monthly costs are added to each payment to give the total monthly payment. They are not part of the loan: no interest is charged on them, and they are not in the schedule or the CSV. In some countries, such as the United States, the lender collects property tax and insurance with each payment through an escrow account, and the total changes when those bills change. Elsewhere, use these fields for any regular cost you want in the monthly figure, such as service charges.

An extra payment each month goes entirely to the balance. Interest saved and payments saved compare the mortgage with the same mortgage without the extra payment.

## The formula

The monthly principal and interest payment is:

Payment = P × r / (1 − (1 + r)^−n)

- **P** is the loan amount: home price minus down payment.
- **r** is the monthly rate: the annual rate as a decimal divided by 12.
- **n** is the number of months in the term: the term in years × 12.

At a 0% rate the payment is P / n. The total monthly payment is this payment plus property tax, home insurance and other monthly costs. The spreadsheet function PMT gives the same payment before it is rounded up to the minor unit.

## What each figure includes

| Figure | Includes | Leaves out |
| --- | --- | --- |
| Principal and interest | Repayment of the loan amount and the interest on it | Every monthly cost |
| Monthly costs | Property tax, home insurance and other monthly costs you enter | The loan |
| Total monthly payment | Principal and interest plus monthly costs | The extra payment, mortgage insurance |
| Total interest | Interest over the whole schedule | Monthly costs, fees at closing |
| Total paid | Loan amount plus total interest | Down payment, monthly costs |

The worked example borrows {{result.loanAmount}}, {{result.loanToValue}} of the price, and pays {{result.totalInterest}} in interest with the extra payment.

## Limits

- The rate is fixed for the whole term. For a variable or adjustable rate, or a fixed period that ends, run the calculator again with the new rate and the remaining balance.
- Payments are monthly and repay the loan. Interest-only and balloon mortgages are not covered. For payments every two weeks or weekly, use the [loan calculator](/loan-calculator/).
- Mortgage insurance, closing costs, points and tax relief are not included, because they depend on the country and the lender.
- Your lender's offer and contract set the actual rate, fees and payments, so they can differ from these estimates. Lenders may also count days or round differently.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [What is an escrow or impound account?](https://www.consumerfinance.gov/ask-cfpb/what-is-an-escrow-or-impound-account-en-140/) (Consumer Financial Protection Bureau, United States; last reviewed 2026-11-09; accessed 2026-11-14). Supports: part of a monthly mortgage payment can pay property tax and insurance, and the payment changes when those bills change.
- [How much you need for a down payment](https://www.canada.ca/en/financial-consumer-agency/services/mortgages/down-payment.html) (Financial Consumer Agency of Canada; page dated 2025-10-15; accessed 2026-11-14). Supports: in Canada, a down payment under 20% of the price typically means buying mortgage loan insurance, whose premium can be added to the mortgage or paid as a lump sum up front.
- [PMT function](https://support.microsoft.com/en-us/office/pmt-function-0214da64-9a63-4996-bc20-214433fa6441) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the level-payment formula for principal and interest.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-14). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The mortgage is calculated in your browser, and nothing you enter is sent to us. Your inputs are kept in the page address after a # sign. Browsers never send that part to a server, so you can copy the link to share or reopen the same mortgage. The CSV schedule is also made on your device.
