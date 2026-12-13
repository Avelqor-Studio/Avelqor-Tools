import { describe, expect, it } from "vitest";
import type { CourseLevel } from "../../lib/school/grades";
import { example } from "./example";
import {
  codec,
  defaultDraft,
  evaluate,
  type GpaDraft,
  type GpaRowDraft,
  type GpaView,
  lettersOf,
  readFragment,
  resultText,
  toState,
  withScale,
} from "./gpa-tool";
import tool from "./tool";

// Expected figures are worked out by hand: grade points × credits, added, ÷ credits.
const draft = (changes: Partial<GpaDraft>): GpaDraft => ({ ...defaultDraft(), ...changes });
const rows = (...list: [string, string, CourseLevel?][]): GpaRowDraft[] =>
  list.map(([grade, credits, level = "regular"]) => ({ name: "", grade, credits, level }));

function gpa(changes: Partial<GpaDraft>): GpaView {
  const outcome = evaluate(draft(changes), "en");
  if (!outcome.ok) {
    throw new Error([outcome.error, ...outcome.rows.values(), ...outcome.prior.values()].join(" "));
  }
  return outcome.view;
}

function errors(changes: Partial<GpaDraft>) {
  const outcome = evaluate(draft(changes), "en");
  if (outcome.ok) throw new Error(`expected an error, got ${outcome.view.unweighted.gpa}`);
  return {
    rows: Object.fromEntries(outcome.rows),
    prior: Object.fromEntries(outcome.prior),
    error: outcome.error,
  };
}

