import { describe, expect, it } from "vitest";
import {
  countCharacters,
  countParagraphs,
  countSentences,
  countText,
  countWords,
  secondsFor,
} from "./count";

describe("countWords", () => {
  it.each([
    ["", 0],
    ["   \n\t ", 0],
    ["one", 1],
    ["one two  three", 3],
    ["  leading and trailing  ", 3],
    ["line\nbreaks\r\nand\ttabs", 4],
    ["don't stop", 2],
    ["an e-mail about state-of-the-art tools", 5],
    ["COVID-19 rose 3.5 points", 4],
    ["word — word & word", 3],
    ["cats 🐈 and 👍🏽", 2],
    ["...", 0],
    ["café naïve façade", 3],
    ["Привет мир", 2],
    ["مرحبا بالعالم", 2],
    // No spaces between the words: one run, one word.
    ["你好世界", 1],
    ["word\u00a0word", 2],
  ])("%j has %i words", (text, words) => {
    expect(countWords(text)).toBe(words);
  });
});

describe("countCharacters", () => {
  it.each([
    ["", 0, 0],
    ["abc", 3, 3],
    ["a b\tc", 5, 3],
    ["one\ntwo", 7, 6],
    // CR LF is one character, as Unicode keeps it together.
    ["one\r\ntwo", 7, 6],
    ["👍", 1, 1],
    // Thumbs up with a skin tone: two code points, one character.
    ["👍🏽", 1, 1],
    // A family emoji joined by zero-width joiners: seven code points.
    ["👨‍👩‍👧‍👦", 1, 1],
    // A flag: two regional indicator letters.
    ["🇬🇧 flag", 6, 5],
    // "é" composed (one code point) and decomposed (e + combining acute).
    ["café", 4, 4],
    ["cafe\u0301", 4, 4],
    ["naïve café\r\n", 11, 9],
    ["\u00a0", 1, 0],
  ])("%j has %i characters, %i without spaces", (text, all, noSpaces) => {
    expect(countCharacters(text)).toEqual({ all, noSpaces });
  });
});

describe("countSentences", () => {
  it.each([
    ["", 0],
    ["   ", 0],
    ["No full stop", 1],
    ["One. Two! Three?", 3],
    ["It ended... Then more.", 2],
    ['Quotes end it." Then another.', 2],
    ["Title\nThe body follows.", 2],
    ["The price rose 3.5 points today.", 1],
    ["See e.g. the next line.", 1],
    // The standard ends a sentence at an abbreviation followed by a capital.
    ["Mr. Smith left.", 2],
    ["?! ...", 0],
    ["One.\n\nTwo.", 2],
  ])("%j has %i sentences", (text, sentences) => {
    expect(countSentences(text)).toBe(sentences);
  });
});

describe("countParagraphs", () => {
  it.each([
    ["", 0],
    ["\n\n  \n", 0],
    ["one line", 1],
    ["first\nsecond", 2],
    ["first\n\nsecond\n\n\nthird", 3],
    ["first\r\n\r\nsecond", 2],
    ["  indented\n\t\n- item", 2],
    ["first\u2029second", 2],
  ])("%j has %i paragraphs", (text, paragraphs) => {
    expect(countParagraphs(text)).toBe(paragraphs);
  });
});

describe("countText", () => {
  it("counts a short passage by hand", () => {
    const text = "Word counts matter.\n\nA short e-mail can't run long. It's read fast!";
    expect(countText(text)).toEqual({
      // Word, counts, matter. | A, short, e-mail, can't, run, long. | It's, read, fast!
      words: 12,
      characters: 67,
      // 67 minus 10 spaces and 2 line breaks.
      charactersNoSpaces: 55,
      sentences: 3,
      paragraphs: 2,
    });
  });

  it("matches an independent split on random space-separated ASCII text", () => {
    // A seeded generator, so a failure can be replayed.
    let seed = 20261212;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const pieces = ["word", "a", "3.5", "don't", "x-ray", "-", "&", "!!", "Z9"];
    const gaps = [" ", "  ", "\n", "\t", "\r\n", " \n "];
    for (let run = 0; run < 300; run += 1) {
      let text = "";
      const length = Math.floor(random() * 40);
      for (let i = 0; i < length; i += 1) {
        text += pieces[Math.floor(random() * pieces.length)];
        text += gaps[Math.floor(random() * gaps.length)];
      }
      const runs = text.split(/[ \t\r\n]+/).filter((piece) => piece !== "");
      const words = runs.filter((piece) => /[A-Za-z0-9]/.test(piece)).length;
      const characters = text.length - (text.match(/\r\n/g)?.length ?? 0);
      const noSpaces = text.replace(/[ \t\r\n]/g, "").length;
      const counts = countText(text);
      expect(counts.words, text).toBe(words);
      expect(counts.characters, text).toBe(characters);
      expect(counts.charactersNoSpaces, text).toBe(noSpaces);
    }
  });

  it("gives the same counts on the grapheme path for ASCII text", () => {
    // A non-ASCII character at the end sends the whole text through Intl.Segmenter.
    const text = "one\r\ntwo three\tfour  ";
    const ascii = countCharacters(text);
    const segmented = countCharacters(`${text}é`);
    expect(segmented).toEqual({ all: ascii.all + 1, noSpaces: ascii.noSpaces + 1 });
  });

  it("counts 100,000 words in well under a second", () => {
    const text = "Lorem ipsum dolor sit amet, consectetur adipiscing élit. ".repeat(12_500);
    const started = performance.now();
    const counts = countText(text);
    expect(counts.words).toBe(100_000);
    expect(counts.sentences).toBe(12_500);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("secondsFor", () => {
  it.each([
    [0, 238, 0],
    [238, 238, 60],
    [1000, 238, 252], // 252.1 s
    [1000, 183, 328], // 327.9 s
    [1, 238, 0], // 0.25 s
    [2, 238, 1], // 0.50 s rounds up
    [14280, 238, 3600],
  ])("%i words at %i a minute take %i s", (words, speed, seconds) => {
    expect(secondsFor(words, speed)).toBe(seconds);
  });
});
