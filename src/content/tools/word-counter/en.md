---
title: "Word Counter: Word Count, Reading Time and Words to Pages"
description: "Word counter: type or paste text for its word count, characters, sentences, paragraphs, reading time and length in pages. Nothing you type is sent to us."
h1: "Word Counter"
subtitle: "Count the words, characters, sentences and paragraphs in your text as you type, with reading time, reading-aloud time and length in pages."
primaryKeyword: "word counter"
directAnswer: "A word counter counts the words in a text: each run of characters between spaces that holds a letter or digit is one word, so “it's” and “well-known” count once. For example, {{result.sample.words}} words take about {{result.sample.readingTime}} to read at {{result.readingSpeed}} words per minute, the average adult silent reading speed for English non-fiction, and fill about {{result.sample.pagesDouble}} double-spaced pages."
updated: 2026-12-12
example:
  text: |-
    A word count tells you how long a piece of writing is before anyone reads it. Teachers set essay lengths in words, editors plan magazine pages around them, and many job forms ask for a short answer that fits a limit.

    Counting by hand is slow, so most people let software do it. The result can still differ from one program to the next, because each one decides for itself whether a hyphenated term such as well-known counts as one word or two.

    Reading time is a word count divided by a reading speed. It's an estimate, not a promise: a reader who slows down to take notes will need longer than the figure shown.
  pageTable: [250, 500, 750, 1000, 1500, 2000, 3000, 5000]
workedExample:
  inputs:
    - label: "Text"
      value: "The {{result.sample.paragraphs}} paragraphs quoted under How to use the word counter"
    - label: "Reading speed"
      value: "{{result.readingSpeed}} words per minute"
    - label: "Reading-aloud speed"
      value: "{{result.aloudSpeed}} words per minute"
  results:
    - label: "Words"
      value: "{{result.sample.words}}"
    - label: "Characters"
      value: "{{result.sample.characters}}"
    - label: "Characters without spaces"
      value: "{{result.sample.charactersNoSpaces}}"
    - label: "Sentences"
      value: "{{result.sample.sentences}}"
    - label: "Paragraphs"
      value: "{{result.sample.paragraphs}}"
    - label: "Reading time"
      value: "{{result.sample.readingTime}}"
    - label: "Reading-aloud time"
      value: "{{result.sample.aloudTime}}"
    - label: "Pages"
      value: "{{result.sample.pagesSingle}} single-spaced, {{result.sample.pagesDouble}} double-spaced"
faq:
  - q: "How do I check the word count of a document?"
    a: "Select all the text in the document, copy it and paste it into the box. Formatting is dropped and only the text is counted. Headers, footnotes and text boxes are counted only if you copy them too, and your word processor may count them differently, so its count can differ from the one here."
  - q: "Why does my word processor show a different word count?"
    a: "Each program decides for itself how to count hyphenated words, dashes, numbers and links, and which parts of a document to include. This page counts every run of characters between spaces that holds a letter or digit, so \"well-known\" is one word and a dash on its own is none. Another program may count \"well-known\" as two words, or count the dash."
  - q: "How many pages is 1,000 words?"
    a: "About {{result.thousand.single}} pages single-spaced and {{result.thousand.double}} pages double-spaced, in 12-point Times New Roman with 1-inch margins. That is a rule of thumb of 500 words a page single-spaced and 250 double-spaced, not a standard: another font or size, wider spacing, headings and short paragraphs change it."
  - q: "How long does it take to read 1,000 words?"
    a: "About {{result.thousand.reading}} reading silently at {{result.readingSpeed}} words per minute, and about {{result.thousand.aloud}} reading aloud at {{result.aloudSpeed}} words per minute. These are the averages for adults reading English non-fiction silently and reading aloud, from a 2019 review of reading studies. Enter your own speed for a closer figure."
  - q: "How many words is a 5-minute speech?"
    a: "About {{result.speech.words}} words, at the average reading-aloud speed of {{result.aloudSpeed}} words per minute. That is a speed for reading a text aloud, not a measured speaking speed: pauses and emphasis can make a talk slower, so time yourself reading your draft."
  - q: "Why do X and text messages count characters differently?"
    a: "This page counts characters as a reader sees them, so an emoji is 1. X counts emoji and Chinese, Japanese and Korean characters as 2, and every link as 23. A text message counts some symbols as 2, and one character outside the standard SMS alphabet limits the whole message to 70 characters. For a hard limit, check the app's own counter."
  - q: "Is my text saved or sent anywhere?"
    a: "No. Your text is counted in your browser, and nothing you type is sent to us. It is not saved, and it is not put in the page address, which is why there is no share link. Reloading the page empties the box. Copy results and Download results contain the counts only, not your text."