describe("the GPA", () => {
  it("opens on the example: 47.6 quality points over 15 credits, a GPA of 3.17", () => {
    const view = gpa({});
    expect(view).toMatchObject({
      method: "weighted",
      courses: 5,
      unweighted: { value: 3.17, gpa: "3.17", qualityPoints: "47.60", counted: "15" },
      weighted: null,
      cumulative: null,
    });
  });

  it("counts every course the same without credits, and skips courses without a grade", () => {
    // 3.3 + 3.7 + 3 + 4 + 2.3 = 16.3, ÷ 5 = 3.26.
    const equal = gpa({ rows: defaultDraft().rows.map((row) => ({ ...row, credits: "" })) });
    expect(equal).toMatchObject({
      method: "equal",
      unweighted: { gpa: "3.26", qualityPoints: "16.30", counted: "5" },
    });
    // A course with credits and no grade counts nothing: still 3.17.
    const pending = gpa({ rows: [...defaultDraft().rows, ...rows(["", "4"])] });
    expect(pending.unweighted).toMatchObject({ gpa: "3.17", counted: "15" });
    // A graded course of 0 credits counts nothing either.
    expect(gpa({ rows: rows(["A", "3"], ["F", "0"]) }).unweighted.gpa).toBe("4.00");
    // An F counts with its credits: 4 × 3 + 0 × 3 = 12, ÷ 6 = 2.
    expect(gpa({ rows: rows(["A", "3"], ["F", "3"]) }).unweighted.gpa).toBe("2.00");
  });

  it("rounds to 2 decimals, half away from zero, on exact fractions", () => {
    // A tie: 4 × 1 + 3 × 7 = 25, ÷ 8 = 3.125 → 3.13, half away from zero.
    expect(gpa({ rows: rows(["A", "1"], ["B", "7"]) }).unweighted.gpa).toBe("3.13");
    // 3.7 × 1 + 3.3 × 1 + 3 × 2 = 13, ÷ 4 = 3.25 exactly.
    expect(gpa({ rows: rows(["A−", "1"], ["B+", "1"], ["B", "2"]) }).unweighted.gpa).toBe("3.25");
    // 4 × 1 + 3.7 × 7 = 29.9, ÷ 8 = 3.7375 → 3.74.
    expect(gpa({ rows: rows(["A", "1"], ["A−", "7"]) }).unweighted.gpa).toBe("3.74");
    // 2.7 × 3 + 3 × 5 = 23.1, ÷ 8 = 2.8875 → 2.89 (floating point gives 2.8874999…).
    expect(gpa({ rows: rows(["B−", "3"], ["B", "5"]) }).unweighted.gpa).toBe("2.89");
    // Credits with decimals: 4 × 0.5 + 3 × 1.25 = 5.75, ÷ 1.75 = 3.2857… → 3.29.
    expect(gpa({ rows: rows(["A", "0.5"], ["B", "1.25"]) }).unweighted).toMatchObject({
      gpa: "3.29",
      qualityPoints: "5.75",
      counted: "1.75",
    });
  });

  it("adds the level bonuses for a weighted GPA, and only with levels on", () => {
    const hs = rows(
      ["A", "1", "honors"],
      ["B", "1", "advanced"],
      ["B", "1"],
      ["C", "1", "honors"],
      ["A", "1"],
    );
    // Unweighted 16 ÷ 5 = 3.2; weighted (4.5 + 4 + 3 + 2.5 + 4) = 18, ÷ 5 = 3.6.
    const view = gpa({ scale: "aToF", levels: true, rows: hs });
    expect(view.unweighted.gpa).toBe("3.20");
    expect(view.weighted).toMatchObject({ gpa: "3.60", qualityPoints: "18.00", counted: "5" });
    expect(gpa({ scale: "aToF", levels: false, rows: hs }).weighted).toBeNull();
    // Every level Regular: no weighted GPA to show.
    expect(gpa({ levels: true }).weighted).toBeNull();
    // An F in an AP class stays 0; an A+ in an honors class is 4.5.
    const edge = gpa({ levels: true, rows: rows(["F", "3", "advanced"], ["A+", "3", "honors"]) });
    expect(edge.weighted?.gpa).toBe("2.25");
  });

  it("adds the term to the GPA so far for a cumulative GPA", () => {
    // 3.4 × 30 = 102, + 47.6 = 149.6, ÷ 45 = 3.3244… → 3.32.
    const view = gpa({ priorGpa: "3.40", priorCredits: "30" });
    expect(view.cumulative).toEqual({
      kind: "unweighted",
      value: 3.32,
      gpa: "3.32",
      qualityPoints: "149.60",
      counted: "45",
    });
    expect(view.unweighted.gpa).toBe("3.17");
    // With a level above Regular, the GPA so far is added to the weighted term:
    // 4 × 30 = 120, + (4.5 + 4) × 3 = 25.5 → 145.5, ÷ 36 = 4.0416… → 4.04.
    const weighted = gpa({
      scale: "aToF",
      levels: true,
      rows: rows(["A", "3", "honors"], ["B", "3", "advanced"]),
      priorGpa: "4",
      priorCredits: "30",
    });
    expect(weighted.cumulative).toMatchObject({ kind: "weighted", gpa: "4.04", counted: "36" });
  });

  it("says what to fix, on the row, the GPA so far or the whole list", () => {
    expect(errors({ rows: rows(["A", "3,5"]) }).rows).toEqual({
      0: { field: "credits", message: "Enter the credits as a number, such as 3 or 0.5." },
    });
    expect(errors({ rows: rows(["A", "101"]) }).rows[0]).toMatchObject({
      message: "Enter at most 100 credits.",
    });
    expect(errors({ rows: rows(["A", "3"], ["B", ""], ["", ""], ["C", ""]) }).rows).toEqual({
      1: {
        field: "credits",
        message:
          "Enter credits for this course, or clear every credit to count each course the same.",
      },
      3: expect.objectContaining({ field: "credits" }),
    });
    expect(errors({ rows: rows(["", "3"]) }).error).toBe("Choose a grade for at least one course.");
    expect(errors({ rows: rows(["A", "0"], ["B", "0"]) }).error).toMatch(/add up to 0/);

    expect(errors({ priorGpa: "3.4" }).prior).toEqual({
      priorCredits: "Enter the credits your GPA so far is based on, or clear GPA so far.",
    });
    expect(errors({ priorCredits: "30" }).prior).toEqual({
      priorGpa: "Enter your GPA so far, or clear Credits so far.",
    });
    expect(errors({ priorGpa: "5.5", priorCredits: "30" }).prior).toEqual({
      priorGpa: "Enter a GPA of at most 5.00.",
    });
    expect(errors({ priorGpa: "B", priorCredits: "1000" }).prior).toEqual({
      priorGpa: "Enter the GPA as a number, such as 3.4.",
      priorCredits: "Enter at most 999 credits.",
    });
    expect(errors({ priorGpa: "3", priorCredits: "0" }).prior).toEqual({
      priorCredits: "Enter credits above 0.",
    });
    const noCredits = defaultDraft().rows.map((row) => ({ ...row, credits: "" }));
    expect(errors({ rows: noCredits, priorGpa: "3", priorCredits: "30" }).prior).toEqual({
      priorCredits: "To add your GPA so far, enter credits for each course.",
    });
  });
});

