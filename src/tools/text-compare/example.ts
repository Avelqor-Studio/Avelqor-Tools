import { compareTexts } from "../../lib/text/compare";
import type { ExampleInputs, ToolExample } from "../types";
import { countsView, defaultOptions, diffText, textMeta } from "./compare-tool";

// The worked example: the build compares the two sample texts in the frontmatter with the same
// engine and wording as the island, so no figure on the page is typed by hand.
// `result.summary.*` holds the line counts, `result.original` and `result.changed` the counts
// under each text, `result.words` the words changed in the first changed line, `result.lines.*`
// each sample's lines to quote them, and `result.diff` the differences as Copy differences
// gives them. Build time only.

/** The lines each sample may have, so the page can quote each one. */
const LINES = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
] as const;

function sample(inputs: ExampleInputs, key: string): string {
  const value = inputs[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`example input "${key}" must be a non-empty string`);
  }
  const lines = value.split("\n");
  if (lines.length > LINES.length) {
    throw new Error(`example input "${key}" must have at most ${LINES.length} lines`);
  }
  return value;
}

const quoted = (texts: readonly string[]) => texts.map((text) => `“${text.trim()}”`).join(", ");

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const original = sample(inputs, "original");
    const changed = sample(inputs, "changed");
    const result = compareTexts(original, changed, defaultOptions());
    if (result.status !== "done" || result.identical) {
      throw new Error("the example texts must differ");
    }
    // The first line that changed on both sides, and its marked words.
    const block = result.blocks.find(
      (part) => part.kind === "change" && part.removed.length > 0 && part.added.length > 0,
    );
    if (block?.kind !== "change") throw new Error("the example must change at least one line");
    const marked = (pieces: (typeof block.removed)[number]["pieces"]) =>
      quoted((pieces ?? []).filter((piece) => piece.changed).map((piece) => piece.text));
    const lines = (text: string) =>
      Object.fromEntries(text.split("\n").map((line, i) => [LINES[i], line]));
    return {
      summary: countsView(result, "en"),
      original: textMeta(original, "en"),
      changed: textMeta(changed, "en"),
      words: {
        line: block.removed[0]?.line,
        removed: marked(block.removed[0]?.pieces ?? null),
        added: marked(block.added[0]?.pieces ?? null),
      },
      lines: { original: lines(original), changed: lines(changed) },
      // Without its final line break, which would show as an empty line on the page.
      diff: diffText(result)?.trimEnd(),
    };
  },
};
