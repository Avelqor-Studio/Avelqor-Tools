import { describe, expect, it } from "vitest";
import { countText, type TextCounts } from "../../lib/text/count";
import { example } from "./example";
import {
  ALOUD_WPM,
  defaultSpeeds,
  durationText,
  pagesFor,
  READING_WPM,
  resultsCsv,
  speedError,
  summaryText,
  validSpeed,
  wordView,
} from "./word-tool";

const counts = (words: number): TextCounts => ({
  words,
  characters: words * 6,
  charactersNoSpaces: words * 5,
  sentences: Math.ceil(words / 15),
  paragraphs: Math.ceil(words / 100),
});

describe("speeds", () => {
  it("opens with the reading speeds from Brysbaert (2019)", () => {
    expect(defaultSpeeds()).toEqual({ reading: 238, aloud: 183 });
    expect([READING_WPM, ALOUD_WPM]).toEqual([238, 183]);
  });

  it.each([
    [50, true],
    [1000, true],
    [238, true],
    [49, false],
    [1001, false],
    [237.5, false],
    [null, false],
    [Number.NaN, false],
  ])("%s words a minute is allowed: %s", (speed, allowed) => {
    expect(validSpeed(speed)).toBe(allowed);
    expect(speedError(speed, "en")).toBe(
      allowed ? undefined : "Enter a whole number of words per minute from 50 to 1,000.",
    );
  });
});

describe("durationText", () => {
  it.each([
    [0, "0 seconds"],
    [1, "1 second"],
    [59, "59 seconds"],
    [60, "1 minute"],
    [61, "1 minute 1 second"],
    [252, "4 minutes 12 seconds"],
    [3599, "59 minutes 59 seconds"],
    [3600, "1 hour"],
    // 1 hour 0 minutes 29 seconds: to the nearest minute.
    [3629, "1 hour"],
    [3630, "1 hour 1 minute"],
    [7260, "2 hours 1 minute"],
    [36_000, "10 hours"],
  ])("%i s reads %j", (seconds, text) => {
    expect(durationText(seconds, "en")).toBe(text);
  });
});

describe("pagesFor", () => {
  it.each([
    [0, 500, 0],
    [250, 500, 0.5],
    [250, 250, 1],
    [1000, 500, 2],
    [1000, 250, 4],
    [130, 500, 0.3], // 0.26
    [124, 500, 0.2], // 0.248
    [1234, 250, 4.9], // 4.936
  ])("%i words at %i a page is %d pages", (words, perPage, pages) => {
    expect(pagesFor(words, perPage)).toBe(pages);
  });
});

describe("wordView", () => {
  it("shows every figure for 1,000 words", () => {
    expect(wordView(counts(1000), defaultSpeeds(), "en")).toEqual({
      words: "1,000",
      characters: "6,000",
      charactersNoSpaces: "5,000",
      sentences: "67",
      paragraphs: "10",
      // 1,000 × 60 ÷ 238 = 252.1 s; ÷ 183 = 327.9 s.
      readingTime: "4 minutes 12 seconds",
      aloudTime: "5 minutes 28 seconds",
      pagesSingle: "2.0",
      pagesDouble: "4.0",
    });
  });

  it("shows zeros for an empty text", () => {
    expect(wordView(countText(""), defaultSpeeds(), "en")).toEqual({
      words: "0",
      characters: "0",
      charactersNoSpaces: "0",
      sentences: "0",
      paragraphs: "0",
      readingTime: "0 seconds",
      aloudTime: "0 seconds",
      pagesSingle: "0.0",
      pagesDouble: "0.0",
    });
  });

  it("leaves out a time whose speed is not allowed, and keeps every count", () => {
    const view = wordView(counts(1000), { reading: 20, aloud: null }, "en");
    expect(view.readingTime).toBeNull();
    expect(view.aloudTime).toBeNull();
    expect(view.words).toBe("1,000");
    expect(view.pagesDouble).toBe("4.0");
  });

  it("uses Western digits in Arabic", () => {
    expect(wordView(counts(1000), defaultSpeeds(), "ar").words).toMatch(/^1.000$/);
  });
});

