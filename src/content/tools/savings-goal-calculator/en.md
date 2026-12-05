---
title: "Savings Goal Calculator: How Much to Save Each Month"
description: "Find how much to save each month to reach a goal by a set date, in any currency. Add what you have saved and the interest rate, or see how long it will take."
h1: "Savings Goal Calculator"
subtitle: "Work out how much to save each month to reach a goal by a set date, or how long a monthly amount will take."
primaryKeyword: "savings goal calculator"
directAnswer: "A savings goal calculator works out how much you need to save each month to reach a target amount by a set date. Enter the goal, what you have already saved, the time you have and the interest rate your savings earn. It shows the monthly amount, the interest earned and the balance each year, or how long a set monthly amount will take."
updated: 2026-11-14
example:
  goal: 15000
  currentSavings: 2000
  annualRate: 4
  compounding: "monthly"
  years: 4
  months: 0
  monthlyAmount: 300
  timing: "end"
  currency: "GBP"
workedExample:
  inputs:
    - label: "Savings goal (pounds sterling)"
      value: "{{example.goal}}"
    - label: "Already saved"
      value: "{{example.currentSavings}}"
    - label: "Annual interest rate, compounded monthly"
      value: "{{example.annualRate}}"
    - label: "Time to the goal"
      value: "{{example.years}} years"
    - label: "Savings are paid in"
      value: "At the {{example.timing}} of each month"
  results:
    - label: "Save each month"
      value: "{{result.monthlyAmount}}"
    - label: "About this much a week"
      value: "{{result.weekly}}"
    - label: "Total you pay in (already saved included)"
      value: "{{result.totalContributions}}"
    - label: "Interest earned"
      value: "{{result.totalInterest}}"
    - label: "Final balance"
      value: "{{result.finalBalance}}"
    - label: "Time to the goal at {{example.monthlyAmount}} a month instead"
      value: "{{result.compare.time.time}}"
faq:
  - q: "How much should I save each month to reach my goal?"
    a: "Take the goal, subtract what your current savings will grow to, and spread the rest over the months you have, allowing for interest. The calculator does this and rounds up to the currency's smallest unit. In the example, reaching {{example.goal}} in {{example.years}} years from {{example.currentSavings}} at {{example.annualRate}} takes {{result.monthlyAmount}} a month."
  - q: "How long will it take to reach my savings goal?"
    a: "Choose How long it will take and enter your Monthly saving. The calculator finds the first month your balance reaches the goal. In the example, saving {{example.monthlyAmount}} a month from {{example.currentSavings}} at {{example.annualRate}} reaches {{example.goal}} in {{result.compare.time.time}}. If the goal is out of reach within 100 years, it says so."
  - q: "Does interest make much difference to a savings goal?"
    a: "It helps more the longer you save and the higher the rate. In the example, {{example.annualRate}} interest earns {{result.totalInterest}}, so you save {{result.monthlyAmount}} a month instead of {{result.compare.noInterest.monthlyAmount}} with no interest. For a goal only a few months away, interest changes little."
  - q: "Is it better to save weekly or monthly?"
    a: "What matters most is the total you put in. Saving weekly gets money into the account a little sooner, so it can earn slightly more interest, but over a year the difference is small. The calculator works in months and shows the weekly equivalent: {{result.monthlyAmount}} a month is about {{result.weekly}} a week."
  - q: "Where should I keep money for a savings goal?"
    a: "For a goal a few years away or less, many people use a savings account or a fixed-term deposit, where the amount does not rise and fall like shares. Compare interest rates, fees and how quickly you can take money out, and check whether your deposits are protected where you live."
  - q: "Can I count money I have already saved?"
    a: "Yes. Enter it in Already saved: it earns interest from the first month, so you need less each month. If it already covers the goal, the calculator tells you, and if interest alone gets it there in time, the monthly amount is zero."
---

A savings goal calculator works out how much to save each month to reach a target amount by a set date, counting what you have already saved and the interest it earns. To turn {{example.currentSavings}} into {{example.goal}} in {{example.years}} years at {{example.annualRate}} interest, save {{result.monthlyAmount}} a month, about {{result.weekly}} a week. You pay in {{result.totalContributions}} and interest adds {{result.totalInterest}}. At {{example.monthlyAmount}} a month instead, you reach the goal in {{result.compare.time.time}}.

## How to use the calculator

