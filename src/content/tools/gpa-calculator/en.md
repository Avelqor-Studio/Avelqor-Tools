---
title: "GPA Calculator: College, High School and Weighted GPA"
description: "GPA calculator: find your college or high school GPA from letter grades and credits, with weighted and cumulative GPA. Nothing you type is sent to us."
h1: "GPA Calculator"
subtitle: "Work out your GPA on the 4.0 scale from letter grades and credits, with a weighted GPA for honors and AP classes and a cumulative GPA."
primaryKeyword: "gpa calculator"
directAnswer: "A GPA calculator multiplies each course's grade points by its credits, adds the results and divides by the total credits. In the example, {{result.term.courses}} courses worth {{result.term.credits}} credits earn {{result.term.qualityPoints}} quality points, a GPA of {{result.term.gpa}} on the 4.0 scale. Added to a {{result.cumulative.priorGpa}} GPA over {{result.cumulative.priorCredits}} earlier credits, the cumulative GPA is {{result.cumulative.gpa}}."
updated: 2026-12-13
example:
  names: ["English Composition", "Calculus I", "General Chemistry I", "Chemistry Lab", "Intro to Psychology"]
  grades: ["B+", "A−", "B", "A", "C+"]
  credits: ["3", "4", "4", "1", "3"]
  scale: "plusMinus"
  priorGpa: "3.40"
  priorCredits: "30"
  hsNames: ["English 10 Honors", "AP World History", "Algebra II", "Chemistry Honors", "Spanish II"]
  hsGrades: ["A", "B", "B", "C", "A"]
  hsCredits: ["1", "1", "1", "1", "1"]
  hsLevels: ["honors", "advanced", "regular", "honors", "regular"]
  hsScale: "aToF"
workedExample:
  inputs:
    - label: "{{result.rows.a.name}} ({{result.rows.a.credits}} credits)"
      value: "{{result.rows.a.grade}}"
    - label: "{{result.rows.b.name}} ({{result.rows.b.credits}} credits)"
      value: "{{result.rows.b.grade}}"
    - label: "{{result.rows.c.name}} ({{result.rows.c.credits}} credits)"
      value: "{{result.rows.c.grade}}"
    - label: "{{result.rows.d.name}} ({{result.rows.d.credits}} credit)"
      value: "{{result.rows.d.grade}}"
    - label: "{{result.rows.e.name}} ({{result.rows.e.credits}} credits)"
      value: "{{result.rows.e.grade}}"
  results:
    - label: "Quality points"
      value: "{{result.term.qualityPoints}} over {{result.term.credits}} credits"
    - label: "GPA (plus/minus scale)"
      value: "{{result.term.gpa}}"
    - label: "Cumulative GPA, with {{result.cumulative.priorGpa}} over {{result.cumulative.priorCredits}} credits so far"
      value: "{{result.cumulative.gpa}}"
