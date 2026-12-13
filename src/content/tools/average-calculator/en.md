---
title: "Average Calculator: Mean, Median, Mode and Weighted Average"
description: "Average calculator: find the mean, median, mode and range of a list of numbers, or a weighted average from values and weights. Nothing you type is sent to us."
h1: "Average Calculator"
subtitle: "Paste or type a list of numbers to get the mean, median, mode and range, or work out a weighted average from values and weights."
primaryKeyword: "average calculator"
directAnswer: "An average calculator adds the numbers and divides the sum by how many there are, which gives the mean. The median is the middle number once they are sorted, and the mode is the number that appears most often. For {{result.list.text}}, the mean is {{result.list.sum}} ÷ {{result.list.count}} = {{result.list.mean}}, the median is {{result.list.median}} and the mode is {{result.list.mode}}."
updated: 2026-12-13
example:
  numbers: "7, 4, 15, 2, 9, 4"
  outlier: "7, 4, 50, 2, 9, 4"
  noMode: "3, 5, 8"
  twoModes: "1, 2, 2, 3, 3"
  values: ["3.20", "3.45", "2.95"]
  weights: ["10", "12", "8"]
  freqValues: ["2", "4", "7", "9", "15"]
  freqWeights: ["1", "2", "1", "1", "1"]
  decimals: "2"
workedExample:
  inputs:
    - label: "Numbers"
      value: "{{result.list.text}}"
    - label: "Decimal places"
      value: "{{result.list.decimals}}"
  results:
    - label: "Mean (average)"
      value: "{{result.list.sum}} ÷ {{result.list.count}} = {{result.list.mean}}"
    - label: "Median"
      value: "{{result.list.median}}"
    - label: "Mode"
      value: "{{result.list.mode}}"
    - label: "Range"
      value: "{{result.list.max}} − {{result.list.min}} = {{result.list.range}}"
faq:
  - q: "How do I calculate the average of a list of numbers?"
    a: "Add the numbers and divide the sum by how many numbers there are. For {{result.list.text}}, the sum is {{result.list.sum}} and there are {{result.list.count}} numbers, so the average is {{result.list.sum}} ÷ {{result.list.count}} = {{result.list.mean}}. The average calculator does this as you type."
  - q: "Is the average the same as the mean?"
    a: "In everyday use, yes: \"average\" means the arithmetic mean, the sum divided by the count. The median and the mode are also measures of the center of a set of numbers, so a statistics question that asks for an average may mean any of the three. This calculator shows all three."
  - q: "How do I find the median of an even number of values?"
    a: "Sort the numbers and take the mean of the two in the middle. In the example the two middle numbers are {{result.list.middleA}} and {{result.list.middleB}}, so the median is ({{result.list.middleA}} + {{result.list.middleB}}) ÷ 2 = {{result.list.median}}. The median of an even count need not be one of your numbers."
  - q: "What if no number repeats, or two numbers tie for the mode?"
    a: "When no number appears more than once, the list has no mode, as in {{result.noMode.text}}. When two or more numbers tie for most often, each of them is a mode: {{result.twoModes.text}} has two modes, {{result.twoModes.modes}}. Some textbooks say a list in which every number appears equally often has no mode; this calculator lists every tied number."
  - q: "When should I use the median instead of the mean?"
    a: "When a few numbers are far from the rest. One extreme value pulls the mean toward it but barely moves the median. Change the {{result.list.max}} in the example to {{result.outlier.max}}, and the mean goes from {{result.list.mean}} to {{result.outlier.mean}}, while the median stays {{result.outlier.median}}."
  - q: "How do I find the range of a set of numbers?"
    a: "Subtract the smallest number from the largest. In the example, {{result.list.max}} − {{result.list.min}} = {{result.list.range}}. Because it uses only the two extremes, one unusual value changes the range a lot."
  - q: "How do I calculate a weighted average?"
    a: "Multiply each value by its weight, add the results and divide by the sum of the weights. For gas bought at three prices, the prices times the gallons add up to {{result.weighted.products}} over {{result.weighted.totalWeight}} gallons: {{result.weighted.products}} ÷ {{result.weighted.totalWeight}} = {{result.weighted.average}} a gallon. The plain mean of the three prices is {{result.weighted.mean}}."
  - q: "Why does the count show more numbers than I typed?"
    a: "Commas separate numbers, so 1,000 is read as two numbers, 1 and 0, and a decimal comma such as 3,5 as 3 and 5. Type 1000 or 3.5 instead. The calculator shows a note when a comma sits between two digits."
