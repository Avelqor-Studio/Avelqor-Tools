---
title: "Number to Words: Amount in Words for Checks and Invoices"
description: "Number to words: write a number in words, an amount in dollars, pounds or euros with cents, or the amount line of a check. Nothing you type is sent to us."
h1: "Number to Words"
subtitle: "Write a number in words, as an amount with its currency and cents, or as the amount line of a check."
primaryKeyword: "number to words"
directAnswer: "A number to words converter writes a number as you would say it. {{result.sample.read}} becomes “{{result.sample.words}}”, or “{{result.sample.currency}}” as an amount in dollars. On a US check it is written “{{result.sample.check}}”, before the printed word DOLLARS. American English usually leaves out “and” after hundred; British English keeps it."
updated: 2026-12-12
example:
  sample: "1234.56"
  hundred: "105"
  thousand: "2003"
  small: "0.50"
  penny: "0.01"
  whole: "1500"
  million: "2000000"
  uk: "56.23"
  half: "1.5"
  year: "1984"
workedExample:
  inputs:
    - label: "Number"
      value: "{{result.sample.read}}"
  results:
    - label: "Words"
      value: "{{result.sample.words}}"
    - label: "Words, British style"
      value: "{{result.sample.british}}"
    - label: "Amount in US dollars"
      value: "{{result.sample.currency}}"
    - label: "Check amount"
      value: "{{result.sample.check}}"
    - label: "Amount in Title Case"
      value: "{{result.sample.title}}"
faq:
  - q: "How do I write a number in words?"
    a: "Write each group of three digits in words, followed by its name: thousand, million, billion and so on. Numbers from 21 to 99 take a hyphen, except round tens such as thirty. The number to words converter does this as you type: {{result.sample.read}} is “{{result.sample.words}}”. Decimals are read digit by digit after the word “point”."
  - q: "How do I write a check amount with cents in words?"
    a: "Write the dollars in words, then “and”, then the cents as a fraction of 100, and draw a line to the printed word DOLLARS: “{{result.sample.check}}”. For a whole amount, write “and 00/100”: “{{result.whole.check}}”. Start at the far left of the line, and make sure the words match the amount in the box."
  - q: "Which amount counts if the words and figures on a check or cheque differ?"
    a: "The words. In the US, the Uniform Commercial Code says words prevail over numbers, and in the UK the Bills of Exchange Act 1882 says the sum in words is the amount payable. A check filled in wrongly can also be returned unpaid, so make sure the words and the figures match before you sign it."
  - q: "Is it “one hundred five” or “one hundred and five”?"
    a: "Both are correct. American English usually leaves out “and”: “{{result.hundred.words}}”. British English keeps it, also after thousand: “{{result.hundred.british}}”, “{{result.thousand.british}}”. Choose Add “and” (British style) for the British form. The Check amount style never adds it, because there “and” comes before the cents."
  - q: "How do I write an amount under one dollar in words?"
    a: "Write the cents only: {{result.small.read}} is “{{result.small.currency}}”. On a check the dollars are written as zero: “{{result.small.check}}”. In pounds, {{result.penny.read}} is “{{result.penny.gbp}}”, and two or more are pence."
  - q: "Should an amount in words start with a capital letter?"
    a: "On a check, sentence case is the usual form, with a capital only at the start: “{{result.sample.check}}”. Choose Title Case or UPPERCASE to match the style of a document. Capital letters do not change the amount."
  - q: "Is it “pence” or “pennies”, and “euros” or “euro”?"
    a: "For an amount of money in pounds, write one penny and two or more pence: “{{result.uk.gbp}}”. For euros, the converter writes the English plurals euros and cents: “{{result.sample.eur}}”. If a document you are matching uses another form, edit the copied words to match it."
  - q: "What comes after a trillion?"
    a: "A quadrillion, then a quintillion. Each name is a thousand times the one before it: a {{result.scales.quadrillion.name}} is 1 followed by {{result.scales.quadrillion.zeros}} zeros and a {{result.scales.quintillion.name}} is 1 followed by {{result.scales.quintillion.zeros}} zeros. In Britain a billion once meant a million million; it now means a thousand million, as in American English."
---

Use this number to words converter to write a number in words, or to write an amount in words for a check, an invoice or a contract. It converts numbers to words in three styles: plain words, an amount with its currency and cents, or the amount line of a US check. A Read as line shows the number as it was read, so you can compare it with your figures before you copy the words.

## How to use the number to words converter

