// The word counter's page logic: the reading speeds with their checks, the counts as the island
// and the worked example show them, and the results as copied text and as a CSV file. The text
// itself is never part of any state that leaves the page: no share link, no storage.
import "../../i18n/word-counter";
import { type Locale, t, type UiKey } from "../../i18n";
import { csvText } from "../../lib/finance/csv";
import { secondsFor, type TextCounts } from "../../lib/text/count";

/** No share link: the only input worth sharing is the text, and it stays on the device. */
export const STATE_KEYS = {} as const;

/** Silent reading of English non-fiction by adults, and reading aloud (Brysbaert, 2019). */
export const READING_WPM = 238;
export const ALOUD_WPM = 183;
export const MIN_WPM = 50;
export const MAX_WPM = 1000;

/** The usual estimate for 12-point type with 1-inch margins. */
const WORDS_PER_PAGE = { single: 500, double: 250 } as const;

/** The CSV's file name. */
export const CSV_FILE = "word-count.csv";

/** A speed as its field holds it: `null` while empty or not a number. */
export interface Speeds {
  readonly reading: number | null;
  readonly aloud: number | null;
}

export const defaultSpeeds = (): Speeds => ({ reading: READING_WPM, aloud: ALOUD_WPM });

export const validSpeed = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= MIN_WPM && value <= MAX_WPM;

const numbers = (locale: Locale) => new Intl.NumberFormat(locale, { numberingSystem: "latn" });

/** The message under a speed field, or undefined when the speed is allowed. */
export function speedError(value: number | null, locale: Locale): string | undefined {
  if (validSpeed(value)) return undefined;
  const format = numbers(locale);
  return t("wc.error.speed", { min: format.format(MIN_WPM), max: format.format(MAX_WPM) }, locale);
}

/** Pages at `perPage` words a page, to one decimal. */
export const pagesFor = (words: number, perPage: number): number =>
  Math.round((words / perPage) * 10) / 10;

type Unit = "hour" | "minute" | "second";
function amount(unit: Unit, value: number, locale: Locale): string {
  const rule = new Intl.PluralRules(locale).select(value) === "one" ? "one" : "other";
  return t(`wc.${unit}.${rule}` as UiKey, { count: numbers(locale).format(value) }, locale);
}

/**
 * A duration in words: seconds under a minute, minutes and seconds under an hour, then hours and
 * minutes (to the nearest minute). A part that is 0 is left out, except for "0 seconds".
 */
export function durationText(seconds: number, locale: Locale): string {
  if (seconds < 60) return amount("second", seconds, locale);
  const [big, small, bigUnit, smallUnit]: [number, number, Unit, Unit] =
    seconds < 3600
      ? [Math.floor(seconds / 60), seconds % 60, "minute", "second"]
      : (() => {
          const minutes = Math.round(seconds / 60);
          return [Math.floor(minutes / 60), minutes % 60, "hour", "minute"];
        })();
  const first = amount(bigUnit, big, locale);
  if (small === 0) return first;
  return t("wc.pair", { first, second: amount(smallUnit, small, locale) }, locale);
}

/** The counts as the page shows them; a time is null while its speed is not allowed. */
export interface WordView {
  readonly words: string;
  readonly characters: string;
  readonly charactersNoSpaces: string;
  readonly sentences: string;
  readonly paragraphs: string;
  readonly readingTime: string | null;
  readonly aloudTime: string | null;
  readonly pagesSingle: string;
  readonly pagesDouble: string;
}

export function wordView(counts: TextCounts, speeds: Speeds, locale: Locale): WordView {
  const format = numbers(locale);
  const pages = new Intl.NumberFormat(locale, {
    numberingSystem: "latn",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const time = (speed: number | null) =>
    validSpeed(speed) ? durationText(secondsFor(counts.words, speed), locale) : null;
  return {
    words: format.format(counts.words),
    characters: format.format(counts.characters),
    charactersNoSpaces: format.format(counts.charactersNoSpaces),
    sentences: format.format(counts.sentences),
    paragraphs: format.format(counts.paragraphs),
    readingTime: time(speeds.reading),
    aloudTime: time(speeds.aloud),
    pagesSingle: pages.format(pagesFor(counts.words, WORDS_PER_PAGE.single)),
    pagesDouble: pages.format(pagesFor(counts.words, WORDS_PER_PAGE.double)),
  };
}

/** The results as plain text for the clipboard, one "Label: value" line each. */
export function summaryText(view: WordView, speeds: Speeds, locale: Locale): string {
  const lines: [UiKey, string | null][] = [
    ["wc.words", view.words],
    ["wc.characters", view.characters],
    ["wc.charactersNoSpaces", view.charactersNoSpaces],
    ["wc.sentences", view.sentences],
    ["wc.paragraphs", view.paragraphs],
    ["wc.readingTime", atSpeed(view.readingTime, speeds.reading, locale)],
    ["wc.aloudTime", atSpeed(view.aloudTime, speeds.aloud, locale)],
    ["wc.pagesSingle", view.pagesSingle],
    ["wc.pagesDouble", view.pagesDouble],
  ];
  return lines
    .filter((line): line is [UiKey, string] => line[1] !== null)
    .map(([key, value]) => t("wc.line", { label: t(key, {}, locale), value }, locale))
    .join("\n");
}

function atSpeed(time: string | null, speed: number | null, locale: Locale): string | null {
  if (time === null || speed === null) return null;
  return t("wc.atSpeed", { time, speed: numbers(locale).format(speed) }, locale);
}

/**
 * The results as CSV (RFC 4180, CRLF): plain numbers without grouping, so a spreadsheet reads
 * them as numbers, and times in seconds. A time whose speed is not allowed is left out.
 */
export function resultsCsv(counts: TextCounts, speeds: Speeds, locale: Locale): string {
  const label = (key: UiKey) => t(key, {}, locale);
  const rows: string[][] = [
    [label("wc.csv.measure"), label("wc.csv.value")],
    [label("wc.words"), String(counts.words)],
    [label("wc.characters"), String(counts.characters)],
    [label("wc.charactersNoSpaces"), String(counts.charactersNoSpaces)],
    [label("wc.sentences"), String(counts.sentences)],
    [label("wc.paragraphs"), String(counts.paragraphs)],
  ];
  if (validSpeed(speeds.reading)) {
    rows.push(
      [label("wc.csv.readingSeconds"), String(secondsFor(counts.words, speeds.reading))],
      [label("wc.csv.readingSpeed"), String(speeds.reading)],
    );
  }
  if (validSpeed(speeds.aloud)) {
    rows.push(
      [label("wc.csv.aloudSeconds"), String(secondsFor(counts.words, speeds.aloud))],
      [label("wc.csv.aloudSpeed"), String(speeds.aloud)],
    );
  }
  rows.push(
    [label("wc.pagesSingle"), pagesFor(counts.words, WORDS_PER_PAGE.single).toFixed(1)],
    [label("wc.pagesDouble"), pagesFor(counts.words, WORDS_PER_PAGE.double).toFixed(1)],
  );
  return csvText(rows);
}
