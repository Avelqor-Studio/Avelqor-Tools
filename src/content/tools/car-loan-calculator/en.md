---
title: "Car Loan Calculator: Auto Loan Payment with Trade-In and Tax"
description: "Calculate your car loan payment in any currency from the vehicle price, down payment, trade-in and sales tax. See the amount financed and every monthly payment."
h1: "Car Loan Calculator"
subtitle: "Work out the amount financed and the monthly payment on a car from its price, down payment, trade-in and any sales tax."
primaryKeyword: "car loan calculator"
directAnswer: "A car loan calculator works out the monthly payment on an auto loan from the vehicle price. Enter the price, your down payment, the value of any trade-in and the sales tax rate, then the interest rate and the term in months. It shows the amount financed, the monthly payment, the total interest and the total cost of the car, with every payment in a schedule."
updated: 2026-11-14
example:
  vehiclePrice: 32000
  downPayment: 4000
  tradeIn: 6000
  salesTaxRate: 6.5
  taxBase: "afterTradeIn"
  annualRate: 7.5
  termMonths: 60
  firstPaymentDate: "2027-01-15"
  currency: "USD"
workedExample:
  inputs:
    - label: "Vehicle price"
      value: "{{example.vehiclePrice}}"
    - label: "Currency"
      value: "{{example.currency}}"
    - label: "Down payment"
      value: "{{example.downPayment}}"
    - label: "Trade-in value"
      value: "{{example.tradeIn}}"
    - label: "Sales tax"
      value: "{{example.salesTaxRate}} of the price minus the trade-in"
    - label: "Annual interest rate"
      value: "{{example.annualRate}}"
    - label: "Term"
      value: "{{example.termMonths}} months"
    - label: "First payment date"
      value: "{{example.firstPaymentDate}}"
  results:
    - label: "Monthly payment"
      value: "{{result.payment}}"
    - label: "Sales tax"
      value: "{{result.salesTax}}"
    - label: "Amount financed"
      value: "{{result.amountFinanced}}"
    - label: "Total interest"
      value: "{{result.totalInterest}}"
    - label: "Total paid on the loan"
      value: "{{result.totalPaid}}"
    - label: "Total cost of the car (price, tax and interest)"
      value: "{{result.totalCost}}"
    - label: "Number of payments"
      value: "{{result.periods}}"
    - label: "Payoff date"
      value: "{{result.payoffDate}}"
faq:
  - q: "How is the amount financed on a car worked out?"
    a: "Start with the vehicle price, add the sales tax, then take away your down payment and the trade-in value. What is left is the loan. In the example, {{example.vehiclePrice}} plus {{result.salesTax}} tax, minus {{example.downPayment}} down and a {{example.tradeIn}} trade-in, leaves {{result.amountFinanced}} to finance."
  - q: "Does my trade-in reduce the sales tax?"
    a: "It depends on where you buy. Choose the matching option in Sales tax is charged on, or ask the seller. If the price already includes a tax such as VAT or GST, leave Sales tax empty."
  - q: "What if I still owe money on the car I am trading in?"
    a: "Enter the trade-in value minus what you still owe. If you owe more than the car is worth (negative equity), enter 0 and add the shortfall to the vehicle price, which raises what you borrow and the interest you pay. With sales tax on the price minus the trade-in, the tax shown can then exceed the seller's figure."
  - q: "Is a 5-year or 7-year car loan better?"
    a: "A longer term lowers the monthly payment, but you pay interest for more months, so the car costs more overall, and you can owe more than the car is worth for longer. Try 60 and 84 months here and compare the monthly payment with the Total cost of the car."
  - q: "What is a balloon payment on a car loan?"
    a: "A balloon (or residual) payment is a lump sum due at the end of the loan. Regular payments repay only part of the loan, so they are lower, but interest is charged on the balloon for the whole term, so the total cost is generally higher. This calculator has no balloon: it repays the loan in full with level payments."
  - q: "How much should I put down on a car?"
    a: "There is no single right amount. Every amount you put down is an amount you do not borrow, so the monthly payment and the total interest both fall. Change the Down payment here to see how much each step saves, and keep enough savings for other costs."
  - q: "Why is the dealer's monthly payment different?"
    a: "A dealer's figure may include fees, add-ons such as extended warranties, a different rate or a different first payment date. Ask for the price, the amount financed and the rate in writing, then enter them here. Compare offers from banks, credit unions and the dealer before you sign."
---

A car loan calculator, also called an auto loan calculator or car payment calculator, turns the price of a car into the loan you need and its monthly payment. A {{example.vehiclePrice}} car with {{example.downPayment}} down and a {{example.tradeIn}} trade-in, taxed at {{example.salesTaxRate}} on the price minus the trade-in, leaves {{result.amountFinanced}} to finance. Over {{example.termMonths}} months at {{example.annualRate}}, the monthly payment is {{result.payment}}, and the car costs {{result.totalCost}} with tax and interest.