---

Use this average calculator to find the mean, median, mode and range of a list of numbers. Type numbers separated by commas, spaces or new lines, or paste a column from a spreadsheet. As a mean calculator, it shows the sum and the count it divides by; as a mean, median, mode calculator, it gives all three at once, with your numbers sorted. For a weighted average, choose Weighted average and enter each value with its weight.

## How to use the average calculator

1. Under Calculate, choose Mean, median and mode for a list of numbers, or Weighted average for values with weights.
2. For a list, type or paste your numbers in the Numbers box. Separate them with commas, spaces, semicolons or new lines; a column or a row copied from a spreadsheet works as it is.
3. For a weighted average, enter each value and its weight on a row. Add row adds a row, up to 20.
4. Choose the Decimal places for the mean, the median and the weighted average: 0 to 6.
5. Read the results as you type. Copy result copies them as text. Copy link shares your inputs in a link, and Reset goes back to the example.

## How to find the mean (average)

The mean, or arithmetic mean, is the sum of the numbers divided by how many numbers there are:

mean = sum ÷ count

For {{result.list.text}}, the sum is {{result.list.sum}} and the count is {{result.list.count}}, so the mean is {{result.list.sum}} ÷ {{result.list.count}} = {{result.list.mean}}, rounded to {{result.list.decimals}} decimal places.

- The mean is rounded half away from zero to the decimal places you choose: with 0 decimal places, the example's mean is {{result.list.meanWhole}}.
- The sum, the smallest and largest numbers and the range are never rounded.

## How to find the median

Sort the numbers from smallest to largest. With an odd count, the median is the number in the middle. With an even count, it is the mean of the two middle numbers.

The example sorted is {{result.list.sorted}}. It has {{result.list.count}} numbers, an even count, so the median is halfway between {{result.list.middleA}} and {{result.list.middleB}}: ({{result.list.middleA}} + {{result.list.middleB}}) ÷ 2 = {{result.list.median}}. With 0 decimal places it shows as {{result.list.medianWhole}}.

## How to find the mode

The mode is the number that appears most often. In the example, {{result.list.mode}} appears {{result.list.modeCount}} times and every other number once, so the mode is {{result.list.mode}}.

- When two or more numbers tie for most often, each is a mode: {{result.twoModes.text}} has the modes {{result.twoModes.modes}}.
- When no number appears more than once, there is no mode, as in {{result.noMode.text}}.
- When every number appears equally often, more than once, textbooks disagree: some say there is no mode. This calculator lists every tied number.

## Range, minimum and maximum

The range is the largest number minus the smallest: {{result.list.max}} − {{result.list.min}} = {{result.list.range}} in the example. It shows how spread out the numbers are, but it depends on the two extremes only.

## Mean or median: which average to use

The mean uses every number, so one extreme value moves it. The median depends only on the middle of the sorted list. Change the {{result.list.max}} in the example to {{result.outlier.max}}: the sum becomes {{result.outlier.sum}}, the mean {{result.outlier.sum}} ÷ {{result.outlier.count}} = {{result.outlier.mean}}, and the median stays {{result.outlier.median}}. When a few numbers are far from the rest, as with incomes or house prices, the median describes the typical value better.

## How to calculate a weighted average

A weighted average, or weighted mean, counts some values more than others. Multiply each value by its weight, add the results and divide by the sum of the weights:

