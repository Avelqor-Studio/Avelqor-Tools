import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type Comparison, compareTexts } from "../../lib/text/compare";
import {
  counted,
  defaultOptions,
  diffText,
  inlineRows,
  KEEP,
  MIN_FOLD,
  sideRows,
  statusText,
  textMeta,
} from "./compare-tool";
import { example } from "./example";

const PLAIN = defaultOptions();

function done(original: string, changed: string, options = PLAIN): Comparison {
  const result = compareTexts(original, changed, options);
  if (result.status !== "done") throw new Error("timed out");
  return result;
}

const lines = (from: number, to: number, mark = "") =>
  Array.from({ length: to - from + 1 }, (_, i) => `line ${from + i}${mark}`).join("\n");

describe("textMeta", () => {
  it("counts words, characters and lines, in the singular for one", () => {
    expect(textMeta("", "en")).toBe("0 words, 0 characters, 0 lines");
    expect(textMeta("Hi", "en")).toBe("1 word, 2 characters, 1 line");
    // Four lines, the blank one included; 19 characters with the 3 line breaks.
    expect(textMeta("one two\nthree\n\nfour", "en")).toBe("4 words, 19 characters, 4 lines");
    expect(textMeta("a b\r\nc\n", "en")).toBe("3 words, 6 characters, 2 lines");
  });

  it("groups thousands", () => {
    expect(textMeta("word ".repeat(1500), "en")).toBe("1,500 words, 7,500 characters, 1 line");
  });
});

describe("counted", () => {
  it("picks the plural form", () => {
    expect(counted("tx.fold", 1, "en")).toBe("Show 1 unchanged line");
    expect(counted("tx.fold", 12, "en")).toBe("Show 12 unchanged lines");
  });
});

describe("statusText", () => {
  const texts = (original: string, changed: string) => ({ original, changed });

  it("asks for two texts while both are empty", () => {
    expect(statusText(null, texts("", ""), PLAIN, "en")).toBe(
      "Type or paste two texts to compare them.",
    );
  });

  it("asks for the missing text while one box is empty", () => {
    expect(statusText(null, texts("a", ""), PLAIN, "en")).toBe(
      "Type or paste the changed text to compare.",
    );
    expect(statusText(null, texts("", "a"), PLAIN, "en")).toBe(
      "Type or paste the original text to compare.",
    );
  });

  it("counts the lines removed, added and unchanged", () => {
    const result = done("a\nb\nc", "a\nx\ny\nc");
    expect(statusText(result, texts("a\nb\nc", "a\nx\ny\nc"), PLAIN, "en")).toBe(
      "1 line removed, 2 lines added, 2 lines unchanged.",
    );
  });

  it("says when the texts are identical, and what an option hid", () => {
    const same = (a: string, b: string, options = PLAIN) =>
      statusText(done(a, b, options), texts(a, b), options, "en");
    expect(same("a\r\nb", "a\nb\n")).toBe("The texts are identical.");
    const both = { ignoreCase: true, ignoreSpaces: true };
    expect(same("Cat", "cat", { ignoreCase: true, ignoreSpaces: false })).toBe(
      "The texts are identical apart from case.",
    );
    expect(same("a  b", "a b", { ignoreCase: false, ignoreSpaces: true })).toBe(
      "The texts are identical apart from extra spaces.",
    );
    // With both options on, name only what differs.
    expect(same("Cat", "cat", both)).toBe("The texts are identical apart from case.");
    expect(same("a  b", "a b", both)).toBe("The texts are identical apart from extra spaces.");
    expect(same("Cat  dog", "cat dog", both)).toBe(
      "The texts are identical apart from case and extra spaces.",
    );
  });

  it("asks for smaller parts after the time limit", () => {
    expect(statusText({ status: "timeout" }, texts("a", "b"), PLAIN, "en")).toBe(
      "These texts are too long and too different to compare quickly. Compare them in smaller parts.",
    );
  });
});