faq:
  - q: "How do I calculate my GPA?"
    a: "Turn each letter grade into grade points, multiply by the course's credits to get its quality points, add them up and divide by the total credits. In the example, {{result.term.courses}} courses worth {{result.term.credits}} credits earn {{result.term.qualityPoints}} quality points, and {{result.term.qualityPoints}} ÷ {{result.term.credits}} is a GPA of {{result.term.gpa}}. The GPA calculator does this as you choose each grade."
  - q: "What is the difference between a weighted and an unweighted GPA?"
    a: "An unweighted GPA uses the 4.0 scale for every class. A weighted GPA adds points for harder classes, so an A in an AP class can count as {{result.bonus.apA}}. In the high school example, the same grades give an unweighted GPA of {{result.hs.gpa}} and a weighted GPA of {{result.hs.weighted}}. Check which one your school reports."
  - q: "How many points do honors and AP classes add?"
    a: "It depends on the school. Under Florida's statewide rule for high schools, an honors class adds {{result.bonus.honors}} points and an AP, IB, AICE or dual enrollment class adds {{result.bonus.advanced}} points to any grade from A to D, and an F adds nothing. The calculator uses these amounts. Other systems differ: the University of California adds 1 point per semester of an approved honors-level class and none for a D or an F."
  - q: "How do I calculate my cumulative GPA?"
    a: "Multiply your GPA so far by the credits it covers to get your quality points so far, add this term's quality points and divide by all the credits. A {{result.cumulative.priorGpa}} GPA over {{result.cumulative.priorCredits}} credits is {{result.cumulative.priorQuality}} quality points; with this term's {{result.term.qualityPoints}} the total is {{result.cumulative.totalQuality}} over {{result.cumulative.totalCredits}} credits, a cumulative GPA of {{result.cumulative.gpa}}. This is the cumulative college GPA your transcript shows across all your terms."
  - q: "Is an A+ worth more than 4.0?"
    a: "On the plus/minus scale here an A+ is worth {{result.scales.plusMinus.Ap.points}}, the same as an A, as in Southern Connecticut State University's catalog. Some programs count it higher: the University of Chicago's Business scale gives an A+ 4.33. Check your school's catalog."
  - q: "Do pass/fail, withdrawn or incomplete classes count in my GPA?"
    a: "Usually not. Southern Connecticut State University, for example, leaves Pass, Withdrawn and Incomplete grades out of the GPA. Leave those classes out, or leave their grade empty. An F does count: it is worth 0 points, and its credits are added to the total."
  - q: "Does a class with more credits affect my GPA more?"
    a: "Yes. In the example, the {{result.rows.b.credits}}-credit {{result.rows.b.grade}} adds {{result.rows.b.quality}} quality points and the {{result.rows.d.credits}}-credit {{result.rows.d.grade}} adds {{result.rows.d.quality}}. Counted as equal classes, the same grades would give {{result.term.equalGpa}} instead of {{result.term.gpa}}."
  - q: "Do colleges use my weighted GPA?"
    a: "Not always. Colleges may adjust or remove the weighting on your high school GPA to compare applicants from different schools, and some apply their own. The University of California, for example, recalculates a GPA from 10th and 11th grade courses, with at most 8 extra points for honors-level classes."
---

Use this GPA calculator to work out your grade point average from your letter grades and credits. As a college GPA calculator, it adds this term to your GPA so far to give your cumulative GPA. As a high school GPA calculator, it gives your unweighted GPA and, when you mark honors, AP, IB or dual enrollment classes, your weighted GPA. To turn a percent into a letter first, use the [grade calculator](/grade-calculator/).

## How to use the GPA calculator

1. Choose the Letter scale your school uses: A to F, or plus/minus (A+ to D−). Switching to A to F drops each plus or minus, so a B+ becomes a B.
2. Enter a row for each course: an optional name, the letter grade and the credits (credit hours or units). Add course adds a row, up to 20.
3. Leave the grade empty for a course without a grade yet, or one that doesn't count, such as a pass/fail class. Leave every credit empty to count each course the same.
4. For a weighted GPA, select Count honors and AP classes, then choose each course's Level: Regular, Honors, or AP, IB or dual enrollment.
5. For a cumulative GPA, enter your GPA so far and the credits it covers, from your transcript.
6. Read your GPA, with the weighted and cumulative GPA when they apply. Copy result copies the result as text. Copy link shares your inputs in a link, and Reset goes back to the example.

## How GPA is calculated

Each letter grade is worth a number of grade points. Multiply each course's grade points by its credits to get its quality points, add the quality points, and divide by the total credits:

GPA = Σ(grade points × credits) ÷ Σ(credits)

This is a [weighted average](/average-calculator/) of grade points, with credits as the weights.

| Course | Grade | Credits | Grade points | Quality points |
|---|---|---|---|---|
| {{result.rows.a.name}} | {{result.rows.a.grade}} | {{result.rows.a.credits}} | {{result.rows.a.points}} | {{result.rows.a.quality}} |
| {{result.rows.b.name}} | {{result.rows.b.grade}} | {{result.rows.b.credits}} | {{result.rows.b.points}} | {{result.rows.b.quality}} |
| {{result.rows.c.name}} | {{result.rows.c.grade}} | {{result.rows.c.credits}} | {{result.rows.c.points}} | {{result.rows.c.quality}} |
| {{result.rows.d.name}} | {{result.rows.d.grade}} | {{result.rows.d.credits}} | {{result.rows.d.points}} | {{result.rows.d.quality}} |
| {{result.rows.e.name}} | {{result.rows.e.grade}} | {{result.rows.e.credits}} | {{result.rows.e.points}} | {{result.rows.e.quality}} |

The quality points add up to {{result.term.qualityPoints}} over {{result.term.credits}} credits: {{result.term.qualityPoints}} ÷ {{result.term.credits}} = {{result.term.gpa}}.

