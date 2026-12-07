---
title: "Profit Margin Calculator: Margin, Profit and Price"
description: "Work out the profit margin from a cost and a selling price, or the price to charge for a target margin, in any currency. Shows the markup for the same profit."
h1: "Profit Margin Calculator"
subtitle: "Find the margin from a cost and a selling price, or the price or cost that gives the margin you want."
primaryKeyword: "profit margin calculator"
directAnswer: "A profit margin calculator works out what share of the selling price is profit. Enter the cost and the selling price to get the margin, the profit and the markup, or enter the cost and a target margin to get the price to charge. Margin is profit divided by the selling price; markup is the same profit divided by the cost."
updated: 2026-11-23
example:
  cost: 45
  price: 75
  percent: 40
  currency: "USD"
workedExample:
  inputs:
    - label: "Cost (US dollars)"
      value: "{{example.cost}}"
    - label: "Selling price"
      value: "{{example.price}}"
  results:
    - label: "Margin"
      value: "{{result.margin}}"
    - label: "Profit"
      value: "{{result.profit}}"
    - label: "Markup on the same cost"
      value: "{{result.markup}}"
    - label: "Price for a {{example.percent}} margin"
      value: "{{result.own.price}}"
    - label: "Price for a {{example.percent}} markup instead"
      value: "{{result.other.price}}"
faq:
  - q: "How do I calculate profit margin?"
    a: "Subtract the cost from the selling price to get the profit, divide the profit by the selling price and multiply by 100. In the example, a cost of {{example.cost}} and a price of {{example.price}} leave a profit of {{result.profit}}, which is a margin of {{result.margin}}."
  - q: "How do I find the selling price for a target margin?"
    a: "Divide the cost by 1 minus the margin as a decimal. For a {{example.percent}} margin on a cost of {{example.cost}}, that is a price of {{result.own.price}}. Choose Selling price under Work out and the calculator does this, rounding the price to the currency's smallest unit."
  - q: "Why can't a margin be 100% or more?"
    a: "A margin is the share of the price that is profit, so 100% would mean the item cost nothing. Any real cost keeps the margin below 100%, however high the price. A markup has no such limit, because it is measured against the cost."
  - q: "Is profit margin the same as gross margin?"
    a: "Not always. This calculator gives the gross margin on an item: the selling price minus what the item cost you. Net profit margin also takes off running costs such as rent, wages and taxes, so it is lower. Use your full costs per item as the cost to get closer to it."
  - q: "Can a profit margin be negative?"
    a: "Yes. When the selling price is below the cost, the sale makes a loss and the margin is negative. The calculator shows the loss and a negative margin and markup, so you can see how far the price is below the cost."
  - q: "What is a good profit margin?"
    a: "There is no single good figure: it depends on the industry and on what the margin has to cover. A gross margin pays for running costs before any profit is left, so compare it with your own costs and with businesses like yours."
---

A profit margin calculator shows what share of the selling price you keep as profit. With a cost of {{example.cost}} and a selling price of {{example.price}}, the profit is {{result.profit}} and the margin is {{result.margin}}. The same profit is a markup of {{result.markup}}, because markup divides it by the cost instead. To get a {{example.percent}} margin on a cost of {{example.cost}}, charge {{result.own.price}}; a {{example.percent}} markup would give only {{result.other.price}}.

## How to use the calculator

1. Under Work out, choose Margin, Selling price or Cost.
2. Enter the two figures you know: the Cost and the Selling price, or one of them and the Margin (%).
3. Choose the Currency.
4. Read the Results: the figure you asked for, the Profit or Loss, the Margin and the Markup on the same figures. Select Copy link to share the calculation.

## How it works

The profit is the selling price minus the cost. The margin is that profit as a share of the selling price, and the markup is the same profit as a share of the cost. Both describe one sale, measured against a different amount. For a sale above cost the markup is the larger percentage; below cost the margin is further from zero.

When you work out a selling price or a cost from a margin, the calculator rounds the amount half up to the currency's smallest unit (a cent, a yen, a fils). It then works out the margin and markup again from the rounded amounts, so every figure on the screen matches. That margin can differ slightly from the one you entered; a note says so when it does.

A price below the cost gives a loss: the calculator shows the loss, and the margin and markup are negative.

## The formulas

With a cost *C* and a selling price *P*:

- Profit = P − C
- Margin = (P − C) / P
- Markup = (P − C) / C

For a margin *m* as a decimal, the price is P = C / (1 − m) and the cost is C = P × (1 − m). The markup for the same sale is m / (1 − m).

## Which mode to choose

| You want to know | Choose | You enter |
| --- | --- | --- |
| The margin on a sale | Margin | The cost and the selling price |
| What to charge for a target margin | Selling price | The cost and the margin |
| The cost that gives a target margin | Cost | The selling price and the margin |

For prices built up from the cost with a markup, use the [markup calculator](/markup-calculator/). It also has a table that turns markups into margins.

## Limits

- The margin here is the gross margin on one item or one batch. Running costs, taxes and discounts are not included unless you add them to the cost.
- Enter prices without VAT or other sales tax, so the tax is not counted as profit. To take VAT out of a price, use the [VAT calculator](/vat-calculator/).
- The margin you enter can be from -10,000% to 99.999%. Amounts go up to 1,000,000,000.
- The currency list changes only how amounts are written and the smallest unit they round to. It does not convert money.
- Results are estimates for planning. They are not financial advice.

## Sources

- [6.6 Describe and Prepare Multi-Step and Simple Income Statements for Merchandising Companies](https://openstax.org/books/principles-financial-accounting/pages/6-6-describe-and-prepare-multi-step-and-simple-income-statements-for-merchandising-companies) (Principles of Accounting, Volume 1, OpenStax, Rice University; book published 2019-04-11; accessed 2026-11-23). Supports: gross margin is net sales minus the cost of goods sold, and the gross profit margin ratio divides it by net sales.
- [Gross profit margin](https://www.bdc.ca/en/articles-tools/entrepreneur-toolkit/templates-business-guides/glossary/gross-profit-margin-ratio) (Business Development Bank of Canada; no date on the page; accessed 2026-11-23). Supports: gross profit margin is gross profit divided by net sales, times 100%, with a worked example.
- [Pricing products and services](https://www.business.qld.gov.au/running-business/marketing-sales/marketing/strategy-planning/pricing-products-services) (Business Queensland, Queensland Government; last reviewed 2022-08-29; accessed 2026-11-23). Supports: a markup price is the cost of goods sold plus the cost times the markup percentage.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-23). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
