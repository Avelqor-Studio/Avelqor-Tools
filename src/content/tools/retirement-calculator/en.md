---
title: "Retirement Calculator: How Much Do I Need to Retire?"
description: "Estimate your savings at retirement in any currency, how much you need for the income you want, and how long your money will last, in today's money."
h1: "Retirement Calculator"
subtitle: "Estimate your savings at retirement, what you need for the income you want and how long your money will last, in today's money."
primaryKeyword: "retirement calculator"
directAnswer: "A retirement calculator estimates what you will have saved by the age you stop working, how much you need for the income you want, and how long your savings will last. Enter your ages, savings and monthly contribution, expected returns and inflation, the monthly income you want and any pension. Results are in today's money, with your savings at retirement also shown in the money of that year."
updated: 2026-11-14
example:
  currentAge: 40
  retirementAge: 65
  planUntilAge: 95
  currentSavings: 80000
  monthlyContribution: 600
  returnBefore: 6
  returnAfter: 4
  inflation: 3
  desiredIncome: 4000
  otherIncome: 1500
  earlyRetirementAge: 55
  currency: "USD"
workedExample:
  inputs:
    - label: "Age now, at retirement and at the end of the plan"
      value: "{{example.currentAge}}, {{example.retirementAge}} and {{example.planUntilAge}}"
    - label: "Current retirement savings (US dollars)"
      value: "{{example.currentSavings}}"
    - label: "Monthly contribution until retirement"
      value: "{{example.monthlyContribution}}"
    - label: "Expected annual return before and in retirement (examples, not forecasts)"
      value: "{{example.returnBefore}} and {{example.returnAfter}}"
    - label: "Inflation rate (an example, not a forecast)"
      value: "{{example.inflation}}"
    - label: "Monthly income wanted in retirement, in today's money"
      value: "{{example.desiredIncome}}"
    - label: "Pension or other retirement income, monthly"
      value: "{{example.otherIncome}}"
  results:
    - label: "Savings at retirement, in today's money"
      value: "{{result.savingsAtRetirement}}"
    - label: "The same savings in the money of that year"
      value: "{{result.savingsAtRetirementNominal}}"
    - label: "Needed at retirement, in today's money"
      value: "{{result.neededAtRetirement}}"
    - label: "Shortfall"
      value: "{{result.gap}}"
    - label: "Monthly saving needed to close it"
      value: "{{result.monthlyNeeded}}"
    - label: "Age the savings run out"
      value: "{{result.runOutAge}}"
faq:
  - q: "How much do I need to retire?"
    a: "It depends on the income you want, any pension, how long the money must last and the return you expect. The calculator takes the income you want minus other income and works out what pays it each month to the end of your plan. In the example, {{result.monthlyWithdrawal}} a month from {{example.retirementAge}} to {{example.planUntilAge}} needs {{result.neededAtRetirement}}."
  - q: "What is the 4% rule in retirement?"
    a: "It is a rule of thumb from a 1994 study of US market history: withdraw 4% of your savings in the first year, then raise it with inflation each year. A portfolio of half US stocks and half medium-term government bonds lasted at least 33 years for every start year from 1926. No guarantee: other markets, mixes and fees differ."
  - q: "How long will my savings last in retirement?"
    a: "Until the withdrawals use them up. The calculator takes the income you want minus any pension from your savings at the start of each month, while the rest earns your return in retirement. In the example, the savings run out when you are {{result.runOutAge}} old, before the plan ends at {{example.planUntilAge}}."
  - q: "How much should I save for retirement?"
    a: "Enough to close the gap between what you will have and what you need. The calculator works out the monthly saving that does this by your retirement age. In the example, saving {{result.monthlyNeeded}} a month instead of {{example.monthlyContribution}} closes a shortfall of {{result.gap}}. Include any employer contributions in your monthly amount."
  - q: "What rate of return should I use for retirement planning?"
    a: "Use a realistic rate for how your money is invested, then try a lower one too. Enter the return before inflation: the calculator removes your Inflation rate and shows amounts in today's money. Money needed soon is often in lower-risk investments that usually earn less, so you can set a lower return in retirement."
  - q: "How does inflation affect my retirement savings?"
    a: "Prices rise, so a future sum buys less than it sounds. In the example, {{result.savingsAtRetirementNominal}} at age {{example.retirementAge}} buys what {{result.savingsAtRetirement}} buys today after {{example.inflation}} inflation a year. Set the Inflation rate to 0 and the same plan shows {{result.compare.noInflation.savingsAtRetirement}} at retirement, which overstates what you could spend."
  - q: "Can I retire at 55?"
    a: "Change the Retirement age and compare. Retiring earlier gives you fewer years to save and more years to pay for. In the example, retiring at {{example.earlyRetirementAge}} instead of {{example.retirementAge}} needs {{result.compare.early.monthlyNeeded}} a month to cover the plan, against {{result.monthlyNeeded}}. Check your country's rules on when you can draw a pension."
---

A retirement calculator estimates what you will have saved when you stop working, how much you need for the income you want, and how long your savings will last. At {{example.currentAge}}, with {{example.currentSavings}} saved and {{example.monthlyContribution}} added each month, the savings reach {{result.savingsAtRetirement}} in today's money by {{example.retirementAge}}. Taking {{example.desiredIncome}} a month with a {{example.otherIncome}} pension needs {{result.neededAtRetirement}}, {{result.gap}} more than you will have, so the savings run out when you are {{result.runOutAge}} old. Saving {{result.monthlyNeeded}} a month would close the gap.