describe("sideRows and inlineRows", () => {
  it("pairs removed and added lines side by side, and lists them in order inline", () => {
    const result = done("a\nb\nc", "a\nx\ny\nc");
    expect(sideRows(result, new Set())).toEqual([
      {
        kind: "same",
        left: { line: 1, text: "a", pieces: null },
        right: { line: 1, text: "a", pieces: null },
      },
      {
        kind: "change",
        left: { line: 2, text: "b", pieces: [{ text: "b", changed: true }] },
        right: { line: 2, text: "x", pieces: [{ text: "x", changed: true }] },
      },
      { kind: "change", left: null, right: { line: 3, text: "y", pieces: null } },
      {
        kind: "same",
        left: { line: 3, text: "c", pieces: null },
        right: { line: 4, text: "c", pieces: null },
      },
    ]);
    expect(inlineRows(result, new Set()).map((row) => row.kind)).toEqual([
      "same",
      "removed",
      "added",
      "added",
      "same",
    ]);
  });

  it("shows each side's own text for lines matched under an option", () => {
    const result = done("A\nb", "a\nc", { ignoreCase: true, ignoreSpaces: false });
    expect(sideRows(result, new Set())[0]).toMatchObject({
      left: { text: "A" },
      right: { text: "a" },
    });
    expect(inlineRows(result, new Set())[0]).toEqual({ kind: "same", old: 1, new: 1, text: "a" });
  });

  it("folds a long unchanged stretch to the lines next to each change", () => {
    // Changes at lines 1 and 20 of 20: 18 unchanged lines between them.
    const original = lines(1, 20);
    const changed = `line 1 edited\n${lines(2, 19)}\nline 20 edited`;
    const result = done(original, changed);
    const rows = sideRows(result, new Set());
    const fold = rows.find((row) => row.kind === "fold");
    expect(fold).toEqual({ kind: "fold", block: 1, count: 18 - 2 * KEEP });
    expect(rows).toHaveLength(2 + 2 * KEEP + 1);
    // Opened, the stretch shows in full.
    expect(sideRows(result, new Set([1]))).toHaveLength(2 + 18);
    expect(inlineRows(result, new Set()).filter((row) => row.kind === "fold")).toHaveLength(1);
  });

  it("keeps only the end of a leading stretch and the start of a trailing one", () => {
    const original = lines(1, 30);
    const changed = `${lines(1, 14)}\nline 15 edited\n${lines(16, 30)}`;
    const rows = inlineRows(done(original, changed), new Set());
    expect(rows[0]).toEqual({ kind: "fold", block: 0, count: 14 - KEEP });
    expect(rows.at(-1)).toEqual({ kind: "fold", block: 2, count: 15 - KEEP });
    expect(rows).toHaveLength(2 + 2 * KEEP + 2);
  });

  it("does not fold fewer lines than a fold hides", () => {
    // 2 × KEEP + MIN_FOLD - 1 unchanged lines between two changes stay open.
    const between = 2 * KEEP + MIN_FOLD - 1;
    const original = lines(1, between + 2);
    const changed = `x\n${lines(2, between + 1)}\ny`;
    expect(sideRows(done(original, changed), new Set()).some((row) => row.kind === "fold")).toBe(
      false,
    );
    const longer = `x\n${lines(2, between + 2)}\ny`;
    expect(
      sideRows(done(lines(1, between + 3), longer), new Set()).some((row) => row.kind === "fold"),
    ).toBe(true);
  });
});

describe("diffText", () => {
  it("is null with nothing to copy", () => {
    expect(diffText(null)).toBeNull();
    expect(diffText({ status: "timeout" })).toBeNull();
    expect(diffText(done("a", "a"))).toBeNull();
    expect(diffText(done("A", "a", { ignoreCase: true, ignoreSpaces: false }))).toBeNull();
  });

  it("names the texts original.txt and changed.txt", () => {
    expect(diffText(done("a\nb", "a\nc"))).toBe(
      "--- original.txt\n+++ changed.txt\n@@ -1,2 +1,2 @@\n a\n-b\n+c\n",
    );
  });
});

describe("the worked example", () => {
  const source = readFileSync("src/content/tools/text-compare/en.md", "utf8");
  // The two YAML literal blocks of the frontmatter, unindented.
  const block = (key: string) =>
    (source.match(new RegExp(`  ${key}: \\|-\\n((?:    .*\\n)+)`))?.[1] ?? "")
      .replace(/^ {4}/gm, "")
      .trimEnd();
  const inputs = { original: block("original"), changed: block("changed") };
  const result = example.compute(inputs) as Record<string, unknown>;

  it("reads both samples from the frontmatter", () => {
    expect(inputs.original.split("\n")).toHaveLength(6);
    expect(inputs.changed.split("\n")).toHaveLength(6);
  });

  it("matches the hand count", () => {
    // Line 1 changed, line 4 (the late fee) removed, the expenses line added.
    expect(result["summary"]).toEqual({ removed: "2", added: "2", unchanged: "4" });
    expect(result["words"]).toEqual({ line: 1, removed: "“30”", added: "“14 calendar”" });
    // Counted by hand: "2%" and "days'" are one word each.
    expect(result["original"]).toMatch(/^74 words, \d+ characters, 6 lines$/);
    expect(result["changed"]).toMatch(/^69 words, \d+ characters, 6 lines$/);
  });

  it("gives the differences as one section, as diff -u does", () => {
    expect(result["diff"]).toBe(
      [
        "--- original.txt",
        "+++ changed.txt",
        "@@ -1,6 +1,6 @@",
        "-The client will pay each invoice within 30 days of receiving it.",
        "+The client will pay each invoice within 14 calendar days of receiving it.",
        " Invoices are sent by email at the end of each month.",
        " Payment is made by bank transfer to the account named on the invoice.",
        "-A late fee of 2% a month applies to any amount unpaid after the due date.",
        " Either party may end this agreement with 14 days' written notice.",
        " Work completed before the end date will be paid in full.",
        "+Expenses must be agreed in writing before they are incurred.",
      ].join("\n"),
    );
  });

  it("checks its inputs", () => {
    expect(() => example.compute({ original: "", changed: "a" })).toThrow(/"original"/);
    expect(() => example.compute({ original: "a", changed: "a" })).toThrow(/must differ/);
    expect(() => example.compute({ original: "a\nb", changed: "a\nb\nc" })).toThrow(
      /change at least one line/,
    );
    expect(() => example.compute({ original: "1\n2\n3\n4\n5\n6\n7\n8\n9", changed: "a" })).toThrow(
      /at most 8 lines/,
    );
  });
});