1. Type or paste the Number. Use a point for decimals; commas or spaces between thousands, a minus sign and a $, £ or € in front are fine.
2. Choose how to Write as: Words, Amount (with a currency and its cents) or Check amount.
3. For an Amount, choose the Currency: US, Canadian, Australian or New Zealand dollar, pound sterling or euro. A symbol typed in front must match it.
4. Choose the Letter case: lowercase, Sentence case, Title Case or UPPERCASE.
5. Choose Add “and” (British style) for “one hundred and five”, and End with “only” to close an amount.
6. Compare the Read as line with your figures, then select Copy words. Copy link shares your inputs in a link, and Reset goes back to the starting number and options.

The worked example uses {{result.sample.read}} with the default options: no “and” after hundred, in lowercase. The check amount is in sentence case, as checks usually are. To work out the VAT on an invoice total before you write it in words, use the [VAT calculator](/vat-calculator/).

## How to write a check amount in words

On a US check (a cheque in British English), the amount is written twice: in figures in the box, and in words on the line that ends with the printed word DOLLARS. The words line gives the dollars in words, then “and”, then the cents as a fraction of 100: {{result.sample.read}} is written “{{result.sample.check}}”.

- A whole amount ends in “and 00/100”: {{result.whole.read}} is “{{result.whole.check}}”.
- An amount under one dollar starts with zero: {{result.small.read}} is “{{result.small.check}}”.
- Start at the far left of the line and draw a line through the space left before DOLLARS, so nothing can be added.
- If the words and the figures differ, the words count. Make sure they match before you sign.

On a UK cheque, the pounds and pence are written in words, often ending with “only”: choose Amount, Pound sterling, End with “only” and Sentence case for “{{result.uk.gbpOnly}}”.

## Writing an amount in words for an invoice or contract

An invoice or a contract often states an amount in words as well as in figures, so a typing mistake in either one shows. Choose Amount to write the currency and its cents in words: {{result.sample.read}} US dollars is “{{result.sample.currency}}”, and in pounds sterling “{{result.sample.gbp}}”.

- Exactly one takes the singular and any other number the plural, including zero dollars: one dollar, two dollars; one cent, two cents; one penny, two pence; one euro, two euros.
- A whole amount names no cents: {{result.million.read}} euros is “{{result.million.eur}}”.
- An amount under one names only the cents: “{{result.small.currency}}”.
- End with “only” closes the amount so nothing can be added after it.

To find the date a payment is due, use the [days from today calculator](/days-from-today/).

## “And” in British and American English

American English usually leaves “and” out of whole numbers: {{result.hundred.read}} is “{{result.hundred.words}}”. British English puts it after hundred when tens or units follow, and before a last group under one hundred: “{{result.hundred.british}}” and “{{result.thousand.british}}”. Choose Add “and” (British style) for the British form; both forms mean the same number.

On a US check, “and” comes before the cents (“{{result.sample.check}}”), so the Check amount style never adds a British “and” to the dollars.

## Hyphens and capital letters

Numbers from twenty-one to ninety-nine take a hyphen, also inside larger numbers: {{result.sample.read}} is “{{result.sample.words}}”. Round tens and the words hundred, thousand and million take none.

| Letter case | {{result.sample.read}} as an amount in US dollars |
|---|---|
| lowercase | {{result.sample.currency}} |
| Sentence case | {{result.sample.sentence}} |
| Title Case | {{result.sample.title}} |
| UPPERCASE | {{result.sample.upper}} |

Title Case capitalizes each word and each part of a hyphenated number, but leaves “and” lowercase. Capital letters do not change the amount.

## How large numbers are named

English names each group of three digits. Each name is a thousand times the one before it, which is called the short scale:

| Name | Number | Zeros |
|---|---|---|
| {{result.scales.thousand.name}} | {{result.scales.thousand.number}} | {{result.scales.thousand.zeros}} |
| {{result.scales.million.name}} | {{result.scales.million.number}} | {{result.scales.million.zeros}} |
| {{result.scales.billion.name}} | {{result.scales.billion.number}} | {{result.scales.billion.zeros}} |
| {{result.scales.trillion.name}} | {{result.scales.trillion.number}} | {{result.scales.trillion.zeros}} |
| {{result.scales.quadrillion.name}} | {{result.scales.quadrillion.number}} | {{result.scales.quadrillion.zeros}} |
| {{result.scales.quintillion.name}} | {{result.scales.quintillion.number}} | {{result.scales.quintillion.zeros}} |

