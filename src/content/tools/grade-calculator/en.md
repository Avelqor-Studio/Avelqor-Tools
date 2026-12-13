---
title: "Grade Calculator: Weighted and Final Grade Calculator"
description: "Grade calculator: find your weighted grade and letter grade from scores and weights, or the score you need on the final exam. Nothing you type is sent to us."
h1: "Grade Calculator"
subtitle: "Work out a weighted course grade from your scores and weights, or the score you need on the final exam to get the grade you want."
primaryKeyword: "grade calculator"
directAnswer: "A grade calculator finds a weighted grade: multiply each score by its weight, add the products and divide by the total weight. Homework at {{result.rows.a.percent}}, quizzes at {{result.rows.b.percent}} and a midterm at {{result.rows.c.percent}}, weighted {{result.rows.a.weight}}, {{result.rows.b.weight}} and {{result.rows.c.weight}}, give {{result.course.percent}}. To finish with {{result.final.target}} when the final exam is worth {{result.final.weight}}, you need {{result.final.needed}} on the final."
updated: 2026-12-13
example:
  names: ["Homework", "Quizzes", "Midterm exam", "Final exam"]
  grades: ["95", "45/50", "78", ""]
  weights: ["20", "20", "25", "35"]
  scale: "tenPoint"
  current: "86.92"
  finalWeight: "35"
  target: "90"
  targets: ["100", "50"]
  points: ["9/10", "50/100"]
  extra: ["105", "90", "0"]
  missing: ["105", "90"]
workedExample:
  inputs:
    - label: "Homework (weight {{result.rows.a.weight}})"
      value: "{{result.rows.a.grade}}"
    - label: "Quizzes (weight {{result.rows.b.weight}})"
      value: "{{result.rows.b.grade}} points"
    - label: "Midterm exam (weight {{result.rows.c.weight}})"
      value: "{{result.rows.c.grade}}"
    - label: "Final exam (weight {{result.rows.d.weight}})"
      value: "{{result.rows.d.grade}}"
  results:
    - label: "Weighted grade"
      value: "{{result.course.percent}}"
    - label: "Letter grade (10-point scale)"
      value: "{{result.course.letter}}"
    - label: "Grade points (4.0 scale)"
      value: "{{result.course.points}}"
    - label: "Weight counted"
      value: "{{result.course.counted}}, with {{result.course.pending}} not graded yet"
faq:
  - q: "How do I calculate a weighted grade?"
    a: "Multiply each score by its weight, add the products, then divide by the total of the weights. With homework at {{result.rows.a.percent}}, quizzes at {{result.rows.b.percent}} and a midterm at {{result.rows.c.percent}}, weighted {{result.rows.a.weight}}, {{result.rows.b.weight}} and {{result.rows.c.weight}}, the products add up to {{result.course.productSum}}, and {{result.course.productSum}} ÷ {{result.course.counted}} is {{result.course.percent}}. The grade calculator does this as you type."
  - q: "What score do I need on my final to get an A?"
    a: "It depends on your grade so far and on what the final is worth. With {{result.final.current}} so far and a final worth {{result.final.weight}}, an A on the 10-point scale (90%) needs {{result.final.tenPoint.A}} on the final, and an A on the plus/minus scale (93%) needs {{result.final.plusMinus.A}}, which is only possible with extra credit. Choose Final exam and your letter scale to see the score for each letter."
  - q: "How do I calculate my grade from points instead of percentages?"
    a: "Add up the points you earned and divide by the points possible. Enter each score as points, such as 45/50, and leave every weight empty: the calculator then adds the points. Scores of 9/10 and 50/100 are {{result.points.earned}} of {{result.points.possible}} points, or {{result.points.total}}. Averaging the same two scores as percents would give {{result.points.average}}, which is not what a total-points syllabus counts."
  - q: "What if my category weights don't add up to 100%?"
    a: "The calculator divides by the weights you entered, so the result is your grade on the work graded so far. In the example the graded weights add up to {{result.course.counted}}: the {{result.course.pending}} still to come is the final exam. Weights can also be points, such as 150 and 50; only their sizes relative to each other matter."
  - q: "Does a missing assignment count as a zero?"
    a: "Only if you type 0. A row with no score counts as not graded yet and leaves the grade unchanged. Grades of 105, 90 and 0 average {{result.extra.percent}}; with the 0 left empty, the other two grades average {{result.missing.percent}}. Ask your teacher whether missing work is scored as a zero."
  - q: "Can a grade be higher than 100%?"
    a: "Yes, with extra credit. The calculator takes scores up to 200%, such as 105 or 52/50, and counts them like any other score. On the letter scales, anything at or above the A cutoff is an A."
  - q: "Does the calculator round 89.5% up to an A?"
    a: "No. A letter starts at its cutoff, so on the 10-point scale 89.5% is a B and 90% is an A. The letter comes from the grade as shown, rounded to 2 decimals. Some schools and teachers round 89.5 up to 90; ask yours how it rounds."
  - q: "How do I work out my course grade after the final exam?"
    a: "Enter the final as one more row in Course grade, with its score and its weight. The result is your course grade with the final included. Final exam mode works the other way around: it shows the score you need on the final for the grade you want."
