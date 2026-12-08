---
title: "Break-Even Calculator: Break-Even Point in Units and Sales"
description: "Find your break-even point: the units you must sell and the sales you need to cover your fixed costs or hit a target profit. Any currency, in your browser."
h1: "Break-Even Calculator"
subtitle: "Find how many units you must sell, and how much you must take in, to cover your fixed costs."
primaryKeyword: "break even calculator"
directAnswer: "A break-even calculator works out how many units you must sell, and how much you must take in, to cover your fixed costs. The break-even point is where your sales cover all your costs, so there is no profit and no loss. It is the fixed costs divided by the contribution per unit: the selling price minus the variable cost per unit."
updated: 2026-11-23
example:
  fixedCosts: 5000
  price: 25
  variableCost: 15
  targetProfit: 0
  currency: "USD"
  goal: 2000
  raised: 30
workedExample:
  inputs:
    - label: "Fixed costs (US dollars)"
      value: "{{example.fixedCosts}}"
    - label: "Selling price per unit"
      value: "{{example.price}}"
    - label: "Variable cost per unit"
      value: "{{example.variableCost}}"
  results:
    - label: "Units to sell"
      value: "{{result.units}}"
    - label: "Sales needed"
      value: "{{result.sales}}"
    - label: "Contribution per unit"
      value: "{{result.contribution}}"
    - label: "Contribution margin ratio"
      value: "{{result.ratio}}"
    - label: "Units to sell for a {{example.goal}} profit"
      value: "{{result.goal.units}}"
faq:
  - q: "How do I calculate the break-even point?"
    a: "Subtract the variable cost per unit from the selling price to get the contribution per unit, then divide the fixed costs by it. In the example, a price of {{example.price}} and a variable cost of {{example.variableCost}} leave {{result.contribution}} per unit, so fixed costs of {{example.fixedCosts}} need {{result.units}} units, or {{result.sales}} in sales."
  - q: "What is the contribution margin?"
    a: "It is what each unit sold adds toward the fixed costs, and then toward profit: the selling price minus the variable cost per unit. As a share of the price it is the contribution margin ratio, {{result.ratio}} in the example. Dividing the fixed costs by that ratio gives the break-even point in sales."
  - q: "Which costs are fixed and which are variable?"
    a: "Fixed costs stay the same for the period however much you sell, such as rent, salaries, insurance and software subscriptions. Variable costs rise with each unit sold, such as materials, packaging, delivery and payment fees. A cost that is partly both can be split, with the fixed part in the fixed costs and the rest per unit."
  - q: "How many units do I need to sell to make a profit?"
    a: "Add the profit you want to the fixed costs and divide by the contribution per unit. Enter it as the Target profit. In the example, a profit of {{example.goal}} on top of the fixed costs needs {{result.goal.units}} units, or {{result.goal.sales}} in sales. Every unit past the break-even point adds its contribution to profit."
  - q: "What if my price is below the variable cost?"
    a: "Then each unit sold adds to the loss instead of paying toward the fixed costs, so no number of units breaks even, and the calculator says so instead of showing a count. The same happens when the price equals the variable cost. Raise the price or lower the variable cost until each unit makes a positive contribution."
  - q: "How does raising the price change the break-even point?"
    a: "A higher price, with the same variable cost, raises the contribution per unit, so fewer units cover the fixed costs. In the example, raising the price from {{example.price}} to {{example.raised}} raises the contribution to {{result.raised.contribution}} and lowers the break-even point to {{result.raised.units}} units. Fewer customers may buy at the higher price, so check that you can still sell that many."
---

A break-even calculator shows how much you must sell before your business stops losing money. With fixed costs of {{example.fixedCosts}}, a selling price of {{example.price}} and a variable cost of {{example.variableCost}} per unit, each unit contributes {{result.contribution}}, so you break even at {{result.units}} units, or {{result.sales}} in sales. To make a profit of {{example.goal}} as well, you need {{result.goal.units}} units.

## How to use the calculator

1. Enter the Fixed costs for one period, such as a month or a year.
2. Enter the Selling price per unit and the Variable cost per unit. A unit can be one product, one job or one hour of a service.
3. Optionally, enter a Target profit to find the sales that cover it as well.
4. Choose the Currency.
5. Read the Results: the Units to sell, the Sales needed, the Contribution per unit and the Contribution margin ratio. Select Copy link to share the calculation.