- Without credits, every course counts the same: add the grade points and divide by the number of courses. The same grades give {{result.term.equalSum}} ÷ {{result.term.equalCount}} = {{result.term.equalGpa}}, because the {{result.rows.d.credits}}-credit {{result.rows.d.name}} counts as much as the {{result.rows.b.credits}}-credit {{result.rows.b.name}}.
- A course with credits but no grade is not counted.
- The GPA is rounded to 2 decimals, half up: 3.125 becomes 3.13. Your transcript shows how your school rounds.

## Letter grades on the 4.0 scale

The calculator turns each letter into grade points on one of two published scales.

| A to F | Grade points |
|---|---|
| {{result.scales.aToF.A.letter}} | {{result.scales.aToF.A.points}} |
| {{result.scales.aToF.B.letter}} | {{result.scales.aToF.B.points}} |
| {{result.scales.aToF.C.letter}} | {{result.scales.aToF.C.points}} |
| {{result.scales.aToF.D.letter}} | {{result.scales.aToF.D.points}} |
| {{result.scales.aToF.F.letter}} | {{result.scales.aToF.F.points}} |

The A to F scale is Florida's statewide grading system for middle and high schools, the scale the grade calculator calls 10-point.

| Plus/minus | Grade points |
|---|---|
| {{result.scales.plusMinus.Ap.letter}} | {{result.scales.plusMinus.Ap.points}} |
| {{result.scales.plusMinus.A.letter}} | {{result.scales.plusMinus.A.points}} |
| {{result.scales.plusMinus.Am.letter}} | {{result.scales.plusMinus.Am.points}} |
| {{result.scales.plusMinus.Bp.letter}} | {{result.scales.plusMinus.Bp.points}} |
| {{result.scales.plusMinus.B.letter}} | {{result.scales.plusMinus.B.points}} |
| {{result.scales.plusMinus.Bm.letter}} | {{result.scales.plusMinus.Bm.points}} |
| {{result.scales.plusMinus.Cp.letter}} | {{result.scales.plusMinus.Cp.points}} |
| {{result.scales.plusMinus.C.letter}} | {{result.scales.plusMinus.C.points}} |
| {{result.scales.plusMinus.Cm.letter}} | {{result.scales.plusMinus.Cm.points}} |
| {{result.scales.plusMinus.Dp.letter}} | {{result.scales.plusMinus.Dp.points}} |
| {{result.scales.plusMinus.D.letter}} | {{result.scales.plusMinus.D.points}} |
| {{result.scales.plusMinus.Dm.letter}} | {{result.scales.plusMinus.Dm.points}} |
| {{result.scales.plusMinus.F.letter}} | {{result.scales.plusMinus.F.points}} |

The plus/minus scale is the one in Southern Connecticut State University's undergraduate catalog. Schools set their own points: some have no A+ or D−, and some count an A+ above 4.0. To find the letter for a percent, use the [grade calculator](/grade-calculator/); its plus/minus scale has no A+, D+ or D−.

## High school GPA: unweighted and weighted

An unweighted high school GPA counts every class on the 4.0 scale. A weighted GPA adds points for harder classes. Under Florida's statewide rule, an honors class adds {{result.bonus.honors}} and an AP, IB, AICE or dual enrollment class adds {{result.bonus.advanced}} to any grade from A to D, so an A in an honors class is worth {{result.bonus.honorsA}} and an A in an AP class {{result.bonus.apA}}. An F adds nothing. The calculator uses these amounts. The rule lists whole letters only, so adding the same points to a plus or minus grade is this calculator's own choice.

| Course | Grade | Level | Unweighted | Weighted |
|---|---|---|---|---|
| {{result.hs.rows.a.name}} | {{result.hs.rows.a.grade}} | {{result.hs.rows.a.level}} | {{result.hs.rows.a.points}} | {{result.hs.rows.a.weighted}} |
| {{result.hs.rows.b.name}} | {{result.hs.rows.b.grade}} | {{result.hs.rows.b.level}} | {{result.hs.rows.b.points}} | {{result.hs.rows.b.weighted}} |
| {{result.hs.rows.c.name}} | {{result.hs.rows.c.grade}} | {{result.hs.rows.c.level}} | {{result.hs.rows.c.points}} | {{result.hs.rows.c.weighted}} |
| {{result.hs.rows.d.name}} | {{result.hs.rows.d.grade}} | {{result.hs.rows.d.level}} | {{result.hs.rows.d.points}} | {{result.hs.rows.d.weighted}} |
| {{result.hs.rows.e.name}} | {{result.hs.rows.e.grade}} | {{result.hs.rows.e.level}} | {{result.hs.rows.e.points}} | {{result.hs.rows.e.weighted}} |