---

This word counter gives the word count of any text you type or paste, with its characters, sentences, paragraphs, reading time and reading-aloud time, and converts words to pages, single- or double-spaced. The counts update as you type.

## How to use the word counter

1. Type or paste your text into the box. The counts update as you type; with a very long text they update once you stop typing or pasting.
2. Read the Words, Characters, Characters without spaces, Sentences and Paragraphs, the Reading time and Reading-aloud time, and the length in pages.
3. To change the reading times, enter your own Reading speed or Reading-aloud speed, a whole number of words per minute from 50 to 1,000.
4. Select Copy results to put the counts on the clipboard as plain text, or Download results to save them as a CSV file made on your device. Clear text empties the box and keeps your speeds.

There is no share link, because the text would have to go into the page address. To find a due date for a piece of writing, use the [days from today calculator](/days-from-today/); to count the days left before a deadline, use the [days between dates calculator](/days-between-dates/).

The worked example further down counts this sample text:

> {{result.text.first}}
>
> {{result.text.second}}
>
> {{result.text.third}}

## How the word count works

A word is a run of characters between spaces, tabs or line breaks that holds at least one letter or digit. So "don't", "e-mail", "COVID-19" and "3.5" are one word each, while a dash, an "&" or an emoji on its own is not a word. The sample text above has {{result.sample.words}} words; "well-known" counts once.

Word processors decide for themselves how to count hyphenated words, dashes, numbers and links, and may leave out footnotes, headers or text boxes. Counts of the same text can differ between programs, by more than a few words when whole parts are left out. If a limit is checked with one program, check the final count there.

## How sentences and paragraphs are counted

Sentences follow the Unicode rules for sentence boundaries: a period followed by a space and a capital letter ends a sentence, a question mark or exclamation point followed by a space ends one whatever comes next, and so does a line break. A colon does not. The sample has {{result.sample.sentences}} sentences.

A paragraph is each line of text that ends with a line break or ends the text; blank lines between paragraphs do not count. Text pasted from a PDF often has a line break at the end of every line, and then each line counts as a paragraph.

## Characters and character limits

A character here is what a reader sees as one: an emoji with a skin tone, a flag or an accented letter such as é counts as 1. Spaces, tabs and line breaks are characters too; Characters without spaces leaves all of them out.

Other places count characters in their own way:

- **X:** X's developer documentation sets a limit of 280 characters for a post, counted its own way. Letters in most alphabets count as 1, but emoji and Chinese, Japanese and Korean characters count as 2, and every link counts as 23, however long it is.
- **Text messages (SMS):** one message holds 160 characters from the standard SMS alphabet, where `[ ] { } ^ \ | ~ €` count as 2 each. A single character outside that alphabet, such as an emoji or a letter from another script, limits the whole message to 70. A longer message is sent in parts of up to 153 characters, or 67.
- **Page titles and meta descriptions:** Google sets no character limit for either. It shortens them in search results when needed, usually to fit the width of the device.

For a hard limit, the app's own counter decides.

## Reading time and reading-aloud time

A 2019 review of 190 reading studies found that adults read English non-fiction silently at an average of {{result.readingSpeed}} words per minute, fiction at 260, and read aloud at {{result.aloudSpeed}} words per minute. Fiction is faster because its words are shorter on average. Children, older adults and people reading in a second language read more slowly.

Reading time is the word count divided by the speed, rounded to the nearest second, or to the nearest minute from one hour up. At the average speeds, 1,000 words take about {{result.thousand.reading}} to read silently and {{result.thousand.aloud}} to read aloud. For your own speed, time yourself reading for one minute, count the words you read, and enter that number.