## How to use the calculator

1. Enter the Vehicle price and the Annual interest rate (%). Use the interest rate, not an APR that includes fees.
2. Enter your Down payment (optional) and Trade-in value (optional).
3. If tax is added to the price, enter the Sales tax (%, optional) and choose in Sales tax is charged on whether it applies to The full price or The price minus the trade-in. Leave it empty if the price already includes tax.
4. Enter the Term (months).
5. Optionally enter the First payment date, and choose the Currency.
6. Read the Results: the Monthly payment, Amount financed, Sales tax, Total interest and Total cost of the car. Open the Payment schedule, and select Download CSV or Copy link.

## How it works

The sales tax is the tax rate times either the full price or the price minus the trade-in, rounded half up to the currency's minor unit. The amount financed is the price plus the tax, minus the down payment and the trade-in value.

The amount financed is paid back in level monthly payments. Interest for each month is the balance still owed times the annual rate divided by 12, and the last payment clears what is left. Payments are rounded up and interest half up to the currency's minor unit (ISO 4217), so the last payment is never larger than the rest. For a very small amount or a very high rate, the rounded-up payment can even clear the loan months before the term you chose; Number of payments and Payoff date in the results show when it ends.

The total cost of the car is the price plus the tax plus the total interest. It is what the down payment, the trade-in and every loan payment add up to.

## The formula

Amount financed = price + sales tax − down payment − trade-in value

Payment = P × r / (1 − (1 + r)^−n)

- **P** is the amount financed.
- **r** is the monthly rate: the annual rate as a decimal divided by 12.
- **n** is the term in months.

At a 0% rate the payment is P / n. The spreadsheet function PMT gives the same payment before it is rounded up to the minor unit.

## Sales tax and the trade-in

| Sales tax is charged on | Taxed amount | Sales tax |
| --- | --- | --- |
| The full price | Vehicle price | Tax rate × vehicle price |
| The price minus the trade-in | Vehicle price minus trade-in value | Tax rate × (vehicle price − trade-in value) |
| No sales tax (price includes VAT or GST) | Nothing extra | None |

The worked example taxes the price minus the trade-in: {{result.salesTax}} of tax on a {{example.vehiclePrice}} car.

## Limits

- The rate is fixed and payments are monthly and level. For payments every two weeks or weekly, use the [loan calculator](/loan-calculator/).
- Registration, title, documentation and dealer fees, add-ons and insurance are not included. If you finance them, add them to the vehicle price.
- Balloon-payment contracts, leases and contracts with a final purchase option are not covered.
- Negative equity (owing more on a trade-in than it is worth) can only be approximated: add the shortfall to the vehicle price. With sales tax, that taxes the shortfall too, so the result is slightly high.
- The lender's or dealer's offer and contract set the actual rate, fees and payments, so they can differ from these estimates. Lenders may also count days or round differently.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [Take control of your auto loan: A step-by-step guide](https://files.consumerfinance.gov/f/documents/cfpb_auto_loan_guide.pdf) (Consumer Financial Protection Bureau, United States; published March 2024; accessed 2026-11-14). Supports: a larger down payment lowers the total cost; longer loans can mean more interest and a longer risk of negative equity; get loan quotes from banks, credit unions and other lenders, and compare them with the dealer's financing; add-ons such as extended warranties can be added to the loan.
- [Should I trade in my car if it's not paid off?](https://www.consumerfinance.gov/ask-cfpb/should-i-trade-in-my-car-if-its-not-paid-off-en-2045/) (Consumer Financial Protection Bureau, United States; last reviewed 2023-09-12; accessed 2026-11-14). Supports: owing more than the trade-in value is negative equity, and rolling it into a new loan increases the total loan cost and the interest.
- [Car loans](https://moneysmart.gov.au/loans/car-loans) (Moneysmart, Australian Securities and Investments Commission; last updated 2026-06-24; accessed 2026-11-14). Supports: a balloon, or residual, payment is a lump sum at the end of the loan; it makes regular payments smaller, but the total cost of the loan is generally higher.
- [PMT function](https://support.microsoft.com/en-us/office/pmt-function-0214da64-9a63-4996-bc20-214433fa6441) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the level-payment formula for the monthly payment.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-14). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

Everything is worked out in your browser, and none of your numbers are sent to us. The page address holds your inputs after a # sign, a part that browsers never send to a server. That lets you copy the link to share the same car loan or open it again later. The CSV file is also made on your device.
