---
title: "Text Compare: Diff Checker to Find Differences in Two Texts"
description: "Text compare and diff checker: paste two texts to see the lines removed and added, with the changed words marked. Nothing you type is sent to us."
h1: "Text Compare"
subtitle: "Compare two texts line by line and see the lines removed and added, with the changed words marked, as you type."
primaryKeyword: "text compare"
directAnswer: "A text compare tool shows what changed between two versions of a text. Paste the original in one box and the changed text in the other: each line that differs is marked as removed or added, and the changed words inside it are marked too. In the example, {{result.summary.removed}} lines are removed, {{result.summary.added}} added and {{result.summary.unchanged}} unchanged; a changed line counts as one removed and one added."
updated: 2026-12-12
example:
  original: |-
    The client will pay each invoice within 30 days of receiving it.
    Invoices are sent by email at the end of each month.
    Payment is made by bank transfer to the account named on the invoice.
    A late fee of 2% a month applies to any amount unpaid after the due date.
    Either party may end this agreement with 14 days' written notice.
    Work completed before the end date will be paid in full.
  changed: |-
    The client will pay each invoice within 14 calendar days of receiving it.
    Invoices are sent by email at the end of each month.
    Payment is made by bank transfer to the account named on the invoice.
    Either party may end this agreement with 14 days' written notice.
    Work completed before the end date will be paid in full.
    Expenses must be agreed in writing before they are incurred.
workedExample:
  inputs:
    - label: "Original text"
      value: "The payment terms quoted under How to use the text compare tool: {{result.original}}"
    - label: "Changed text"
      value: "The revised terms quoted below them: {{result.changed}}"
  results:
    - label: "Lines removed"
      value: "{{result.summary.removed}}"
    - label: "Lines added"
      value: "{{result.summary.added}}"
    - label: "Unchanged lines"
      value: "{{result.summary.unchanged}}"
    - label: "Changed words"
      value: "In line {{result.words.line}}, {{result.words.removed}} removed and {{result.words.added}} added"
faq:
  - q: "How do I compare two texts for differences?"
    a: "Paste the original text in the first box of the text compare tool and the changed text in the second. The differences appear as you type: each line that differs is marked as removed or added, removed words are struck through and added words are underlined. The summary counts the lines removed, added and unchanged, and says when the texts are identical."
  - q: "Why does a changed line show as one line removed and one added?"
    a: "Whole lines are compared first, then the words inside each changed line. So a line where one word changed counts as the old line removed and the new line added, with the changed words marked: in the example, {{result.words.removed}} is removed and {{result.words.added}} added in line {{result.words.line}}. A paragraph moved to another place shows the same way, removed where it was and added where it is now."
  - q: "How do I compare two Word documents or PDFs?"
    a: "Copy the text of each document and paste it into the two boxes. Only the text is compared: formatting, images, comments and tracked changes are not. Text copied from a PDF usually has a line break at the end of every line, so compare PDF text with PDF text; compared with the same text from a word processor, most lines would show as changed."
  - q: "Can I ignore differences in capital letters or spaces?"
    a: "Yes. Ignore case treats “Invoice” and “invoice” as the same. Ignore extra spaces ignores spaces and tabs at the start and end of each line and counts a run of them inside a line as one space; a space between two words still counts, so “data base” and “database” differ. Line endings never count as a difference."
  - q: "What is a unified diff, and how do I save the differences?"
    a: "A unified diff is the format the diff -u command prints: a header naming the two texts, then each change with up to 3 unchanged lines around it. Removed lines start with -, added lines with + and unchanged lines with a space. Copy differences puts it on the clipboard, and Download differences saves it as text-compare.diff, made on your device."
  - q: "Can I use this diff checker for code, CSV or JSON?"
    a: "Yes, as plain text: any text is compared line by line. The tool knows nothing about the syntax, so JSON keys or CSV columns in a different order show as changes even when the data means the same. Ignore extra spaces hides changes in indentation, so leave it off when indentation matters."
  - q: "Can I compare confidential documents here?"
    a: "Both texts are compared in your browser. Nothing you type is sent to us, saved or put in the page address, and there is no share link; reloading the page empties both boxes. The .diff file is made on your device. Copied or downloaded differences contain your text, so they are only as private as the place you paste or save them."
---

Use this text compare tool to see what changed between two versions of a text, such as a draft and its edit or two versions of a contract clause. It works as a diff checker: lines removed and added are marked, the changed words inside them are struck through or underlined, and a summary counts the lines. The comparison updates as you type.

## How to use the text compare tool

1. Paste or type the original text in Original text and the new version in Changed text. Nothing is compared until both boxes hold text. The differences update as you type; with very long texts they update a moment after you stop typing.
2. Choose Side by side to see the two texts next to each other, or Inline to see removed lines above the lines that replaced them. On a narrow screen the page opens in Inline.
3. Turn on Ignore case or Ignore extra spaces to hide differences that don't matter to you. Both are off at first, as in the worked example.
4. Read the summary, then the differences. Long stretches of unchanged lines are folded to 3 lines either side of a change; select Show unchanged lines to open one.
5. Select Swap texts to swap the two boxes, Copy differences to put the differences on the clipboard, or Download differences to save them as a .diff file made on your device. Clear texts empties both boxes.