---

Use this grade calculator to work out your course grade from your scores and their weights, with its letter grade on the scale you choose. Scores can be percents or points, such as 45/50, and a row without a score counts as not graded yet. In Final exam mode it works as a final grade calculator: enter your current grade, what the final exam is worth and the grade you want, and it shows the score you need on the final.

## How to use the grade calculator

1. Choose Course grade or Final exam, and the Letter scale your school uses: 10-point (A from 90%) or plus/minus (A from 93%, A− from 90%).
2. In Course grade, enter a row for each score or category: an optional name, the grade and its weight. A grade can be a percent, such as 92 or 92%, or points, such as 45/50. Add item adds a row, up to 20.
3. Leave the grade empty for work not graded yet, such as the final exam. Its weight is shown as still to come.
4. Read the weighted grade, its letter grade and its grade points. When work is still to come, Use for the final exam fills in Final exam mode with your grade so far and that work's share of the total weight.
5. In Final exam, enter your current grade, the final exam's weight and the grade you want. The calculator shows the score you need on the final, and the score for each letter.
6. Copy result copies the result as text. Copy link shares your inputs in a link, and Reset goes back to the example.

The worked example uses the 10-point scale. Its final exam is not graded yet, so the weighted grade covers only the graded work, whose weights add up to {{result.course.counted}}.

## How a weighted grade is calculated

A weighted grade calculator gives each score a share of the course grade. Multiply each score by its weight, add the products, and divide by the total of the weights:

| Item | Grade | Weight | Grade × weight |
|---|---|---|---|
| {{result.rows.a.name}} | {{result.rows.a.percent}} | {{result.rows.a.weight}} | {{result.rows.a.product}} |
| {{result.rows.b.name}} | {{result.rows.b.percent}} ({{result.rows.b.grade}}) | {{result.rows.b.weight}} | {{result.rows.b.product}} |
| {{result.rows.c.name}} | {{result.rows.c.percent}} | {{result.rows.c.weight}} | {{result.rows.c.product}} |
| {{result.rows.d.name}} | {{result.rows.d.grade}} | {{result.rows.d.weight}} | {{result.rows.d.product}} |

The products add up to {{result.course.productSum}}, and the graded weights to {{result.course.counted}}: {{result.course.productSum}} ÷ {{result.course.counted}} = {{result.course.percent}}.

- Weights can be percents of the course or points: 20, 20 and 25 give the same grade as 4, 4 and 5.
- If the weights don't add up to 100, the result is the grade on the work graded so far. It changes once the rest is graded.
- If no row has a weight, every score counts the same, unless every score is in points (see the next section).
- A weighted grade is not a weighted GPA. A weighted GPA adds extra points for honors and AP classes across all your courses; use the [GPA calculator](/gpa-calculator/) for that. This page works out the grade for one course.