describe("the letter scales", () => {
  it("lists each scale's letters, highest first", () => {
    expect(lettersOf("aToF")).toEqual(["A", "B", "C", "D", "F"]);
    expect(lettersOf("plusMinus")).toHaveLength(13);
  });

  it("drops a plus or minus on the scale of whole letters, and keeps letters otherwise", () => {
    const next = withScale(draft({ rows: rows(["B+", "3"], ["A−", "4"], ["", "1"]) }), "aToF");
    expect(next.scale).toBe("aToF");
    expect(next.rows.map((row) => row.grade)).toEqual(["B", "A", ""]);
    expect(withScale(next, "plusMinus").rows.map((row) => row.grade)).toEqual(["B", "A", ""]);
  });
});

describe("the result as text", () => {
  it("copies the GPA with its credits, the weighted and the cumulative GPA", () => {
    expect(resultText(defaultDraft(), "en")).toBe("GPA: 3.17 (15 credits)");
    expect(resultText(draft({ priorGpa: "3.4", priorCredits: "30" }), "en")).toBe(
      "GPA: 3.17 (15 credits); cumulative GPA: 3.32",
    );
    expect(
      resultText(draft({ levels: true, rows: rows(["A", "", "advanced"], ["B", ""]) }), "en"),
    ).toBe("GPA: 3.50 (2 courses); weighted GPA: 4.00");
    expect(resultText(draft({ rows: rows(["", "3"]) }), "en")).toBeNull();
  });
});

describe("share links", () => {
  it("round-trips every input, empty rows and levels included", () => {
    const state = draft({
      scale: "aToF",
      levels: true,
      rows: [
        { name: "AP Biology & lab", grade: "A", credits: "1", level: "advanced" },
        { name: "", grade: "", credits: "", level: "regular" },
        { name: "Art", grade: "B", credits: "0.5", level: "honors" },
      ],
      priorGpa: "3.85",
      priorCredits: "12",
    });
    const hash = codec.encode(toState(state));
    expect(hash).toContain("r=3");
    expect(readFragment(`#${hash}`)).toEqual({ draft: state, invalid: false });
  });

  it("reads a value left out of a link as empty, never as the example", () => {
    const { draft: state } = readFragment("#v=1&r=2&g0=A");
    expect(state.rows).toEqual([
      { name: "", grade: "A", credits: "", level: "regular" },
      { name: "", grade: "", credits: "", level: "regular" },
    ]);
    expect([state.scale, state.levels, state.priorGpa, state.priorCredits]).toEqual([
      "plusMinus",
      false,
      "",
      "",
    ]);
  });

  it("reads an ASCII minus, and flags a letter that is not on the link's scale", () => {
    const ascii = readFragment("#v=1&r=1&g0=a-");
    expect(ascii).toMatchObject({ invalid: false, draft: { rows: [{ grade: "A−" }] } });
    const unknown = readFragment("#v=1&s=aToF&r=2&g0=B%2B&g1=C");
    expect(unknown.invalid).toBe(true);
    expect(unknown.draft.rows.map((row) => row.grade)).toEqual(["", "C"]);
    expect(readFragment("#v=1&r=1&g0=E").invalid).toBe(true);
  });

  it("flags invalid links and opens with the rows the link has data for", () => {
    expect(readFragment("#v=1&s=uk&r=1").invalid).toBe(true);
    expect(readFragment("#v=1&r=1&l0=college").invalid).toBe(true);
    const noCount = readFragment("#v=1&g2=A");
    expect(noCount.invalid).toBe(true);
    expect(noCount.draft.rows).toHaveLength(3);
    const short = readFragment("#v=1&r=1&g0=A&l2=honors");
    expect(short.invalid).toBe(true);
    expect(short.draft.rows.map((row) => row.level)).toEqual(["regular", "regular", "honors"]);
    expect(readFragment("#v=1&r=25").draft.rows).toHaveLength(20);
    expect(readFragment(`#v=1&r=1&n0=${"x".repeat(41)}`).invalid).toBe(true);
  });

  it("keys every field and keeps the reserved `v` free", () => {
    expect(Object.values(tool.stateKeys)).not.toContain("v");
    expect(new Set(Object.values(tool.stateKeys)).size).toBe(Object.keys(tool.stateKeys).length);
  });
});