There is no share link, because the texts would have to go into the page address. To find the date 14 days after an invoice arrives, use the [days from today calculator](/days-from-today/).

The worked example further down compares these payment terms:

<pre>{{result.lines.original.first}}
{{result.lines.original.second}}
{{result.lines.original.third}}
{{result.lines.original.fourth}}
{{result.lines.original.fifth}}
{{result.lines.original.sixth}}</pre>

with this revised version:

<pre>{{result.lines.changed.first}}
{{result.lines.changed.second}}
{{result.lines.changed.third}}
{{result.lines.changed.fourth}}
{{result.lines.changed.fifth}}
{{result.lines.changed.sixth}}</pre>

Copy differences gives this for the example:

<pre>{{result.diff}}</pre>

## How the texts are compared

The two texts are compared line by line first, with Myers' difference algorithm (1986), through the open-source jsdiff library. It finds the fewest lines to remove and add to turn the original into the changed text. Then the words inside each changed line are compared the same way, so the marks show which words changed.

The first removed line of a change is paired with the first added line, the second with the second, and so on; a line left without a partner is wholly removed or added. A changed line counts as one line removed and one added. A paragraph moved to another place shows as removed where it was and added where it is now.

A line ends at a line break, however the text stores it, so text from Windows and from other systems compares the same. A line break at the very end of a text adds no line, and blank lines count as lines.

## Ignore case and ignore extra spaces

- **Ignore case** treats uppercase and lowercase letters as the same, so "Invoice" and "invoice" match.
- **Ignore extra spaces** ignores spaces and tabs at the start and end of each line, and counts any run of spaces or tabs inside a line as one space. A space between two words still counts: "data base" and "database" differ. It also hides changes in indentation.

When an option hides the only differences, the page says so, for example "The texts are identical apart from case."

## Using it as a diff checker for code and data

Any plain text compares line by line: code, CSV files, configuration files, and JSON as text. The tool knows nothing about their syntax, so JSON keys or CSV columns in a different order show as changes even when the data means the same. Leave Ignore extra spaces off when indentation matters, as it does in Python or YAML.

## Unified diff format

Copy differences and Download differences give the differences in unified diff format, as printed by `diff -u`. The first two lines name the texts, `--- original.txt` and `+++ changed.txt`. Each change follows in a section that starts with an `@@` line giving the line numbers it covers in each text. Removed lines start with `-`, added lines with `+`, and unchanged lines with a space. Up to 3 unchanged lines surround each change, the default of `diff -u`, and changes closer together share a section.

Unlike `diff -u`, the header carries no dates, and both texts are treated as ending with a line break. Tools that read unified diffs, such as `patch`, can read the file.

## Words, characters and lines

Under each box are its words, characters and lines. Words and characters are counted with the same rules as the [word counter](/word-counter/): a word is a run of characters between spaces, tabs or line breaks that holds at least one letter or digit, and a character is what a reader sees as one. Lines are counted as the comparison counts them.

## Limits

- Moves are not detected: moved text shows as removed in one place and added in another.
- A changed line counts as one line removed and one added.
- A paragraph without line breaks is one line, so one changed word marks the whole paragraph as changed; the word marks show where.
- Only plain text is compared: formatting, images, comments and tracked changes are not.
- Text copied from a PDF usually has a line break at the end of every line, so compared with the same text from a word processor, most lines show as changed.
- Some differences are hard to see even when marked: a non-breaking space against a space, an invisible zero-width character, or curly against straight quotes. Ignore extra spaces treats only spaces and tabs as spaces.
- Words are marked inside a line by runs of letters and digits, so in languages written without spaces between words, such as Chinese, Japanese and Thai, a changed character marks the whole run.
- Two very long texts that differ almost everywhere may take too long to compare; the page then asks you to compare smaller parts.
- It is not a plagiarism or similarity checker: it gives no percentage and compares only the two texts.

## Sources

- [An O(ND) difference algorithm and its variations](https://doi.org/10.1007/BF01840446) (Eugene W. Myers, Algorithmica, volume 1, 1986, pages 251–266; accessed 2026-12-12). Supports: the algorithm that finds the fewest lines to remove and add.
- [jsdiff](https://github.com/kpdecker/jsdiff) (the open-source library this page uses, BSD 3-Clause license; accessed 2026-12-12). Supports: its use of Myers' algorithm to find the smallest set of insertions and deletions, and its time limit.
- [Unified Format](https://www.gnu.org/software/diffutils/manual/html_node/Unified-Format.html) and [Detailed Description of Unified Format](https://www.gnu.org/software/diffutils/manual/html_node/Detailed-Unified.html) (GNU diffutils manual; accessed 2026-12-12). Supports: the `---` and `+++` header lines, the `@@` lines, the `-`, `+` and space at the start of each line, and 3 lines of context by default.

## Your text stays on your device

Both texts are compared in your browser. They are never uploaded, saved or put in the page address, so reloading the page empties both boxes. Copy differences and Download differences contain your text, and the .diff file is made on your device. Text tools are on the [Text tools](/text/) page, and every tool is in [all tools](/tools/).