## Percentages or points

A percentage grade is the points earned divided by the points possible, times 100: 45/50 is {{result.rows.b.percent}}. Type either form; the calculator converts points to a percent for you.

Some courses add up all the points instead of weighting categories. Enter every score as points and leave every weight empty, and the calculator adds the points: 9/10 and 50/100 are {{result.points.earned}} of {{result.points.possible}} points, or {{result.points.total}}. Averaging the same two scores as percents would give {{result.points.average}}, because the 10-point quiz would count as much as the 100-point test. If your syllabus counts total points, use points without weights; if it gives each category a percent, use weights.

## Final grade: the score you need on your final exam

Final exam mode works as a final grade calculator. With w the final's weight as a fraction (35% is 0.35), the course grade is current × (1 − w) + final × w. Solved for the final:

score needed = (grade wanted − current × (1 − w)) ÷ w

With {{result.final.current}} so far, a final worth {{result.final.weight}} and {{result.final.target}} wanted, you need {{result.final.needed}} on the final. With 0% to 100% on the final, your course grade will be between {{result.final.low}} and {{result.final.high}}.

The score needed on the final for each letter, with the same grade so far and weight:

| Letter | 10-point scale | Plus/minus scale |
|---|---|---|
| A | {{result.final.tenPoint.A}} | {{result.final.plusMinus.A}} |
| B | {{result.final.tenPoint.B}} | {{result.final.plusMinus.B}} |
| C | {{result.final.tenPoint.C}} | {{result.final.plusMinus.C}} |
| D | {{result.final.tenPoint.D}} | {{result.final.plusMinus.D}} |

- A score needed above 100%, such as {{result.targets.a.needed}} for a course grade of {{result.targets.a.target}}, can only be reached with extra credit.
- If the score needed is 0% or less, you reach the grade whatever you score: {{result.targets.b.target}} is reached even with 0% on the final.
- Final exam mode assumes everything except the final is already graded. If other work is still to come, enter it as rows in Course grade instead.

## Letter grades and grade points

The calculator gives the letter grade and the grade points for the course grade on one of two published scales. On both, a letter starts at its cutoff.

| 10-point scale | Grade | Grade points |
|---|---|---|
| {{result.scales.tenPoint.A.letter}} | {{result.scales.tenPoint.A.range}} | {{result.scales.tenPoint.A.points}} |
| {{result.scales.tenPoint.B.letter}} | {{result.scales.tenPoint.B.range}} | {{result.scales.tenPoint.B.points}} |
| {{result.scales.tenPoint.C.letter}} | {{result.scales.tenPoint.C.range}} | {{result.scales.tenPoint.C.points}} |
| {{result.scales.tenPoint.D.letter}} | {{result.scales.tenPoint.D.range}} | {{result.scales.tenPoint.D.points}} |
| {{result.scales.tenPoint.F.letter}} | {{result.scales.tenPoint.F.range}} | {{result.scales.tenPoint.F.points}} |

The 10-point scale is Florida's statewide grading system for middle and high schools.

