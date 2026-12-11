---
title: "Dividend Calculator: DRIP, Yield and Income Over Time"
description: "Dividend calculator: estimate your dividend income and portfolio growth, compare reinvesting (DRIP) with taking cash, and work out dividend yield."
h1: "Dividend Calculator"
subtitle: "See the income your dividends could pay, and what reinvesting them adds compared with taking the cash."
primaryKeyword: "dividend calculator"
directAnswer: "A dividend calculator shows the dividends a portfolio could pay and what it could be worth. Enter a starting amount, a monthly contribution and a dividend yield, or a share price and dividend, with dividend and share price growth. With a DRIP, each dividend buys more shares, and the calculator compares that with taking the cash."
updated: 2026-12-11
example:
  initialAmount: 10000
  monthlyContribution: 100
  dividendYield: 4
  dividendGrowth: 5
  priceGrowth: 4
  years: 10
  frequency: "quarterly"
  sharePrice: 50
  dividendPerShare: 2
  targetMonthly: 1000
  currency: "USD"
workedExample:
  inputs:
    - label: "Starting amount (US dollars)"
      value: "{{example.initialAmount}}"
    - label: "Monthly contribution"
      value: "{{example.monthlyContribution}}"
    - label: "Dividend yield (an example, not a forecast)"
      value: "{{example.dividendYield}}, paid quarterly"
    - label: "Yearly dividend growth"
      value: "{{example.dividendGrowth}}"
    - label: "Yearly share price growth (an example, not a forecast)"
      value: "{{example.priceGrowth}}"
    - label: "Length"
      value: "{{example.years}} years, dividends reinvested, no tax"
  results:
    - label: "Portfolio value"
      value: "{{result.finalValue}}"
    - label: "Dividends in the last year"
      value: "{{result.finalYearDividends}}"
    - label: "Total dividends"
      value: "{{result.totalDividends}}"
    - label: "Total contributions (starting amount included)"
      value: "{{result.totalInvested}}"
    - label: "Yield on cost"
      value: "{{result.yieldOnCost}}"
    - label: "Reinvesting compared with cash"
      value: "{{result.reinvestDifference}}"
faq:
  - q: "How do I calculate dividend yield?"
    a: "Divide the yearly dividend per share by the share price and multiply by 100. A share priced at {{example.sharePrice}} that pays {{example.dividendPerShare}} a year yields {{result.yieldFromPrice}}. In Enter the dividend as, choose A share price and dividend to work it out. The yield falls when the price rises, and rises when the price falls."
  - q: "What is a DRIP, and how much does reinvesting dividends add?"
    a: "A dividend reinvestment plan (DRIP) uses each dividend to buy more shares instead of paying you cash, and those shares earn dividends too. In the example, reinvesting ends at {{result.finalValue}} after {{example.years}} years, against {{result.compare.cash.finalValue}} with the dividends taken as cash: {{result.reinvestDifference}} more."
  - q: "How much do I need invested to earn a monthly dividend income?"
    a: "Multiply the monthly income you want by 12, divide by the yield and multiply by 100. For {{example.targetMonthly}} a month at a {{example.dividendYield}} yield, that is {{result.needed}}, before tax. Dividend growth raises the income over time, and a cut lowers it."
  - q: "What is yield on cost?"
    a: "Yield on cost compares a year's dividends with what you paid, not with today's share price. In the calculator, it is the last year's dividends before tax as a share of everything you paid in, so it rises as the dividend grows and as reinvested dividends add shares. In the example, the last year's dividends are {{result.yieldOnCost}} of the {{result.totalInvested}} paid in."
  - q: "How does dividend growth change my income over time?"
    a: "Each year the dividend per share rises by the growth rate, and reinvested dividends add shares as well. In the example, the last year's dividends are {{result.finalYearDividends}}, an average of about {{result.monthlyIncome}} a month. With no dividend growth they would be {{result.compare.flat.finalYearDividends}}. Enter a negative growth rate to see a cut."
  - q: "Do monthly dividends grow a portfolio faster than quarterly ones?"
    a: "Only a little, when the yearly dividend is the same. Paid monthly and reinvested, each dividend buys shares sooner, so the new shares start earning dividends sooner. In the example, monthly payments end at {{result.compare.monthly.finalValue}} against {{result.finalValue}} quarterly. In the calculator, the size and growth of the dividend change the result far more than how often it is paid."
  - q: "Is a higher dividend yield always better?"
    a: "No. The yield rises when the share price falls, so a high yield can come from a falling price. Dividends are not guaranteed: a company can reduce or stop them at any time. The calculator shows what a yield would pay if it held, not whether it will."
  - q: "How are dividends taxed in the calculator?"
    a: "Enter the share of each payment taken as tax in Tax on dividends. The calculator takes it from every payment and reinvests or pays out the rest. Your tax rules are not built in. Reinvested dividends can still be taxed: Ontario's securities regulator, for example, says dividends are taxable in the year you receive them, whether in cash or reinvested. Tax depends on your country and your account."
---

A dividend calculator shows the income your shares could pay and what they could be worth. With the dividends reinvested, it works as a DRIP calculator. It also works out the dividend yield from a share price and a dividend. Invest {{example.initialAmount}} and {{example.monthlyContribution}} a month at a {{example.dividendYield}} yield, with the dividend growing {{example.dividendGrowth}} and the share price {{example.priceGrowth}} a year, and after {{example.years}} years, with the dividends reinvested, the portfolio is worth {{result.finalValue}} and pays {{result.finalYearDividends}} in the last year.

## How to use the calculator