describe("the worked example", () => {
  const inputs = {
    names: [
      "English Composition",
      "Calculus I",
      "General Chemistry I",
      "Chemistry Lab",
      "Intro to Psychology",
    ],
    grades: ["B+", "A−", "B", "A", "C+"],
    credits: ["3", "4", "4", "1", "3"],
    scale: "plusMinus",
    priorGpa: "3.40",
    priorCredits: "30",
    hsNames: [
      "English 10 Honors",
      "AP World History",
      "Algebra II",
      "Chemistry Honors",
      "Spanish II",
    ],
    hsGrades: ["A", "B", "B", "C", "A"],
    hsCredits: ["1", "1", "1", "1", "1"],
    hsLevels: ["honors", "advanced", "regular", "honors", "regular"],
    hsScale: "aToF",
  };

  it("computes every figure the page shows", () => {
    const result = example.compute(inputs) as Record<string, Record<string, unknown>>;
    expect(result["term"]).toEqual({
      courses: "5",
      credits: "15",
      qualityPoints: "47.60",
      gpa: "3.17",
      equalGpa: "3.26",
      equalSum: "16.30",
      equalCount: "5",
    });
    expect(result["rows"]).toMatchObject({
      a: { name: "English Composition", grade: "B+", credits: "3", points: "3.3", quality: "9.90" },
      b: { grade: "A−", points: "3.7", quality: "14.80" },
      d: { grade: "A", credits: "1", points: "4.0", quality: "4.00" },
      e: { grade: "C+", points: "2.3", quality: "6.90" },
    });
    expect(result["cumulative"]).toEqual({
      priorGpa: "3.40",
      priorCredits: "30",
      priorQuality: "102.00",
      totalQuality: "149.60",
      totalCredits: "45",
      gpa: "3.32",
    });
    expect(result["hs"]).toMatchObject({
      count: "5",
      gpa: "3.20",
      sum: "16.00",
      weighted: "3.60",
      weightedSum: "18.00",
      credits: "5",
      rows: {
        a: { name: "English 10 Honors", level: "Honors", points: "4.0", weighted: "4.5" },
        b: { level: "AP, IB or dual enrollment", points: "3.0", weighted: "4.0" },
        c: { level: "Regular", points: "3.0", weighted: "3.0" },
      },
    });
    expect(result["scales"]).toMatchObject({
      aToF: { A: { letter: "A", points: "4.0" }, F: { points: "0.0" } },
      plusMinus: {
        Ap: { letter: "A+", points: "4.0" },
        Am: { letter: "A−", points: "3.7" },
        Dm: { letter: "D−", points: "0.7" },
      },
    });
    expect(result["bonus"]).toEqual({ honors: "0.5", advanced: "1.0", apA: "5.0", honorsA: "4.5" });
  });

  it("opens the page on the same inputs as the college term", () => {
    const defaults = defaultDraft();
    expect(defaults.rows.map((row) => row.name)).toEqual(inputs.names);
    expect(defaults.rows.map((row) => row.grade)).toEqual(inputs.grades);
    expect(defaults.rows.map((row) => row.credits)).toEqual(inputs.credits);
    expect(defaults.scale).toBe(inputs.scale);
  });

  it("names the input it can't compute", () => {
    expect(() => example.compute({ ...inputs, grades: ["", "", "", "", ""] })).toThrow(/names/);
    expect(() => example.compute({ ...inputs, scale: "uk" })).toThrow(/scale/);
    expect(() => example.compute({ ...inputs, hsLevels: ["x", "", "", "", ""] })).toThrow(
      /hsLevels/,
    );
    expect(() => example.compute({ ...inputs, credits: ["3"] })).toThrow(/same length/);
  });
});