## How it works

Every unit you sell brings in its price and costs you its variable cost. What is left, the contribution, pays toward the fixed costs. The break-even point is the number of units whose contributions add up to the fixed costs: at that point there is no profit and no loss. Each unit sold after it adds its contribution to profit.

A part of a unit can't be sold, so the calculator rounds the units up to the next whole unit. The sales needed are those whole units times the price, so they can be slightly more than the fixed costs divided by the contribution margin ratio.

When the price is at or below the variable cost, selling more never covers the fixed costs. The calculator then shows no break-even point and says why.

## The formulas

With fixed costs *F*, a target profit *T* (0 for the break-even point), a selling price *P* and a variable cost *V* per unit:

- Contribution per unit = P − V
- Contribution margin ratio = (P − V) / P
- Units to sell = (F + T) / (P − V), rounded up to a whole unit
- Sales before rounding = (F + T) / ((P − V) / P). With T = 0, this is the break-even point in sales: the fixed costs divided by the contribution margin ratio.
- Sales needed = units to sell × P, which can be slightly more because the units are rounded up

## Limits

- The calculation assumes one product, or one average unit, at one price and one variable cost per unit. Discounts and a mix of products with different contributions are not modeled.
- Fixed costs are treated as fixed for the period you enter. Over a longer period or a much larger volume they can change, for example with new staff or premises.
- Enter prices and costs without VAT or other sales tax (the [VAT calculator](/vat-calculator/) takes VAT out of a price), and use the same period for the fixed costs and the target profit. Taxes on profit are not included.
- Amounts go up to 1,000,000,000. The currency list changes only how amounts are written and the smallest unit they round to. It does not convert money.
- Results are estimates for planning. They are not financial advice.

For the margin on a single sale, use the [profit margin calculator](/profit-margin-calculator/). To set a price from a cost, use the [markup calculator](/markup-calculator/).

## Sources

- [3.1 Explain Contribution Margin and Calculate Contribution Margin per Unit, Contribution Margin Ratio, and Total Contribution Margin](https://openstax.org/books/principles-managerial-accounting/pages/3-1-explain-contribution-margin-and-calculate-contribution-margin-per-unit-contribution-margin-ratio-and-total-contribution-margin) (Principles of Accounting, Volume 2: Managerial Accounting, OpenStax, Rice University; book published 2019-02-14; accessed 2026-11-23). Supports: the contribution margin per unit is the sales price per unit minus the variable cost per unit, and the contribution margin ratio is the contribution margin per unit divided by the sales price per unit.
- [3.2 Calculate a Break-Even Point in Units and Dollars](https://openstax.org/books/principles-managerial-accounting/pages/3-2-calculate-a-break-even-point-in-units-and-dollars) (Principles of Accounting, Volume 2: Managerial Accounting, OpenStax, Rice University; book published 2019-02-14; accessed 2026-11-23). Supports: the break-even point in units is the total fixed costs divided by the contribution margin per unit, in sales it is the fixed costs divided by the contribution margin ratio, and a desired profit is added to the fixed costs before dividing.
- [3.3 Perform Break-Even Sensitivity Analysis for a Single Product Under Changing Business Situations](https://openstax.org/books/principles-managerial-accounting/pages/3-3-perform-break-even-sensitivity-analysis-for-a-single-product-under-changing-business-situations) (Principles of Accounting, Volume 2: Managerial Accounting, OpenStax, Rice University; book published 2019-02-14; accessed 2026-11-23). Supports: when the sales price increases, the contribution margin is higher and the break-even point decreases.
- [Plan your business](https://www.sba.gov/counseling/plan-your-business/#breakeven-point) (U.S. Small Business Administration; no date on the page; accessed 2026-11-23). Supports: break-even point in units = fixed costs ÷ (sales price per unit − variable cost per unit), and in sales dollars = fixed costs ÷ the contribution margin ratio.
- [Global Financial Data Standards, ISO 4217 currency codes](https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html) (SIX, maintenance agency for ISO 4217; accessed 2026-11-23). Supports: the currency codes and the minor units amounts are rounded to.

## Your numbers stay on your device

The calculation runs in your browser. Nothing you enter is sent to us. The page address stores your inputs after a # sign, which browsers never send to a server, so you can copy the link to share the same calculation or to come back to it.