| Plus/minus scale | Grade | Grade points |
|---|---|---|
| {{result.scales.plusMinus.A.letter}} | {{result.scales.plusMinus.A.range}} | {{result.scales.plusMinus.A.points}} |
| {{result.scales.plusMinus.Am.letter}} | {{result.scales.plusMinus.Am.range}} | {{result.scales.plusMinus.Am.points}} |
| {{result.scales.plusMinus.Bp.letter}} | {{result.scales.plusMinus.Bp.range}} | {{result.scales.plusMinus.Bp.points}} |
| {{result.scales.plusMinus.B.letter}} | {{result.scales.plusMinus.B.range}} | {{result.scales.plusMinus.B.points}} |
| {{result.scales.plusMinus.Bm.letter}} | {{result.scales.plusMinus.Bm.range}} | {{result.scales.plusMinus.Bm.points}} |
| {{result.scales.plusMinus.Cp.letter}} | {{result.scales.plusMinus.Cp.range}} | {{result.scales.plusMinus.Cp.points}} |
| {{result.scales.plusMinus.C.letter}} | {{result.scales.plusMinus.C.range}} | {{result.scales.plusMinus.C.points}} |
| {{result.scales.plusMinus.Cm.letter}} | {{result.scales.plusMinus.Cm.range}} | {{result.scales.plusMinus.Cm.points}} |
| {{result.scales.plusMinus.D.letter}} | {{result.scales.plusMinus.D.range}} | {{result.scales.plusMinus.D.points}} |
| {{result.scales.plusMinus.F.letter}} | {{result.scales.plusMinus.F.range}} | {{result.scales.plusMinus.F.points}} |

The plus/minus scale is the grading scale policy of SUNY Broome Community College. In the example, {{result.course.percent}} is a {{result.course.tenLetter}} worth {{result.course.tenPoints}} points on the 10-point scale and a {{result.course.plusLetter}} worth {{result.course.plusPoints}} grade points on the plus/minus scale.

Grade points measure one course on the 4.0 scale. Schools set their own cutoffs: some don't use pluses and minuses, and others start a D or an F at a different percent. Check the scale in your syllabus or your school's grading policy.

## Extra credit, zeros and missing work

- A 0 counts, and an empty score does not. Grades of 105, 90 and 0 average {{result.extra.percent}}; with the 0 left empty, the other two grades average {{result.missing.percent}}.
- Scores up to 200% are accepted, for extra credit: 105 or 52/50.
- A weight of 0 keeps a row in the list without counting it.

## Rounding

- The course grade is rounded to 2 decimals, and its letter comes from the rounded grade. A grade that rounds to 90%, such as 89.996%, is an A on the 10-point scale.
- A letter starts at its cutoff: 89.99% is a B on the 10-point scale. Some schools and teachers round 89.5 up to 90; ask yours how it rounds.
- The score needed on the final is rounded up to 2 decimals, so it is always enough.

## Limits

- Two US letter scales only. UK, Australian, Indian and other grading systems are not supported, and neither are pass/fail or standards-based grades.
- No dropped lowest score. Leave out the score your teacher drops.
- A category with many scores takes one row: enter the category's average (the [average calculator](/average-calculator/) finds it) with the category's weight, or split its weight across the scores.
- One course at a time. To combine courses into a GPA, use the [GPA calculator](/gpa-calculator/).
- At most 20 rows.
- The calculator does the arithmetic for the scale and weights you choose. Your school's records decide your grade.

## Sources

- [Florida Statutes 2026, s. 1003.437, Middle and high school grading system](https://www.flsenate.gov/Laws/Statutes/2026/1003.437) (The Florida Senate; accessed 2026-12-13). Supports: the 10-point scale, A 90–100 to F 0–59, worth 4 to 0 points.
- [AA4010 Grading Scale Policy](https://sunybroome.edu/policies-procedures/aa4010-grading-scale-policy/) (SUNY Broome Community College, approved 2023-05-25; accessed 2026-12-13). Supports: the plus/minus scale, A from 93 to D from 60, worth 4.0 to 1.0.
- [How to Convert Your GPA to a 4.0 Scale](https://bigfuture.collegeboard.org/plan-for-college/college-basics/how-to-convert-gpa-4.0-scale) (BigFuture, College Board; accessed 2026-12-13). Supports: some schools don't use pluses and minuses and others use different grade cutoffs, and a weighted GPA gives extra points for honors and AP classes.

## Your grades stay on your device

The grades are worked out in your browser. Nothing you type is uploaded. Your inputs go into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server; anyone you send the link to sees your grades. School tools are on the [School tools](/school/) page, and every tool is in [all tools](/tools/).
