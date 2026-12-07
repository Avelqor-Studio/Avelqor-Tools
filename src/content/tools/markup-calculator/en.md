---
title: "Markup Calculator: Selling Price From Cost and Markup"
description: "Add a markup to a cost to get the selling price, or find the markup from a cost and a price, in any currency. Shows the profit and the margin for the same sale."
h1: "Markup Calculator"
subtitle: "Get the selling price from a cost and a markup, or the markup from a cost and a selling price."
primaryKeyword: "markup calculator"
directAnswer: "A markup calculator works out how much is added to the cost to reach the selling price, as a percentage of the cost. Enter the cost and a markup to get the selling price, or the cost and the price to get the markup. It also shows the profit and the margin, which divides the same profit by the selling price."
updated: 2026-11-23
example:
  cost: 80
  price: 100
  percent: 25
  currency: "USD"
  chart: [10, 20, 25, 50, 75, 100]
workedExample:
  inputs:
    - label: "Cost (US dollars)"
      value: "{{example.cost}}"
    - label: "Markup"
      value: "{{example.percent}}"
  results:
    - label: "Selling price"
      value: "{{result.own.price}}"
    - label: "Profit"
      value: "{{result.own.profit}}"
    - label: "Margin on the same sale"
      value: "{{result.own.margin}}"
    - label: "Price for a {{example.percent}} margin instead"
      value: "{{result.other.price}}"
faq:
  - q: "How do I calculate markup?"
    a: "Subtract the cost from the selling price, divide the result by the cost and multiply by 100. A cost of {{example.cost}} sold for {{example.price}} leaves a profit of {{result.profit}}, which is a markup of {{result.markup}}. Choose Markup under Work out to do this."
  - q: "How do I add a markup to a cost?"
    a: "Multiply the cost by 1 plus the markup as a decimal. A {{example.percent}} markup on {{example.cost}} gives a selling price of {{result.own.price}}. The calculator rounds the price half up to the currency's smallest unit."
  - q: "How do I turn a markup into a margin?"
    a: "Divide the markup by 1 plus the markup, both as decimals. A {{example.percent}} markup is a {{result.own.margin}} margin: the profit of {{result.own.profit}} is {{example.percent}} of the cost but only {{result.own.margin}} of the selling price."
  - q: "Why is markup higher than margin for the same sale?"
    a: "Both divide the same profit, but markup divides it by the cost and margin by the selling price. When you sell above cost, the price is the larger amount, so the margin is the smaller percentage. Below cost, both are negative and the margin is further from zero."
  - q: "Can a markup be more than 100%?"
    a: "Yes. A 100% markup doubles the cost, and anything above that sells for more than twice the cost. A margin stays below 100% for any cost above 0, because it is measured against the selling price, which already includes the profit."
  - q: "What markup do I need to break even?"
    a: "A markup of 0% sells at cost, with no profit and no loss on the item. If the cost you enter leaves out running costs such as rent or wages, a 0% markup still loses money overall, so include them per item to find a true break-even price."
---

A markup calculator turns a cost into a selling price by adding a percentage of the cost. A {{example.percent}} markup on a cost of {{example.cost}} gives a selling price of {{result.own.price}} and a profit of {{result.own.profit}}. That profit is a margin of {{result.own.margin}}, because margin divides it by the selling price instead of the cost. To get a {{example.percent}} margin on the same cost, you would need to charge {{result.other.price}}.

## How to use the calculator

1. Under Work out, choose Selling price, Markup or Cost.
2. Enter the two figures you know: the Cost and the Markup (%), or the Selling price with one of them.
3. Choose the Currency.
4. Read the Results: the figure you asked for, the Profit or Loss, the Markup and the Margin on the same figures. Select Copy link to share the calculation.

## How it works

The markup is the profit as a share of the cost: the selling price is the cost plus that share. The margin is the same profit as a share of the selling price, so for a sale above cost it is always the smaller of the two percentages.

When you work out a selling price or a cost from a markup, the calculator rounds the amount half up to the currency's smallest unit (a cent, a yen, a fils). It then works out the markup and margin again from the rounded amounts, so every figure on the screen matches. That markup can differ slightly from the one you entered; a note says so when it does.

A price below the cost gives a loss: the calculator shows the loss, and the markup and margin are negative.

## The formulas

With a cost *C*, a selling price *P* and a markup *k* as a decimal:

- Selling price P = C × (1 + k)
- Markup k = (P − C) / C
- Cost C = P / (1 + k)

The margin for the same sale is k / (1 + k), or (P − C) / P.

## Markup vs margin

Markup and margin describe the same profit. Markup divides it by the cost, and margin divides it by the selling price. In the example:

| Figure | Profit divided by | In the example |
| --- | --- | --- |
| Markup | The cost | {{example.percent}} |
| Margin | The selling price | {{result.own.margin}} |

This table turns common markups into margins. Read it from right to left to turn a margin into a markup.

| Markup | Margin |
| --- | --- |
| {{result.chart.first.markup}} | {{result.chart.first.margin}} |
| {{result.chart.second.markup}} | {{result.chart.second.margin}} |
| {{result.chart.third.markup}} | {{result.chart.third.margin}} |
| {{result.chart.fourth.markup}} | {{result.chart.fourth.margin}} |
| {{result.chart.fifth.markup}} | {{result.chart.fifth.margin}} |
| {{result.chart.sixth.markup}} | {{result.chart.sixth.margin}} |

To start from a target margin instead, use the [profit margin calculator](/profit-margin-calculator/).

## Limits

- The cost is what you enter: running costs, taxes and discounts are not included unless you add them to it.
- Enter prices without VAT or other sales tax, so the tax is not counted as profit. To take VAT out of a price, use the [VAT calculator](/vat-calculator/).
- The markup you enter can be from -99.999% to 100,000%. Amounts go up to 1,000,000,000.
- The currency list changes only how amounts are written and the smallest unit they round to. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [Pricing products and services](https://www.business.qld.gov.au/running-business/marketing-sales/marketing/strategy-planning/pricing-products-services) (Business Queensland, Queensland Government; last reviewed 2022-08-29; accessed 2026-11-23). Supports: markup pricing adds the same percentage to the cost of goods sold; a markup price is the cost plus the cost times the markup percentage.
- [6.6 Describe and Prepare Multi-Step and Simple Income Statements for Merchandising Companies](https://openstax.org/books/principles-financial-accounting/pages/6-6-describe-and-prepare-multi-step-and-simple-income-statements-for-merchandising-companies) (Principles of Accounting, Volume 1, OpenStax, Rice University; book published 2019-04-11; accessed 2026-11-23). Supports: gross margin is net sales minus the cost of goods sold, divided by net sales for the ratio.
- [Gross profit margin](https://www.bdc.ca/en/articles-tools/entrepreneur-toolkit/templates-business-guides/glossary/gross-profit-margin-ratio) (Business Development Bank of Canada; no date on the page; accessed 2026-11-23). Supports: gross profit margin is gross profit divided by net sales, times 100%.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-23). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
