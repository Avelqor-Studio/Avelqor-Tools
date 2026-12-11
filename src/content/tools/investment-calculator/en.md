---
title: "Investment Calculator: What Your Investment Will Be Worth"
description: "See what your investment could be worth in any currency. Add monthly contributions and yearly increases, then see the result in today's money after inflation."
h1: "Investment Calculator"
subtitle: "See what a starting amount and monthly contributions could grow to, and what that is worth in today's money after inflation."
primaryKeyword: "investment calculator"
directAnswer: "An investment calculator shows what a starting amount and regular monthly contributions could be worth after a number of years at an expected annual return. Enter what you invest now, what you add each month, the return you expect, any yearly fee and an inflation rate. It shows the final value, the same value in today's money and the growth year by year."
updated: 2026-11-14
example:
  initialAmount: 10000
  monthlyContribution: 300
  annualReturn: 6
  years: 25
  months: 0
  timing: "end"
  contributionIncrease: 3
  annualFee: 0.5
  inflation: 2
  shortYears: 10
  currency: "USD"
workedExample:
  inputs:
    - label: "Starting amount (US dollars)"
      value: "{{example.initialAmount}}"
    - label: "Monthly contribution, paid at the end of each month"
      value: "{{example.monthlyContribution}}"
    - label: "Expected annual return (an example, not a forecast)"
      value: "{{example.annualReturn}}"
    - label: "Length"
      value: "{{example.years}} years"
    - label: "Yearly contribution increase"
      value: "{{example.contributionIncrease}}"
    - label: "Annual fee"
      value: "{{example.annualFee}}"
    - label: "Inflation rate (an example, not a forecast)"
      value: "{{example.inflation}}"
  results:
    - label: "Investment value"
      value: "{{result.finalBalance}}"
    - label: "In today's money"
      value: "{{result.realFinalBalance}}"
    - label: "Total contributions (starting amount included)"
      value: "{{result.totalContributions}}"
    - label: "Investment growth, after the fee"
      value: "{{result.totalGrowth}}"
    - label: "Cost of the fee"
      value: "{{result.feeCost}}"
faq:
  - q: "How much will my investment be worth in 10 years?"
    a: "Set Years to {{example.shortYears}} and enter your starting amount, monthly contribution and expected return. In the example, {{example.initialAmount}} plus {{example.monthlyContribution}} a month, raised {{example.contributionIncrease}} a year, at {{example.annualReturn}} with a {{example.annualFee}} fee, grows to {{result.compare.short.finalBalance}} after {{example.shortYears}} years and {{result.finalBalance}} after {{example.years}} years. After {{example.shortYears}} years, that is {{result.compare.short.realFinalBalance}} in today's money."
  - q: "What is a good rate of return on an investment?"
    a: "There is no single good rate. It depends on what you invest in: cash and some bonds aim to protect your money and usually earn less, while shares and property can earn more over long periods but can also fall. No return is guaranteed, and taking more risk does not guarantee more. Try a lower and a higher rate here."
  - q: "How does inflation change what my investment is worth?"
    a: "Rising prices mean the same amount buys less later. The calculator divides each year's balance by the rise in prices since today. In the example, {{result.finalBalance}} after {{example.years}} years of {{example.inflation}} inflation buys what {{result.realFinalBalance}} buys today. Set the Inflation rate to 0 to see the figures without it."
  - q: "What happens if I increase my contribution every year?"
    a: "Your monthly contribution rises by that percentage once a year, from the second year on. In the example, a {{example.contributionIncrease}} yearly increase ends at {{result.finalBalance}}, against {{result.compare.noIncrease.finalBalance}} with the same contribution every month. You pay in {{result.totalContributions}} instead of {{result.compare.noIncrease.totalContributions}}."
  - q: "Is it better to invest a lump sum or monthly?"
    a: "With a steady return, a lump sum grows more, as it is invested longer. At the example's return and fee, {{example.initialAmount}} invested at once reaches {{result.compare.lumpSum.finalBalance}} in {{example.years}} years; paid in equal monthly amounts, {{result.compare.spread.finalBalance}}. In real markets, prices rise and fall, and investing the same amount regularly buys more when prices are low and less when they are high."
  - q: "How do fees affect my investment returns?"
    a: "A yearly fee is taken from your balance, so you also lose the growth that money would have earned, and the cost grows over time. In the example, a {{example.annualFee}} yearly fee costs {{result.feeCost}}: the investment ends at {{result.finalBalance}} instead of {{result.compare.noFee.finalBalance}}. Compare total yearly costs before you choose."
---

An investment calculator shows what a lump sum and regular contributions could grow to, and what that is worth in today's money. In India, this is often called a SIP calculator. Invest {{example.initialAmount}} now and {{example.monthlyContribution}} a month, raise the monthly amount by {{example.contributionIncrease}} each year, and at an expected {{example.annualReturn}} a year with a {{example.annualFee}} fee the investment is worth {{result.finalBalance}} after {{example.years}} years. With {{example.inflation}} inflation a year, that buys what {{result.realFinalBalance}} buys today.

## How to use the calculator