## How to use the calculator

1. Enter your Current age, Retirement age and Plan until age: the age your money should last to. The [age calculator](/age-calculator/) gives your exact age from your date of birth.
2. Enter your Current retirement savings (optional): your savings, pension pot or other retirement account today. Enter your Monthly contribution, with any employer contributions included.
3. Enter the Monthly income wanted in retirement and any Pension or other retirement income (monthly, optional), both in today's money.
4. Enter the Expected annual return before retirement (%), the Expected annual return in retirement (%) and the Inflation rate (%, optional). These are your assumptions: try more than one.
5. Choose the Currency.
6. Read the Results: Savings at retirement, Needed at retirement, the Shortfall or Surplus, the Monthly saving needed and the Age your savings run out. Open Year by year, then select Download CSV or Copy link.

## How it works

Every amount is in today's money. The calculator turns each expected return into a real return, the growth left after inflation, so the results show what your money will buy rather than how big the number will be. Your monthly contribution, the income you want and your pension keep their buying power: in money of the day, they rise with prices.

Until your retirement age, the calculator adds a month of real growth and your monthly contribution, at the end of each month. From your retirement age to the end of your plan, it takes the income you want minus your other income from your savings at the start of each month, and the rest grows at the real return in retirement.

The amount needed at retirement is what pays that monthly withdrawal until the end of your plan. The shortfall is the amount needed minus your savings at retirement. The monthly saving needed adds the extra each month that closes it by your retirement age, rounded up to the currency's smallest unit. When you are already at your retirement age, there is no time left to save, so it is not shown.

To see what an investment grows to with a yearly fee, use the [investment calculator](/investment-calculator/). For savings in a bank account, use the [compound interest calculator](/compound-interest-calculator/), and for a target that is not retirement, the [savings goal calculator](/savings-goal-calculator/).

## The formula

With an expected annual return *r* and inflation *π* (as decimals), the real monthly rate is:

i = ((1 + r) / (1 + π))^(1/12) − 1

Savings at retirement, after *n* months with savings *P* now and a monthly contribution *C*:

S = P × (1 + i)^n + C × ((1 + i)^n − 1) / i

The amount needed for a monthly withdrawal *W* (income wanted minus other income) over *m* months, taken at the start of each month, at the real rate *j* in retirement:

Needed = W × (1 − (1 + j)^−m) / j × (1 + j)

The extra monthly saving, on top of your monthly contribution, that closes a shortfall *G* by retirement is G × i / ((1 + i)^n − 1). At a 0% real return, each formula becomes plain addition: S = P + C × n, Needed = W × m. The spreadsheet functions FV, PV and PMT give the same figures, and NPER gives how many months the savings last.

## How long your savings last

The savings last as long as they can pay the monthly withdrawal. If the real return in retirement pays for it, they never run out. If your other income covers the income you want, nothing is taken from them.

| Result | What it means | In the worked example |
| --- | --- | --- |
| Savings at retirement | What you will have, at today's prices | {{result.savingsAtRetirement}} |
| Needed at retirement | What pays the income you want until the plan ends | {{result.neededAtRetirement}} |
| Age your savings run out | When the savings can no longer pay a full month | {{result.runOutAge}} |

## Limits

- Returns and inflation are fixed for the whole plan. Real returns vary from year to year, and averages can hide bad years, which matter most when you are withdrawing.
- No return or inflation rate is recommended here. The worked example's rates are examples, not forecasts.
- Taxes, fees and national pension or retirement rules are not included. Check your country's pension or retirement rules, such as when you can draw a pension.
- The income you want, your contribution and your pension stay level in today's money. A pension that does not rise with prices is worth less each year.
- Withdrawals are monthly and level. A lump sum at retirement is not included.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [Determining Withdrawal Rates Using Historical Data](https://www.financialplanningassociation.org/sites/default/files/2021-04/MAR04%20Determining%20Withdrawal%20Rates%20Using%20Historical%20Data.pdf) (William P. Bengen, Journal of Financial Planning, October 1994; reprinted by the Financial Planning Association in March 2004; accessed 2026-11-14). Supports: a first-year withdrawal of 4% followed by inflation-adjusted withdrawals did not exhaust a portfolio of 50% US common stocks and 50% intermediate-term Treasuries, rebalanced, before 33 years in any past period since 1926; average returns and inflation can hide the effect of large declines on withdrawals.
- [Choose your investments](https://moneysmart.gov.au/how-to-invest/choose-your-investments) (Moneysmart, Australian Securities and Investments Commission; last updated 2026-11-04; accessed 2026-11-14). Supports: defensive investments generally have lower potential returns, and may suit money you will need soon; no investment is completely risk-free.
- [Inflation: Prices on the Rise](https://www.imf.org/en/publications/fandd/issues/series/back-to-basics/inflation) (International Monetary Fund, Finance & Development; published 2019-07-30; accessed 2026-11-14). Supports: inflation is the rate of increase in prices; when incomes rise less than prices, purchasing power and real income fall.
- [PV function](https://support.microsoft.com/en-us/office/pv-function-23879d31-0e02-4321-be01-da16e8168cbd) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the present value of a level monthly payment, with payments at the end or the start of each period.
- [NPER function](https://support.microsoft.com/en-us/office/nper-function-240535b5-6653-4d2d-bfcf-b6a38151d815) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the number of periods a balance pays a level payment.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-14). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it. The CSV is built on your device too.
