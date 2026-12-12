import { countText } from "../../lib/text/count";
import type { ExampleInputs, ToolExample } from "../types";
import { ALOUD_WPM, READING_WPM, wordView } from "./word-tool";

// The worked example: the build counts the sample text in the frontmatter with the same engine
// and wording as the island, so no figure on the page is typed by hand. `result.sample.*` holds
// the sample's counts and `result.text.<first…third>` its paragraphs, to quote it with its breaks;
// `result.table.<first…eighth>.*` the words-to-pages table, one row per word count in `pageTable`.
// Build time only.

/** The paragraphs the sample may have, so the page can quote each one. */
const PARAGRAPHS = ["first", "second", "third"] as const;
/** A five-minute talk read aloud: "How many words is a 5-minute speech?" */
const SPEECH_MINUTES = 5;

const ROWS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"] as const;

function text(inputs: ExampleInputs): string {
  const value = inputs["text"];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error('example input "text" must be a non-empty string');
  }
  return value;
}

function pageTable(inputs: ExampleInputs): readonly number[] {
  const value = inputs["pageTable"];
  if (
    !Array.isArray(value) ||
    value.length > ROWS.length ||
    !value.every((words) => typeof words === "number" && Number.isInteger(words) && words > 0)
  ) {
    throw new Error(
      `example input "pageTable" must be a list of up to ${ROWS.length} whole numbers of words`,
    );
  }
  return value as readonly number[];
}

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const speeds = { reading: READING_WPM, aloud: ALOUD_WPM };
    const source = text(inputs);
    const sample = countText(source);
    const paragraphs = source
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (paragraphs.length > PARAGRAPHS.length) {
      throw new Error(`example input "text" must have at most ${PARAGRAPHS.length} paragraphs`);
    }
    // The quote splits on blank lines and the count takes every line with text: a line break
    // inside a paragraph would make the page quote and count different paragraphs.
    if (paragraphs.length !== sample.paragraphs) {
      throw new Error(`example input "text" must separate its paragraphs with blank lines only`);
    }
    const table: Record<string, unknown> = {};
    pageTable(inputs).forEach((words, row) => {
      const view = wordView({ ...sample, words }, speeds, "en");
      table[ROWS[row] as string] = {
        words: view.words,
        single: view.pagesSingle,
        double: view.pagesDouble,
        reading: view.readingTime,
      };
    });
    const thousand = wordView({ ...sample, words: 1000 }, speeds, "en");
    return {
      sample: wordView(sample, speeds, "en"),
      readingSpeed: READING_WPM,
      aloudSpeed: ALOUD_WPM,
      // "A 1,000-word text takes about…", for the reading-time section.
      thousand: {
        reading: thousand.readingTime,
        aloud: thousand.aloudTime,
        // "About 2 pages": a whole number reads better in a sentence than the table's "2.0".
        single: thousand.pagesSingle.replace(/\.0$/, ""),
        double: thousand.pagesDouble.replace(/\.0$/, ""),
      },
      speech: { minutes: SPEECH_MINUTES, words: SPEECH_MINUTES * ALOUD_WPM },
      text: Object.fromEntries(paragraphs.map((part, i) => [PARAGRAPHS[i], part])),
      table,
    };
  },
};