1. Enter the Starting amount and your Monthly contribution.
2. Enter the Expected annual return (%). It is your assumption: try more than one rate.
3. Set the number of Years, and Extra months (optional) if needed. Choose when Contributions are paid: at the end or at the start of each month.
4. Optionally enter a Yearly contribution increase (%, optional), also called a step-up, an Annual fee (%, optional) and an Inflation rate (%, optional).
5. Choose the Currency.
6. Read the Results: Investment value, In today's money, Total contributions and Investment growth, and the Cost of the fee when there is one. Open Year by year, then select Download CSV or Copy link.

## How it works

The calculator runs month by month. It turns the expected annual return into the monthly rate that gives the same growth over a year, takes off any yearly fee, adds a month of growth to the balance and adds your contribution. With a yearly increase, the monthly contribution rises once a year, from the 13th month on.

The expected return is an effective annual rate: the growth over a whole year. There is no compounding choice, because an investment's return is not paid like interest on a set date. For a bank account that compounds daily or monthly, use the [compound interest calculator](/compound-interest-calculator/).

The fee is a percentage of your balance each year, such as a fund's expense ratio or an advisory fee. It multiplies each year's growth by one minus the fee, spread over the 12 months. The Cost of the fee is how much more you would have without it.

Today's money is the balance divided by the rise in prices since today, at your inflation rate. It answers what the money will buy, not how much money you will have.

To see how long savings last once you start living on them, use the [retirement calculator](/retirement-calculator/). To work out how much to invest each month to reach a set amount, use the [savings goal calculator](/savings-goal-calculator/). To see the income a portfolio pays in dividends, and what reinvesting it adds, use the [dividend calculator](/dividend-calculator/).

## The formula

With an expected annual return *r* and a yearly fee *f* (as decimals), the monthly rate is:

i = ((1 + r) × (1 − f))^(1/12) − 1

For *m* months, a starting amount *P* and a level monthly contribution *C* paid at the end of each month, the investment value is:

Value = P × (1 + i)^m + C × ((1 + i)^m − 1) / i

Paying at the start of each month multiplies the contribution part by (1 + i). With a yearly increase, the calculator adds each month's contribution as it rises. At a 0% return, the value is what you paid in. The spreadsheet function FV gives the same value for level contributions.

In today's money, with inflation *π* as a decimal:

Today's money = Value / (1 + π)^(m/12)

The calculator keeps full precision and rounds only when it shows a number or writes the CSV file.

## Inflation, fees and yearly increases

| Setting | What it changes | In the worked example |
| --- | --- | --- |
| Inflation rate | What the final value buys at today's prices | {{result.realFinalBalance}} instead of {{result.finalBalance}} |
| Annual fee | The growth each year, and so the final value | {{result.finalBalance}} instead of {{result.compare.noFee.finalBalance}} |
| Yearly contribution increase | How much you pay in each month from the second year | {{result.finalBalance}} instead of {{result.compare.noIncrease.finalBalance}} |

## Limits

- The return is one fixed rate for the whole time. Real returns go up and down from year to year, and can be negative. No return is guaranteed.
- Taxes are not included. Tax on investments depends on the country and the account.
- Fees are one yearly percentage. Fees charged per trade or as a fixed amount are not included.
- Contributions are monthly. For weekly or yearly amounts, enter the monthly equivalent.
- Withdrawals are not included. The [retirement calculator](/retirement-calculator/) covers taking money out.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [How Fees and Expenses Affect Your Investment Portfolio](https://www.sec.gov/files/ib_fees_expenses.pdf) (U.S. Securities and Exchange Commission, Investor Bulletin, SEC Pub. No. 164, February 2014; accessed 2026-11-14). Supports: ongoing fees reduce the value of an investment, because you also lose the return the fee would have earned; small ongoing fees can have a large impact over time; a fund's expense ratio and an adviser's fee based on the portfolio's value are ongoing fees.
- [Choose your investments](https://moneysmart.gov.au/how-to-invest/choose-your-investments) (Moneysmart, Australian Securities and Investments Commission; last updated 2026-11-04; accessed 2026-11-14). Supports: the potential to earn more usually comes with a greater risk of loss, and more risk does not guarantee more return; defensive investments such as cash and some bonds generally have lower potential returns than growth investments such as shares and property.
- [Inflation: Prices on the Rise](https://www.imf.org/en/publications/fandd/issues/series/back-to-basics/inflation) (International Monetary Fund, Finance & Development; published 2019-07-30; accessed 2026-11-14). Supports: inflation is the rate of increase in prices over a period; when incomes rise less than prices, purchasing power and real income fall.
- [Dollar Cost Averaging](https://www.investor.gov/introduction-investing/investing-basics/glossary/dollar-cost-averaging) (Investor.gov, U.S. Securities and Exchange Commission; no date on the page; accessed 2026-11-14). Supports: investing equal amounts at regular intervals buys more when prices are low and less when they are high.
- [FV function](https://support.microsoft.com/en-us/office/fv-function-2eef9f44-a084-4c61-bdd8-4fe4bb1b71b3) (Microsoft Support; no date on the page; accessed 2026-11-14). Supports: the future value of a starting amount and level payments, with payments at the end or the start of each period.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-14). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it. The CSV is built on your device too.