In Britain a billion once meant a million million, on the older long scale. In 1974 the Prime Minister told Parliament that billion was by then used internationally to mean a thousand million, and the converter uses that meaning. {{result.million.read}} is “{{result.million.words}}”.

## Decimals and negative numbers

In the Words style, the digits after the point are read one by one, as they are written: {{result.sample.read}} is “{{result.sample.words}}”. Zeros at the end are kept, because they were typed. A minus sign in front is read as “minus”.

An Amount or a Check amount takes at most 2 digits after the point, and is never rounded: a third digit shows a message instead, so round it to 2 decimal places yourself. A number such as 1.500 also shows how to type it if you meant thousands. A single digit after the point counts as tens of cents, so {{result.half.read}} is “{{result.half.currency}}”. Amounts of money can't be negative here.

## Limits

- English only, with the short scale. Indian numbering (lakh and crore) and other languages are not supported.
- Up to {{result.limits.digits}} digits before the point and {{result.limits.decimals}} after it (2 for an amount of money), so the largest number starts “{{result.limits.largest}}”. Scientific notation, such as 1e6, is not read.
- A comma is never read as a decimal point: “1,5” shows a message. A point followed by 3 digits, such as 1.500, is read as a decimal, and a hint says so.
- Six currencies only: US, Canadian, Australian and New Zealand dollars, pounds sterling and euros.
- The Check amount style follows the US check layout and takes only a $ in front; for a UK cheque, use Amount with End with “only”.
- No ordinal numbers (first, twenty-first), no words to numbers and no fractions in words (fifty-six hundredths).
- Years are read as numbers: {{result.year.read}} is “{{result.year.words}}”, not “nineteen eighty-four”.
- The converter writes out the number you type. It does not review a check, an invoice or a contract for you.

## Sources

- [§ 3-114. Contradictory terms of instrument](https://www.law.cornell.edu/ucc/3/3-114) (Uniform Commercial Code, Legal Information Institute, Cornell Law School; accessed 2026-12-12). Supports: on a check in the US, words prevail over numbers.
- [Bills of Exchange Act 1882, section 9](https://www.legislation.gov.uk/ukpga/Vict/45-46/61/section/9) (legislation.gov.uk; accessed 2026-12-12). Supports: in the UK, when the sum in words and in figures differ, the sum in words is the amount payable.
- [How to write a check](https://www.chase.com/personal/banking/education/basics/how-to-write-a-check) (Chase; accessed 2026-12-12). Supports: the dollars in words with the cents as a fraction of 100, and the amount in the box matching the words.
- [How to write a check in 6 easy steps](https://www.capitalone.com/learn-grow/money-management/how-to-write-a-check/) (Capital One, 2026-08-27; accessed 2026-12-12). Supports: sentence case, “00/100” for a whole amount, and writing from the far left with a line through the space left.
- [How to write a cheque](https://www.money.co.uk/current-accounts/how-to-write-a-cheque) (money.co.uk, 2026-06-04; accessed 2026-12-12). Supports: pounds and pence in words ending with “only” on a UK cheque, and a cheque filled in wrongly being returned unpaid.
- [Chicago Style Workout 17: Hyphens, Part 1](https://cmosshoptalk.com/?p=4801) (CMOS Shop Talk, The Chicago Manual of Style, updated 2025-01-25; accessed 2026-12-12). Supports: twenty-one to ninety-nine take a hyphen.
- [1066 and all that: How to say years](https://dictionaryblog.cambridge.org/2017/10/04/1066-and-all-that-how-to-say-years/) (Liz Walter, About Words, Cambridge Dictionary blog, 2017-10-04; accessed 2026-12-12). Supports: British “two thousand and three” and “four hundred and sixty-five” against American forms without “and”.
- [Billion (Definition)](https://api.parliament.uk/historic-hansard/written-answers/1974/dec/20/billion-definition) (Hansard, written answer, 20 December 1974; accessed 2026-12-12). Supports: the Prime Minister's 1974 answer that billion was used internationally to mean a thousand million.
- [euro](https://learn.microsoft.com/en-us/style-guide/a-z-word-list-term-collections/e/euro) (Microsoft Writing Style Guide, updated 2026-10-15; accessed 2026-12-12). Supports: the plural euros, and 100 cents to the euro.

## Your numbers stay on your device

The number is written out in your browser. Nothing you type is uploaded. Your inputs go into the page address only when you select Copy link, after a # sign, a part browsers do not send to a server; anyone you send the link to sees the number. Text tools are on the [Text tools](/text/) page, and every tool is in [all tools](/tools/).