describe("summaryText", () => {
  it("writes one line per result, with the speeds", () => {
    const speeds = { reading: 200, aloud: 150 };
    expect(summaryText(wordView(counts(1000), speeds, "en"), speeds, "en")).toBe(
      [
        "Words: 1,000",
        "Characters: 6,000",
        "Characters without spaces: 5,000",
        "Sentences: 67",
        "Paragraphs: 10",
        "Reading time: 5 minutes at 200 words per minute",
        "Reading-aloud time: 6 minutes 40 seconds at 150 words per minute",
        "Pages, single-spaced: 2.0",
        "Pages, double-spaced: 4.0",
      ].join("\n"),
    );
  });

  it("leaves out a time whose speed is not allowed", () => {
    const speeds = { reading: 238, aloud: 5 };
    const text = summaryText(wordView(counts(10), speeds, "en"), speeds, "en");
    expect(text).toContain("Reading time: 3 seconds at 238 words per minute");
    expect(text).not.toContain("Reading-aloud");
  });
});

describe("resultsCsv", () => {
  it("writes plain numbers and times in seconds, with CRLF line ends", () => {
    expect(resultsCsv(counts(1234), defaultSpeeds(), "en")).toBe(
      [
        "Measure,Value",
        "Words,1234",
        "Characters,7404",
        "Characters without spaces,6170",
        "Sentences,83",
        "Paragraphs,13",
        // 1,234 × 60 ÷ 238 = 311.1; ÷ 183 = 404.6.
        "Reading time (seconds),311",
        "Reading speed (words per minute),238",
        "Reading-aloud time (seconds),405",
        "Reading-aloud speed (words per minute),183",
        // 2.468 and 4.936.
        '"Pages, single-spaced",2.5',
        '"Pages, double-spaced",4.9',
        "",
      ].join("\r\n"),
    );
  });

  it("leaves out the rows of a speed that is not allowed", () => {
    const csv = resultsCsv(counts(10), { reading: null, aloud: 183 }, "en");
    expect(csv).not.toContain("Reading time");
    expect(csv).not.toContain("Reading speed");
    expect(csv).toContain("Reading-aloud time (seconds),3\r\n");
  });
});

describe("the worked example", () => {
  const inputs = {
    text: "Count these words.\n\nThen count them again, twice!",
    pageTable: [250, 1000],
  };

  it("counts the sample and fills the table", () => {
    const result = example.compute(inputs) as Record<string, unknown>;
    expect(result["sample"]).toMatchObject({
      words: "8",
      characters: "49",
      charactersNoSpaces: "41",
      sentences: "2",
      paragraphs: "2",
      readingTime: "2 seconds",
      aloudTime: "3 seconds",
    });
    expect(result["table"]).toEqual({
      first: { words: "250", single: "0.5", double: "1.0", reading: "1 minute 3 seconds" },
      second: { words: "1,000", single: "2.0", double: "4.0", reading: "4 minutes 12 seconds" },
    });
    expect(result["thousand"]).toEqual({
      reading: "4 minutes 12 seconds",
      aloud: "5 minutes 28 seconds",
      single: "2",
      double: "4",
    });
    // 5 minutes × 183 words a minute.
    expect(result["speech"]).toEqual({ minutes: 5, words: 915 });
    expect(result["text"]).toEqual({
      first: "Count these words.",
      second: "Then count them again, twice!",
    });
  });

  it("names a missing or wrong input", () => {
    expect(() => example.compute({ ...inputs, text: " " })).toThrow(/"text"/);
    expect(() => example.compute({ ...inputs, text: "a\n\nb\n\nc\n\nd" })).toThrow(/paragraphs/);
    expect(() => example.compute({ ...inputs, text: "a\nb\n\nc" })).toThrow(/blank lines/);
    expect(() => example.compute({ ...inputs, pageTable: [250, 0] })).toThrow(/"pageTable"/);
    expect(() => example.compute({ ...inputs, pageTable: [1, 2, 3, 4, 5, 6, 7, 8, 9] })).toThrow(
      /"pageTable"/,
    );
  });
});
