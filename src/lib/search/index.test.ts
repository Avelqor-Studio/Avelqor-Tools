import { describe, expect, it } from "vitest";
import { filterEntries, matchRanges, normalize, type SearchEntry } from ".";

const entry = (id: string, name: string, extra: Partial<SearchEntry> = {}): SearchEntry => ({
  id,
  name,
  summary: "",
  category: "image",
  categoryName: "Image",
  path: `/${id}/`,
  keywords: [],
  ...extra,
});

const exif = entry("exif-remover", "EXIF Remover", {
  summary: "Remove location, camera and date data from photos.",
  keywords: ["exif remover"],
});
const loan = entry("loan", "Loan calculator", {
  category: "finance",
  categoryName: "Finance",
  summary: "Monthly payment and the full schedule.",
});
const entries = [loan, exif];

describe("normalize", () => {
  it.each([
    ["EXIF", "exif"],
    ["Éxif", "exif"],
    ["EXİF", "exif"],
    ["exıf", "exif"],
    ["  two   words ", "two words"],
    ["مُرَتَّب", "مرتب"],
  ])("%s → %s", (input, output) => {
    expect(normalize(input)).toBe(output);
  });
});

describe("filterEntries", () => {
  it('finds the EXIF remover for "exif"', () => {
    expect(filterEntries(entries, "exif").map((e) => e.id)).toEqual(["exif-remover"]);
  });

  it("ignores case and accents", () => {
    expect(filterEntries(entries, "ÉXİF").map((e) => e.id)).toEqual(["exif-remover"]);
  });

  it("matches the summary, the category name and keywords", () => {
    expect(filterEntries(entries, "camera")).toEqual([exif]);
    expect(filterEntries(entries, "finance")).toEqual([loan]);
    expect(filterEntries(entries, "remover")).toEqual([exif]);
  });

  it("needs every word", () => {
    expect(filterEntries(entries, "exif loan")).toEqual([]);
    expect(filterEntries(entries, "photos location")).toEqual([exif]);
  });

  it("lists name matches before other matches", () => {
    const other = entry("other", "Photo resizer", { summary: "Not about EXIF data." });
    expect(filterEntries([other, exif], "exif").map((e) => e.id)).toEqual([
      "exif-remover",
      "other",
    ]);
  });

  it("returns everything for an empty query and nothing for no match", () => {
    expect(filterEntries(entries, "  ")).toEqual(entries);
    expect(filterEntries(entries, "zzz")).toEqual([]);
  });
});

describe("matchRanges", () => {
  it("marks each word where it occurs, ignoring case and accents", () => {
    expect(matchRanges("EXIF Remover", "exif")).toEqual([[0, 4]]);
    expect(matchRanges("Éxif remover", "exif rem")).toEqual([
      [0, 4],
      [5, 8],
    ]);
  });

  it("keeps positions in the original text across folded letters", () => {
    // "İ" is two code points after NFKD but one character of the original.
    expect(matchRanges("İbrahim and ibrahim", "ibrahim")).toEqual([
      [0, 7],
      [12, 19],
    ]);
    expect(matchRanges("áb", "ab")).toEqual([[0, 3]]);
  });

  it("merges overlapping words and returns nothing without a match", () => {
    expect(matchRanges("Loan calculator", "loan lo")).toEqual([[0, 4]]);
    expect(matchRanges("Loan calculator", "zzz")).toEqual([]);
    expect(matchRanges("Loan calculator", " ")).toEqual([]);
  });
});