With 1 credit each, the unweighted GPA is {{result.hs.sum}} ÷ {{result.hs.credits}} = {{result.hs.gpa}} and the weighted GPA is {{result.hs.weightedSum}} ÷ {{result.hs.credits}} = {{result.hs.weighted}}.

- The Florida rule applies to students who start grade 9 in 2026–27 or later. Other states and districts set their own weights, and some don't weight at all.
- Colleges may recalculate your GPA with their own rules when you apply.

## College GPA: your cumulative GPA across terms

A college transcript can show two GPAs: the GPA for one term and the cumulative GPA for all your terms. To add a term to your GPA so far, turn the GPA so far back into quality points:

cumulative GPA = (GPA so far × credits so far + this term's quality points) ÷ (credits so far + this term's credits)

In the example, that is ({{result.cumulative.priorQuality}} + {{result.term.qualityPoints}}) ÷ {{result.cumulative.totalCredits}} = {{result.cumulative.gpa}}.

- A GPA on a transcript is already rounded, so the cumulative GPA can differ from your school's by 0.01.
- Transfer credits are often left out of the GPA: enter only the credits your GPA so far is based on.
- With honors or AP classes counted, the calculator adds the weighted term GPA to your GPA so far. Enter a GPA so far of the same kind.

## Classes that don't count

- Pass/fail, withdrawn and incomplete classes are usually left out of the GPA. Leave them out, or leave their grade empty.
- An F counts: 0 grade points, with its credits added to the total.
- A course of 0 credits counts nothing.
- A repeated class counts the way your school's rules say.

## Limits

- Two US letter scales and Florida's honors and AP weights only. UK, Indian 10-point CGPA, Australian 7-point and other grading systems are not supported.
- Letter grades only: to turn a percent into a letter, use the [grade calculator](/grade-calculator/).
- At most 20 courses: enter earlier terms as your GPA so far.
- No grade replacement for repeated classes.
- No mix of quarter and semester credits: convert them to one kind first.
- The calculator does the arithmetic for the scale, credits and levels you choose. Your school's records decide your GPA.

## Sources

- [Florida Statutes 2026, s. 1003.437, Middle and high school grading system](https://www.flsenate.gov/Laws/Statutes/2026/1003.437) (The Florida Senate; accessed 2026-12-13). Supports: the A to F scale, worth 4 to 0 points.
- [Rule 6A-1.09953, Statewide Uniform Weighted Grading System in Honors and Articulated Accelerated Courses](https://www.flrules.org/gateway/ruleNo.asp?id=6A-1.09953) (Florida Administrative Code, effective 2026-09-02; accessed 2026-12-13). Supports: 0.5 extra points for honors and 1.0 for AP, IB, AICE and dual enrollment classes on completion, none for an F, and the students it applies to.
- [Grades and Grade Point Average (GPA)](https://catalog.southernct.edu/undergraduate/grade-policies/grade-system-and-grade-point-average.html) (Southern Connecticut State University, Undergraduate Catalog 2026–2027; accessed 2026-12-13). Supports: the plus/minus scale from A+ 4.0 to D− 0.7, quality points divided by credits, and the grades and transfer credits left out of the GPA.
- [How to Convert Your GPA to a 4.0 Scale](https://bigfuture.collegeboard.org/plan-for-college/college-basics/how-to-convert-gpa-4.0-scale) (BigFuture, College Board; accessed 2026-12-13). Supports: a GPA without credits divides by the number of classes, some schools weight AP and honors classes, and colleges may adjust or remove weighting.
- [GPA requirement](https://admission.universityofcalifornia.edu/admission-requirements/first-year-requirements/gpa-requirement.html) (University of California Admissions; accessed 2026-12-13). Supports: 1 extra point per semester of a UC-approved honors-level class, none for a D or an F, at most 8, from 10th and 11th grade courses.
- [Grading System](https://registrar.uchicago.edu/records/grading/grading-system) (University of Chicago, Office of the Registrar; accessed 2026-12-13). Supports: an A+ worth 4.33 on the Business scale.

## Your grades stay on your device

The GPA is worked out in your browser. Nothing you type is uploaded. Your inputs go into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server; anyone you send the link to sees your grades. School tools are on the [School tools](/school/) page, and every tool is in [all tools](/tools/).
