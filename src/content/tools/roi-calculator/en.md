---
title: "ROI Calculator: Return on Investment, Total and Per Year"
description: "Work out the return on investment (ROI) from what you put in and what you got back, and the annualized ROI. Any currency, in your browser."
h1: "ROI Calculator"
subtitle: "Find the return on an investment from what you put in and what came back, in total and per year."
primaryKeyword: "roi calculator"
directAnswer: "An ROI calculator works out the return on investment: the gain as a share of the amount invested. Enter what you put in and what came back, either what the investment is worth now or what you sold it for. Add how long you held it to see the annualized ROI, the yearly rate that compounds to the same result."
updated: 2026-11-23
example:
  invested: 10000
  returned: 13500
  years: 3
  months: 0
  currency: "USD"
  otherReturned: 12000
  otherYears: 1
  lossReturned: 8000
workedExample:
  inputs:
    - label: "Amount invested (US dollars)"
      value: "{{example.invested}}"
    - label: "Amount returned"
      value: "{{example.returned}}"
    - label: "Years held"
      value: "{{example.years}}"
  results:
    - label: "ROI"
      value: "{{result.roi}}"
    - label: "Gain"
      value: "{{result.gain}}"
    - label: "Annualized ROI"
      value: "{{result.annual}}"
faq:
  - q: "How do I calculate ROI?"
    a: "Subtract the amount invested from the amount returned to get the gain, divide the gain by the amount invested and multiply by 100. In the example, {{example.invested}} that became {{example.returned}} is a gain of {{result.gain}}, an ROI of {{result.roi}}."
  - q: "What is annualized ROI?"
    a: "It is the yearly rate that, compounded over the holding period, gives the same total ROI. Divide the amount returned by the amount invested, raise the result to the power of 1 divided by the number of years and subtract 1. In the example, an ROI of {{result.roi}} over {{example.years}} years is {{result.annual}} a year. This is the same formula as the compound annual growth rate."
  - q: "Why does ROI need a time period to compare investments?"
    a: "ROI on its own says nothing about how long the money was invested. An ROI of {{result.roi}} over {{example.years}} years is {{result.annual}} a year, while an ROI of {{result.other.roi}} in {{example.otherYears}} year is {{result.other.annual}} a year. The smaller total ROI was the faster return, so compare the annualized ROI of investments held for different lengths of time."
  - q: "Can ROI be negative?"
    a: "Yes. When you get back less than you put in, the gain is a loss and the ROI is negative. In the example, {{example.invested}} that came back as {{example.lossReturned}} is an ROI of {{result.loss.roi}}, or {{result.loss.annual}} a year over {{example.years}} years. Getting nothing back is an ROI of -100%."
  - q: "What should I count as the amount invested?"
    a: "Count everything you paid to make the investment: the price plus fees, commissions and other costs of buying. In the amount returned, count what you got back after selling costs, plus any income the investment paid you, such as dividends, interest or rent. Count that income after the costs of earning it: for a rental, take off what you spent on repairs, insurance, management and other running costs, not only the rent you collected. Leaving costs out makes the ROI look higher than it was."
  - q: "Is ROI the same as profit margin?"
    a: "No. ROI divides the gain by the amount invested, so it measures what the money you put in earned. Profit margin divides profit by the selling price, so it measures how much of each sale is profit. The same business can have a high margin on each sale and a low return on the money it took to set up."
---

An ROI calculator shows what an investment returned for the money put in. With {{example.invested}} invested and {{example.returned}} coming back after {{example.years}} years, the gain is {{result.gain}}, an ROI of {{result.roi}}. Spread over the {{example.years}} years, that is an annualized ROI of {{result.annual}} a year.

## How to use the calculator

1. Enter the Amount invested, including fees and other costs of buying.
2. Enter the Amount returned: what the investment is worth now or what you sold it for, after fees, with any income it paid you.
3. Optionally, enter the Years held and any Extra months, for the annualized ROI.
4. Choose the Currency.
5. Read the Results: the ROI, the Gain or Loss and the Annualized ROI. Select Copy link to share the calculation.

## How it works

The gain is the amount returned minus the amount invested. The ROI is that gain as a share of the amount invested, for the whole period, so it does not show how long the money was invested.

The annualized ROI spreads the same result over the years you held the investment, as if it had grown at one steady rate that compounds every year. It makes investments held for different lengths of time comparable.

The calculator shows the annualized ROI only for 12 months or more. Over a shorter period, the yearly rate assumes the same return repeats for the rest of the year. Compounding then makes a short gain look much larger and a short loss much deeper than a full year may turn out. For example, a 14.62% return over 3 months is 72.60% a year.

The ROI is worked out on the exact amounts and rounded half up to 2 decimals. A loss shows as a negative ROI.

## The formulas

With an amount invested *I*, an amount returned *R* and a holding period of *n* months:

- Gain = R − I
- ROI = (R − I) / I
- Annualized ROI = (R / I)^(12 / n) − 1, for n of 12 or more

## Limits

- The ROI is the return on one amount put in at the start and one amount taken out at the end. Money added or withdrawn along the way, and the timing of income paid during the period, are not modeled.
- Taxes and inflation are not taken off. The [inflation calculator](/inflation-calculator/) shows what an amount from one month is worth in another.
- A business measure called ROI divides a company's earnings after tax by its total invested capital. This page uses the investment form: the gain divided by the amount invested.
- Amounts go up to 1,000,000,000, and the holding period up to 100 years and 11 months. The currency list changes only how amounts are written and the smallest unit they round to. It does not convert money.
- Results describe a past or current result, not a forecast. They are not financial advice.

To project growth from a rate instead, use the [investment calculator](/investment-calculator/) or the [compound interest calculator](/compound-interest-calculator/).

## Sources

- [15.1 Risk and Return to an Individual Asset](https://openstax.org/books/principles-finance-2e/pages/15-1-risk-and-return-to-an-individual-asset) (Principles of Finance 2e, OpenStax, Rice University; book published 2026-06-24; accessed 2026-11-23). Supports: the holding period return is the change in value divided by the initial value, and it is converted to an effective annual rate for comparison, (1 + holding period return)^m − 1 with m holding periods in a year: a 14.62% three-month return becomes 72.60% a year, and a 5-year holding uses the power 1/5.
- [What is Return on Investment (ROI)](https://www.bdc.ca/en/articles-tools/entrepreneur-toolkit/templates-business-guides/glossary/return-on-investment) (Business Development Bank of Canada; no date on the page; accessed 2026-11-23). Supports: ROI measures how much profit is made from an investment relative to its cost, expressed as a percentage. Its formula for a company divides earnings after tax by total invested capital; this page uses the investment form, the gain divided by the amount invested.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-23). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