## Words to pages

Pages are estimated with a rule of thumb: about 500 words a page single-spaced and 250 double-spaced, in 12-point Times New Roman with 1-inch margins. It is not a standard: another font or size, wider spacing, headings and short paragraphs all change it, so for a page limit, check the length in the required format.

| Words | Pages, single-spaced | Pages, double-spaced | Reading time |
| --- | --- | --- | --- |
| {{result.table.first.words}} | {{result.table.first.single}} | {{result.table.first.double}} | {{result.table.first.reading}} |
| {{result.table.second.words}} | {{result.table.second.single}} | {{result.table.second.double}} | {{result.table.second.reading}} |
| {{result.table.third.words}} | {{result.table.third.single}} | {{result.table.third.double}} | {{result.table.third.reading}} |
| {{result.table.fourth.words}} | {{result.table.fourth.single}} | {{result.table.fourth.double}} | {{result.table.fourth.reading}} |
| {{result.table.fifth.words}} | {{result.table.fifth.single}} | {{result.table.fifth.double}} | {{result.table.fifth.reading}} |
| {{result.table.sixth.words}} | {{result.table.sixth.single}} | {{result.table.sixth.double}} | {{result.table.sixth.reading}} |
| {{result.table.seventh.words}} | {{result.table.seventh.single}} | {{result.table.seventh.double}} | {{result.table.seventh.reading}} |
| {{result.table.eighth.words}} | {{result.table.eighth.single}} | {{result.table.eighth.double}} | {{result.table.eighth.reading}} |

Reading times in the table are at {{result.readingSpeed}} words per minute.

## Limits

- Languages written without spaces between words, such as Chinese, Japanese and Thai, count each run of text as one word. Use the character count for them.
- An abbreviation followed by a capital, as in "Mr. Smith", ends a sentence, and headings and list items count as sentences.
- A line break inside a paragraph starts a new paragraph.
- Pages and reading times are estimates.
- The character count is not X's count or a text message count.
- Only text is counted: formatting, images and text inside images are not.

## Sources

- [How many words do we read per minute? A review and meta-analysis of reading rate](https://doi.org/10.1016/j.jml.2019.104047) (Marc Brysbaert, Journal of Memory and Language, volume 109, 2019; accessed 2026-12-12). Supports: the average silent reading speeds of adults for English non-fiction (238 words per minute) and fiction (260), the reading-aloud speed (183), the faster reading of fiction explained by its shorter words, and the lower speeds of children, older adults and second-language readers.
- [What does a 3-4 page paper translate to in word count?](https://howardcc.libanswers.com/faq/69833) (Howard Community College Library; accessed 2026-12-12). Supports: the rule of thumb of 500 words a page single-spaced and 250 double-spaced, in 12-point Times New Roman with 1-inch margins.
- [Counting characters](https://docs.x.com/fundamentals/counting-characters) (X Developer Platform; accessed 2026-12-12). Supports: posts of up to 280 characters; emoji and Chinese, Japanese and Korean characters count as 2; every link counts as 23.
- [Text message pricing](https://www.notifications.service.gov.uk/pricing/text-messages) (GOV.UK Notify; accessed 2026-12-12). Supports: 160 characters in one standard message and 306 in two (153 a part), 70 and 134 with other characters (67 a part), and the symbols that count as 2.
- [Influencing your title links in search results](https://developers.google.com/search/docs/appearance/title-link) and [Control your snippets in search results](https://developers.google.com/search/docs/appearance/snippet) (Google Search Central; accessed 2026-12-12). Supports: no length limit for page titles or meta descriptions; both are shortened as needed, typically to fit the device width.
- [Unicode Text Segmentation](https://www.unicode.org/reports/tr29/) (Unicode Standard Annex #29; accessed 2026-12-12). Supports: characters as a reader sees them (grapheme clusters), the sentence boundary rules, and that they cannot tell an abbreviation such as "Mr." from the end of a sentence.

## Your text stays on your device

Your text is counted in your browser. It is never uploaded, saved or put in the page address, so reloading the page empties the box. Copy results and Download results contain the counts, not the text. Text tools are on the [Text tools](/text/) page, and every tool is in [all tools](/tools/).
