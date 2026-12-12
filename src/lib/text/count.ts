// Counts in a piece of text: words, characters, sentences and paragraphs. Characters are what a
// reader sees as one (an emoji with a skin tone, a flag, an accented letter written as two code
// points), so they come from Intl.Segmenter's grapheme clusters; sentences from its sentence
// boundaries. Words are counted as word processors count text written with spaces.

export interface TextCounts {
  readonly words: number;
  /** User-perceived characters, spaces, tabs and line breaks included. */
  readonly characters: number;
  /** The same, without spaces, tabs or line breaks. */
  readonly charactersNoSpaces: number;
  readonly sentences: number;
  readonly paragraphs: number;
}

/** A letter or a digit in any script: what makes a run of characters a word or a sentence. */
const WORDLIKE = /[\p{L}\p{N}]/u;
const RUN = /\S+/gu;
const ASCII = /^\p{ASCII}*$/u;
const WHITESPACE = /\s/gu;
const ALL_WHITESPACE = /^\s+$/u;
const LINE_BREAK = /\r\n|[\n\r\u2028\u2029\v\f\x85]/u;

let graphemes: Intl.Segmenter | undefined;
let sentenceSegmenter: Intl.Segmenter | undefined;

/**
 * Runs of characters between spaces, tabs or line breaks that hold at least one letter or digit:
 * "don't", "e-mail" and "3.5" are one word each, a lone dash or "&" is none. Text written without
 * spaces between words (Chinese, Japanese, Thai) counts each run as one word.
 */
export function countWords(text: string): number {
  let words = 0;
  for (const [run] of text.matchAll(RUN)) if (WORDLIKE.test(run)) words += 1;
  return words;
}

/** User-perceived characters, with and without whitespace. */
export function countCharacters(text: string): { all: number; noSpaces: number } {
  if (ASCII.test(text)) {
    // Each ASCII character is one grapheme, except CR LF, which Unicode keeps together as one.
    const crlf = text.split("\r\n").length - 1;
    const spaces = text.match(WHITESPACE)?.length ?? 0;
    return { all: text.length - crlf, noSpaces: text.length - spaces };
  }
  graphemes ??= new Intl.Segmenter("en", { granularity: "grapheme" });
  let all = 0;
  let noSpaces = 0;
  for (const { segment } of graphemes.segment(text)) {
    all += 1;
    if (!ALL_WHITESPACE.test(segment)) noSpaces += 1;
  }
  return { all, noSpaces };
}

/**
 * Unicode sentence boundaries (UAX #29) around a letter or digit. An abbreviation followed by a
 * capital ("Mr. Smith") ends a sentence there, as the standard's rules say.
 */
export function countSentences(text: string): number {
  if (!WORDLIKE.test(text)) return 0;
  sentenceSegmenter ??= new Intl.Segmenter("en", { granularity: "sentence" });
  let sentences = 0;
  for (const { segment } of sentenceSegmenter.segment(text)) {
    if (WORDLIKE.test(segment)) sentences += 1;
  }
  return sentences;
}

/** Each line that holds anything but whitespace, as word processors count paragraph marks. */
export function countParagraphs(text: string): number {
  let paragraphs = 0;
  for (const line of text.split(LINE_BREAK)) if (/\S/u.test(line)) paragraphs += 1;
  return paragraphs;
}

export function countText(text: string): TextCounts {
  const { all, noSpaces } = countCharacters(text);
  return {
    words: countWords(text),
    characters: all,
    charactersNoSpaces: noSpaces,
    sentences: countSentences(text),
    paragraphs: countParagraphs(text),
  };
}

/** The seconds it takes to get through `words` at `wordsPerMinute`, to the nearest second. */
export const secondsFor = (words: number, wordsPerMinute: number): number =>
  Math.round((words * 60) / wordsPerMinute);