1. Under Work out, choose How much to save each month or How long it will take.
2. Enter your Savings goal and what you have Already saved (optional).
3. For a monthly amount, enter the Years to reach the goal, and Extra months (optional) if needed. For a time, enter your Monthly saving.
4. Enter the Annual interest rate (%, optional) your savings earn, how often it is added under Compounding, and when Savings are paid in: at the end or at the start of each month.
5. Choose the Currency.
6. Read the Results: Save each month or Time to reach the goal, with the Total you pay in, Interest earned and Final balance. Open Year by year, then select Download CSV or Copy link.

## How it works

The calculator runs the same month-by-month growth as the [compound interest calculator](/compound-interest-calculator/), in reverse. What you have already saved earns interest from the first month, and each monthly amount is added at the end or the start of the month. Interest is converted to a monthly rate with the same growth over a year as the chosen compounding.

For how much to save each month, it works out the level monthly amount that reaches the goal on the last month, then rounds it up to the currency's smallest unit (a cent, a penny, a yen), so saving that amount reaches the goal. The final balance can end slightly above the goal for that reason. If what you have saved already covers the goal, or interest alone gets it there in time, the monthly amount is zero.

For how long it will take, it finds the first month in which the balance reaches the goal. It looks up to 100 years ahead. If the goal is not reached by then, it says so.

To see how your savings grow without a target, use the [compound interest calculator](/compound-interest-calculator/).

## The formula

With a monthly interest rate *i*, what you have saved *P*, the goal *G* and *m* months, the monthly amount paid at the end of each month is:

C = (G − P × (1 + i)^m) × i / ((1 + i)^m − 1)

Paying at the start of each month divides it by (1 + i). With no interest, C = (G − P) / m. The monthly rate is (1 + r / n)^(n / 12) − 1 for an annual rate *r* compounded *n* times a year. The spreadsheet function PMT gives the same amount before rounding, and NPER gives the time for a set monthly amount.

## Saving for a home or a car

A savings goal works for any target: an emergency fund, a trip, a deposit on a home or a car. For a home, the [mortgage calculator](/mortgage-calculator/) shows what a deposit changes in the monthly payment. For a car, compare saving the price with borrowing it in the [car loan calculator](/car-loan-calculator/): a loan costs interest, while savings earn it.

| You want to know | Choose | You enter |
| --- | --- | --- |
| How much to save each month | How much to save each month | The goal, what you have saved, the time and the interest rate |
| When you will reach the goal | How long it will take | The goal, what you have saved, the monthly saving and the interest rate |

## Limits

- The interest rate is fixed for the whole time. Savings rates change, and introductory or bonus rates can end.
- Taxes and account fees are not included.
- Rising prices are not included: a goal set in today's prices may cost more later.
- Saving is monthly and the amount stays the same. For weekly saving, the weekly figure is about the monthly amount × 12 ÷ 52.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [Savings Goal Calculator](https://www.investor.gov/financial-tools-calculators/calculators/savings-goal-calculator) (Investor.gov, U.S. Securities and Exchange Commission; no date on the page; accessed 2026-11-14). Supports: working out how much to contribute each month to reach a savings goal from the goal, what you have now, the years and an interest rate with its compounding; an official calculator to cross-check results.
- [PMT function](https://support.microsoft.com/en-us/office/pmt-function-0214da64-9a63-4996-bc20-214433fa6441) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the amount to save each month to reach a future value, as in its example of saving for 18 years at 6%.
- [NPER function](https://support.microsoft.com/en-us/office/nper-function-240535b5-6653-4d2d-bfcf-b6a38151d815) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the number of periods a level payment takes to reach a future value.
- [Choose your investments](https://moneysmart.gov.au/how-to-invest/choose-your-investments) (Moneysmart, Australian Securities and Investments Commission; last updated 2026-11-04; accessed 2026-11-14). Supports: cash, including savings accounts and term deposits, is often used for short-term goals and does not rise and fall in price like shares; rising prices may reduce what money can buy.
- [Savings accounts](https://moneysmart.gov.au/banking/savings-accounts) (Moneysmart, Australian Securities and Investments Commission; last updated 2026-11-11; accessed 2026-11-14). Supports: compare savings accounts on interest rate, fees and withdrawals; introductory rates end; check that your savings are protected.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-14). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it. The CSV is built on your device too.
