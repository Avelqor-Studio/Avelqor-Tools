import { describe, expect, it } from "vitest";
import {
  type Comparison,
  compareTexts,
  lineKey,
  splitLines,
  unifiedDiff,
  wordPieces,
} from "./compare";

const PLAIN = { ignoreCase: false, ignoreSpaces: false };
const NAMES = { old: "original.txt", new: "changed.txt" };

function done(original: string, changed: string, options = PLAIN): Comparison {
  const result = compareTexts(original, changed, options);
  if (result.status !== "done") throw new Error("timed out");
  return result;
}

/** Lines as a file holds them, each ending with a line break. */
const file = (...lines: (string | number)[]) => lines.map((line) => `${line}\n`).join("");
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** The longest common subsequence's length, by dynamic programming: independent of Myers. */
function lcs(a: readonly string[], b: readonly string[]): number {
  let previous = new Array<number>(b.length + 1).fill(0);
  for (const left of a) {
    const row = [0];
    b.forEach((right, j) => {
      row.push(
        left === right
          ? (previous[j] as number) + 1
          : Math.max(previous[j + 1] as number, row[j] as number),
      );
    });
    previous = row;
  }
  return previous[b.length] as number;
}

/** A seeded generator (mulberry32), so a failure can be repeated. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

describe("splitLines", () => {
  it("ends a line at CR LF, CR or LF, and a final break adds no line", () => {
    expect(splitLines("")).toEqual([]);
    expect(splitLines("a")).toEqual(["a"]);
    expect(splitLines("a\n")).toEqual(["a"]);
    expect(splitLines("a\r\nb\rc\nd")).toEqual(["a", "b", "c", "d"]);
    expect(splitLines("a\n\n")).toEqual(["a", ""]);
    expect(splitLines("\n")).toEqual([""]);
  });
});

describe("lineKey", () => {
  it("folds case and spaces only when asked", () => {
    expect(lineKey("  The\t cat  ", PLAIN)).toBe("  The\t cat  ");
    expect(lineKey("  The\t cat  ", { ignoreCase: true, ignoreSpaces: false })).toBe(
      "  the\t cat  ",
    );
    expect(lineKey("  The\t cat  ", { ignoreCase: false, ignoreSpaces: true })).toBe("The cat");
    expect(lineKey("  The\t cat  ", { ignoreCase: true, ignoreSpaces: true })).toBe("the cat");
  });
});

describe("compareTexts", () => {
  it("finds identical texts, line endings aside", () => {
    const result = done("one\r\ntwo\r\n", "one\ntwo");
    expect(result).toMatchObject({
      identical: true,
      exact: true,
      removed: 0,
      added: 0,
      unchanged: 2,
    });
    expect(result.blocks).toEqual([
      {
        kind: "same",
        oldStart: 1,
        newStart: 1,
        oldLines: ["one", "two"],
        newLines: ["one", "two"],
      },
    ]);
  });

  it("compares two empty texts as identical, with no lines", () => {
    expect(done("", "")).toMatchObject({ identical: true, exact: true, unchanged: 0, blocks: [] });
  });

  it("pairs a changed line and marks the changed word on each side", () => {
    const result = done(file("The cat sat.", "On the mat."), file("The dog sat.", "On the mat."));
    expect(result).toMatchObject({ removed: 1, added: 1, unchanged: 1, identical: false });
    expect(result.blocks[0]).toEqual({
      kind: "change",
      oldStart: 1,
      newStart: 1,
      removed: [
        {
          line: 1,
          text: "The cat sat.",
          pieces: [
            { text: "The ", changed: false },
            { text: "cat", changed: true },
            { text: " sat.", changed: false },
          ],
        },
      ],
      added: [
        {
          line: 1,
          text: "The dog sat.",
          pieces: [
            { text: "The ", changed: false },
            { text: "dog", changed: true },
            { text: " sat.", changed: false },
          ],
        },
      ],
    });
  });

  it("leaves unpaired added or removed lines without word marks", () => {
    const result = done(file("a", "b", "c"), file("a", "x", "y", "c"));
    const change = result.blocks[1];
    expect(change).toMatchObject({ kind: "change", oldStart: 2, newStart: 2 });
    if (change?.kind !== "change") throw new Error("expected a change");
    expect(change.removed.map((line) => line.pieces)).toEqual([[{ text: "b", changed: true }]]);
    expect(change.added).toEqual([
      { line: 2, text: "x", pieces: [{ text: "x", changed: true }] },
      { line: 3, text: "y", pieces: null },
    ]);
    expect(result).toMatchObject({ removed: 1, added: 2, unchanged: 2 });
  });

  it("gives an insertion the line it goes before on the other side", () => {
    const result = done(file("a", "c"), file("a", "b", "c"));
    expect(result.blocks[1]).toMatchObject({
      kind: "change",
      oldStart: 2,
      newStart: 2,
      removed: [],
    });
  });

  it("marks a run of changed words, with the spaces between them, as one change", () => {
    const pieces = wordPieces("the quick brown fox", "the slow red fox", PLAIN);
    expect(pieces.old).toEqual([
      { text: "the ", changed: false },
      { text: "quick brown", changed: true },
      { text: " fox", changed: false },
    ]);
    expect(pieces.new.map((piece) => piece.text)).toEqual(["the ", "slow red", " fox"]);
  });

  it("marks punctuation on its own", () => {
    expect(wordPieces("Yes, it is.", "Yes; it is.", PLAIN).new).toEqual([
      { text: "Yes", changed: false },
      { text: ";", changed: true },
      { text: " it is.", changed: false },
    ]);
  });

  it("keeps accented words, written either way, as one word", () => {
    expect(wordPieces("café noir", "café crème", PLAIN).old[0]).toEqual({
      text: "café ",
      changed: false,
    });
    expect(wordPieces("café noir", "café crème", PLAIN).old[0]).toEqual({
      text: "café ",
      changed: false,
    });
  });

  it("ignores case only when asked, and says the texts are not exact", () => {
    expect(done("Hello World", "hello world")).toMatchObject({ identical: false, removed: 1 });
    expect(
      done("Hello World", "hello world", { ignoreCase: true, ignoreSpaces: false }),
    ).toMatchObject({
      identical: true,
      exact: false,
    });
  });

  it("ignores extra spaces only when asked, keeping each side's own text", () => {
    const options = { ignoreCase: false, ignoreSpaces: true };
    const result = done("  a  b\t\n", "a b \n", options);
    expect(result).toMatchObject({ identical: true, exact: false });
    expect(result.blocks[0]).toMatchObject({ oldLines: ["  a  b\t"], newLines: ["a b "] });
    // Spaces between words still count when one side has none.
    expect(done("ab", "a b", options).identical).toBe(false);
    // Only spaces and tabs fold: a non-breaking space still counts, at the end of a line too.
    expect(done("abc\u00a0", "abc", options).identical).toBe(false);
    expect(done("a\u00a0b", "a b", options).identical).toBe(false);
    expect(wordPieces("a\u00a0b c", "a b d", options).new[0]).toEqual({
      text: "a",
      changed: false,
    });
  });

  it("ignores a space change inside a line that also changed a word", () => {
    const pieces = wordPieces("a  b c", "a b d", { ignoreCase: false, ignoreSpaces: true });
    expect(pieces.new).toEqual([
      { text: "a b ", changed: false },
      { text: "d", changed: true },
    ]);
  });

  it("finds the fewest lines removed and added, and rebuilds both texts (random texts)", () => {
    const next = random(150);
    for (let run = 0; run < 300; run += 1) {
      const pick = () => "abcde"[Math.floor(next() * 5)] as string;
      const a = Array.from({ length: Math.floor(next() * 30) }, pick);
      const b = Array.from({ length: Math.floor(next() * 30) }, pick);
      const result = done(file(...a), file(...b));
      expect(result.removed + result.added, `${a.join("")} → ${b.join("")}`).toBe(
        a.length + b.length - 2 * lcs(a, b),
      );
      const oldText: string[] = [];
      const newText: string[] = [];
      for (const block of result.blocks) {
        if (block.kind === "same") {
          oldText.push(...block.oldLines);
          newText.push(...block.newLines);
        } else {
          oldText.push(...block.removed.map((line) => line.text));
          newText.push(...block.added.map((line) => line.text));
        }
      }
      expect(oldText).toEqual(a);
      expect(newText).toEqual(b);
    }
  });

  it("rebuilds both lines from the word marks (random lines)", () => {
    const next = random(11);
    const words = ["the", "cat", "sat", ",", " ", "  ", "on", "mat", "."];
    for (let run = 0; run < 300; run += 1) {
      const line = () =>
        Array.from(
          { length: Math.floor(next() * 12) },
          () => words[Math.floor(next() * words.length)],
        ).join("");
      const a = line();
      const b = line();
      const pieces = wordPieces(a, b, PLAIN);
      expect(pieces.old.map((piece) => piece.text).join("")).toBe(a);
      expect(pieces.new.map((piece) => piece.text).join("")).toBe(b);
      // A space between two changes is marked on its own side only, so spaces are left out.
      const kept = (side: typeof pieces.old) =>
        side
          .filter((piece) => !piece.changed)
          .map((piece) => piece.text.replace(/\s/gu, ""))
          .join("");
      expect(kept(pieces.old)).toBe(kept(pieces.new));
    }
  });

  it("compares 5,000 lines with scattered changes within a second", () => {
    const original = range(1, 5000).map((i) => `Line ${i} of the original text.`);
    const changed = original.map((line, i) => (i % 97 === 0 ? `${line} Edited.` : line));
    const start = performance.now();
    const result = done(original.join("\n"), changed.join("\n"));
    expect(performance.now() - start).toBeLessThan(1000);
    expect(result).toMatchObject({ removed: 52, added: 52, unchanged: 4948 });
  });

  it("gives up on long, entirely different texts after the time limit", () => {
    const next = random(3);
    const noise = () =>
      range(1, 40_000)
        .map(() => next().toString(36))
        .join("\n");
    expect(compareTexts(noise(), noise(), PLAIN).status).toBe("timeout");
  }, 10_000);
});

// Expected outputs written by GNU diffutils 3.12, `diff -u --label original.txt --label changed.txt`.
describe("unifiedDiff matches diff -u", () => {
  const unified = (a: string, b: string) => unifiedDiff(done(a, b), NAMES);

  it("is empty for identical texts", () => {
    expect(unified(file("a"), file("a"))).toBe("");
  });

  it("writes separate hunks with three lines of context", () => {
    const words =
      "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
        " ",
      );
    const changed = [...words];
    changed[2] = "THREE";
    changed.splice(10, 0, "ten and a half");
    changed.splice(17, 1);
    expect(unified(file(...words), file(...changed))).toBe(
      [
        "--- original.txt",
        "+++ changed.txt",
        "@@ -1,6 +1,6 @@",
        " one",
        " two",
        "-three",
        "+THREE",
        " four",
        " five",
        " six",
        "@@ -8,13 +8,13 @@",
        " eight",
        " nine",
        " ten",
        "+ten and a half",
        " eleven",
        " twelve",
        " thirteen",
        " fourteen",
        " fifteen",
        " sixteen",
        "-seventeen",
        " eighteen",
        " nineteen",
        " twenty",
        "",
      ].join("\n"),
    );
  });

  it("writes an empty side as the line before, and one line without a count", () => {
    expect(unified("", file("a", "b"))).toBe(
      "--- original.txt\n+++ changed.txt\n@@ -0,0 +1,2 @@\n+a\n+b\n",
    );
    expect(unified(file("a", "b"), "")).toBe(
      "--- original.txt\n+++ changed.txt\n@@ -1,2 +0,0 @@\n-a\n-b\n",
    );
    expect(unified(file("a", "b", "c"), file("x", "a", "b", "c"))).toBe(
      "--- original.txt\n+++ changed.txt\n@@ -1,3 +1,4 @@\n+x\n a\n b\n c\n",
    );
    expect(unified(file("a", "b", "c", "d"), file("a", "d"))).toBe(
      "--- original.txt\n+++ changed.txt\n@@ -1,4 +1,2 @@\n a\n-b\n-c\n d\n",
    );
  });

  it("joins hunks six unchanged lines apart and splits them seven apart", () => {
    const joined = range(1, 10).map((i) => (i === 1 ? "X" : i === 8 ? "Y" : i));
    expect(unified(file(...range(1, 10)), file(...joined))).toBe(
      "--- original.txt\n+++ changed.txt\n@@ -1,10 +1,10 @@\n-1\n+X\n 2\n 3\n 4\n 5\n 6\n 7\n-8\n+Y\n 9\n 10\n",
    );
    const split = range(1, 12).map((i) => (i === 1 ? "X" : i === 9 ? "Y" : i));
    expect(unified(file(...range(1, 12)), file(...split))).toBe(
      "--- original.txt\n+++ changed.txt\n@@ -1,4 +1,4 @@\n-1\n+X\n 2\n 3\n 4\n@@ -6,7 +6,7 @@\n 6\n 7\n 8\n-9\n+Y\n 10\n 11\n 12\n",
    );
  });
});