weighted average = Σ(value × weight) ÷ Σ(weight)

For gas bought at three prices, the price per gallon is the value and the gallons are the weight:

| Fill-up | Price per gallon (value) | Gallons (weight) | Value × weight |
|---|---|---|---|
| 1 | {{result.weighted.rows.a.value}} | {{result.weighted.rows.a.weight}} | {{result.weighted.rows.a.product}} |
| 2 | {{result.weighted.rows.b.value}} | {{result.weighted.rows.b.weight}} | {{result.weighted.rows.b.product}} |
| 3 | {{result.weighted.rows.c.value}} | {{result.weighted.rows.c.weight}} | {{result.weighted.rows.c.product}} |

The weighted average is {{result.weighted.products}} ÷ {{result.weighted.totalWeight}} = {{result.weighted.average}} a gallon. The plain mean of the three prices, {{result.weighted.valueSum}} ÷ {{result.weighted.count}} = {{result.weighted.mean}}, ignores how much gas was bought at each price.

- With equal weights, the weighted average is the plain mean.
- The weights don't need to add up to 1 or 100: only their sizes relative to each other matter.
- A weight of 0 counts nothing.
- For a frequency table, enter each number as a value and how often it appears as its weight. The example list entered that way gives {{result.freq.average}} over a total weight of {{result.freq.totalWeight}}, the same as its mean.
- For a course grade from scores and their weights, use the [grade calculator](/grade-calculator/); for a GPA from letter grades and credits, the [GPA calculator](/gpa-calculator/).

## Entering or pasting your numbers

- Decimals and negative numbers work: 2.5, -3, .75.
- Write numbers without thousands separators or decimal commas: 1500 and 3.5, not 1,500 or 3,5.
- Empty items, such as two commas in a row, are skipped, never read as 0.
- The Numbers box takes up to 10,000 characters.
- Check the count: it shows how many numbers the calculator read.

## Limits

- One list of up to 10,000 characters, or up to 20 values with weights.
- Numbers up to 12 digits before the point and 6 after it. No currency or percent signs, fractions or scientific notation such as 1e3; a weight may end with a percent sign.
- Mean, median, mode and range only: no standard deviation, variance, quartiles, or geometric or harmonic mean.
- The mean, the median and the weighted average are rounded to the decimal places you choose; the sum, the smallest and largest numbers and the range are exact.

## Sources

- [1.3.5.1 Measures of Location](https://www.itl.nist.gov/div898/handbook/eda/section3/eda351.htm) (NIST/SEMATECH e-Handbook of Statistical Methods; accessed 2026-12-13). Supports: the mean as the sum divided by the number of values, the median of an odd and an even count, and a mode that need not be unique.
- [1.3.5.6 Measures of Scale](https://www.itl.nist.gov/div898/handbook/eda/section3/eda356.htm) (NIST/SEMATECH e-Handbook of Statistical Methods; accessed 2026-12-13). Supports: the range as the largest value minus the smallest.
- [Lesson 2, Section 6: Measures of Central Location](https://archive.cdc.gov/www_cdc_gov/csels/dsepd/ss1978/lesson2/section6.html) (Centers for Disease Control and Prevention, Principles of Epidemiology in Public Health Practice, 3rd edition; accessed 2026-12-13). Supports: no mode when no value occurs more than once, tied values as modes, the median of an even count, and an extreme value moving the mean but not the median.
- [13.1 Measures of Center](https://openstax.org/books/principles-finance/pages/13-1-measures-of-center) (OpenStax, Principles of Finance, Rice University; accessed 2026-12-13). Supports: the weighted mean as the sum of each value times its weight divided by the sum of the weights, and several modes when values share the highest frequency.

## Your numbers stay on your device

The averages are worked out in your browser. Nothing you type is uploaded. Your inputs go into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server; anyone you send the link to sees your numbers. School tools are on the [School tools](/school/) page, and every tool is in [all tools](/tools/).