1. Enter the Starting amount and, optionally, a Monthly contribution.
2. In Enter the dividend as, choose A yield (%) or A share price and dividend, which works out the yield for you.
3. Choose how often Dividends are paid.
4. Optionally enter a Yearly dividend growth (%, optional) and a Yearly share price growth (%, optional). Both are your assumptions, not forecasts: try more than one.
5. Set the number of Years, choose whether to Reinvest dividends (DRIP), and optionally enter a Tax on dividends (%, optional).
6. Choose the Currency, then read the Results. Open Year by year, then select Download CSV or Copy link.

## How it works

The calculator runs month by month. Your starting amount buys shares at today's price. Each year the dividend per share is the yield times that starting price, raised by the dividend growth from the second year on, and it is paid in equal parts monthly, quarterly, twice a year or once a year. The share price grows by its yearly rate, a little each month.

Each payment is the dividend per share times the shares you hold, less any tax. Reinvested, it buys more shares at that month's price; taken as cash, it is added up separately. Each monthly contribution buys shares at the end of the month, after that month's payment. The portfolio value is your shares times the share price, plus any dividends taken as cash.

To grow an investment at one expected return, with fees and inflation, use the [investment calculator](/investment-calculator/). To see how long savings last once you live on them, use the [retirement calculator](/retirement-calculator/).

## Reinvesting dividends (DRIP) or taking the cash

A dividend reinvestment plan (DRIP) buys more shares with each dividend, and those shares earn the next payments too. The calculator works out both and shows the difference as Reinvesting compared with cash.

| In the worked example | Dividends reinvested | Dividends taken as cash |
| --- | --- | --- |
| Portfolio value | {{result.finalValue}} | {{result.compare.cash.finalValue}} |
| Dividends in the last year | {{result.finalYearDividends}} | {{result.compare.cash.finalYearDividends}} |
| Total dividends | {{result.totalDividends}} | {{result.compare.cash.totalDividends}} |

Taken as cash, {{result.compare.cash.cashDividends}} of the value is the dividends you were paid, and the rest is your shares. Reinvesting adds value only while the dividends the new shares earn make up for any fall in the share price. With a fast-falling price, the difference can be negative.

## Dividend yield

The dividend yield is the yearly dividend per share divided by the share price. A share priced at {{example.sharePrice}} that pays {{example.dividendPerShare}} a year yields {{result.yieldFromPrice}}, and {{example.initialAmount}} invested at that yield pays {{result.startIncome}} a year at the start. When the share price rises, the yield falls, and when the price falls, it rises. It also changes when a company raises or cuts its dividend. To work it out here, choose A share price and dividend in Enter the dividend as.

The yield is only part of the return. The total return of a share is its dividends plus the change in its price. In the calculator, yield on cost compares a year's dividends with what you paid in instead of today's price, so it rises as the dividend grows.

## The formulas

With a yield *y*, dividend growth *g*, share price growth *p*, *f* payments a year and a tax rate *t* (as decimals), and the starting share price counted as 1 (the results do not depend on it):

- Dividend per share in year *n* = *y* × (1 + *g*)^(*n* − 1)
- Share price after *m* months = (1 + *p*)^(*m*/12)
- Each payment = shares × dividend per share ÷ *f* × (1 − *t*)
- Reinvested: new shares = payment ÷ share price
- Portfolio value = shares × share price + dividends taken as cash
- Dividend yield = yearly dividend per share ÷ share price × 100
- Yield on cost = the last year's dividends before tax ÷ total paid in × 100

The calculator keeps full precision and rounds only when it shows a number or writes the CSV file.

## Limits

- The yield, the dividend growth and the share price growth are fixed for the whole time. Real dividends and prices go up and down, and dividends can be cut or stopped. No return is guaranteed.
- A share bought any time before a payment gets that whole payment, and the share price does not change when a dividend is paid out.
- Reinvested dividends buy fractional shares at the month's price, with no fees. Plans that buy whole shares only or charge fees are not modeled.
- Tax is one rate taken from every payment. Tax on selling shares and any tax credits are not included.
- Contributions are monthly. For weekly or yearly amounts, enter the monthly equivalent.
- The currency list changes only how amounts are written. It does not convert money.
- Results are estimates for planning. They are not financial or tax advice.

More calculators for saving and investing are on the [Finance calculators](/finance/) page, and every tool is in [all tools](/tools/).

## Sources

- [How stocks and dividends work](https://getsmarteraboutmoney.ca/invest/investment-products/stocks/understanding-dividends) (GetSmarterAboutMoney.ca, Ontario Securities Commission Investor Office; last updated 2026-01-02; accessed 2026-12-11). Supports: a dividend is a payment to shareholders from the company; the dividend yield is the total annual dividend divided by the current market price of the stock; a dividend reinvestment plan reinvests dividends by buying more shares; dividends are taxable in the year you receive them, in cash or reinvested; dividends are not guaranteed, and a company may delay, reduce or eliminate them at any time.
- [Defining the Value of an Investment](https://www.finra.org/investors/insights/defining-value-investment) (FINRA; published 2025-11-12; accessed 2026-12-11). Supports: the yield is the yearly dividend divided by the current price; when the price rises the yield falls, and when it falls the yield rises; the yield also changes when the dividend is raised or lowered; dividend yield added to capital gains or losses gives the total return.
- [Stocks](https://www.finra.org/investors/insights/how-companies-use-their-cash-dividends) (FINRA; no date on the page; accessed 2026-12-11). Supports: dividends can be taken in cash or reinvested to buy more shares; DRIPs reinvest the dividends instead of paying them in cash; the amount of a dividend is not guaranteed, and a company can cut or eliminate it.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-12-11). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it. The CSV is built on your device too.
