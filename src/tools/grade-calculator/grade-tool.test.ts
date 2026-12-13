import { describe, expect, it } from "vitest";
import { example } from "./example";
import {
  type CourseView,
  codec,
  defaultDraft,
  evaluateCourse,
  evaluateFinal,
  type FinalView,
  finalFromCourse,
  type GradeDraft,
  type GradeRowDraft,
  readFragment,
  resultText,
  toState,
} from "./grade-tool";
import tool from "./tool";

const draft = (changes: Partial<GradeDraft>): GradeDraft => ({ ...defaultDraft(), ...changes });
const rows = (...list: [string, string][]): GradeRowDraft[] =>
  list.map(([grade, weight]) => ({ name: "", grade, weight }));

function course(changes: Partial<GradeDraft>): CourseView {
  const outcome = evaluateCourse(draft(changes), "en");
  if (!outcome.ok) throw new Error(outcome.error ?? [...outcome.rows.values()].join(" "));
  return outcome.view;
}

function courseErrors(changes: Partial<GradeDraft>) {
  const outcome = evaluateCourse(draft(changes), "en");
  if (outcome.ok) throw new Error(`expected an error, got ${outcome.view.percent}`);
  return {
    rows: Object.fromEntries([...outcome.rows].map(([i, row]) => [i, row.message])),
    fields: Object.fromEntries([...outcome.rows].map(([i, row]) => [i, row.field])),
    error: outcome.error,
  };
}

function final(changes: Partial<GradeDraft>): FinalView {
  const outcome = evaluateFinal(draft({ mode: "final", ...changes }), "en");
  if (!outcome.ok) throw new Error([...outcome.errors.values()].join(" "));
  return outcome.view;
}

function finalErrors(changes: Partial<GradeDraft>): Record<string, string> {
  const outcome = evaluateFinal(draft({ mode: "final", ...changes }), "en");
  if (outcome.ok) throw new Error(`expected an error, got ${outcome.view.needed.percent}`);
  return Object.fromEntries(outcome.errors);
}

describe("the course grade", () => {
  it("opens on the example: 86.92%, a B worth 3.0, with 35 of weight still to come", () => {
    expect(course({})).toEqual({
      value: 86.92,
      percent: "86.92%",
      letter: "B",
      points: "3.0",
      method: "weighted",
      counted: "65",
      earned: "",
      pendingWeight: "35",
      pendingShare: 35,
      graded: 3,
    });
    expect(course({ scale: "plusMinus" })).toMatchObject({ letter: "B", points: "3.0" });
  });

  it("takes the letter from the grade as shown, and counts extra credit", () => {
    // 89.996 shows as 90%, so it is an A, not a B.
    expect(course({ rows: rows(["89.996", "1"]) })).toMatchObject({ percent: "90%", letter: "A" });
    expect(course({ rows: rows(["89.994", "1"]) })).toMatchObject({
      percent: "89.99%",
      letter: "B",
    });
    expect(course({ rows: rows(["105", ""], ["52/50", ""]) })).toMatchObject({
      percent: "104.5%",
      letter: "A",
      points: "4.0",
    });
    expect(course({ rows: rows(["92", "1"]), scale: "plusMinus" })).toMatchObject({
      letter: "A−",
      points: "3.7",
    });
  });

  it("averages without weights, and adds up points when every grade is in points", () => {
    expect(course({ rows: rows(["105", ""], ["90", ""], ["0", ""]) })).toMatchObject({
      percent: "65%",
      method: "equal",
      counted: "3",
      graded: 3,
      pendingShare: null,
    });
    // Without weights, a weight on work still to come means nothing, so it is not shown.
    expect(course({ rows: rows(["80", ""], ["", "20"]) })).toMatchObject({
      method: "equal",
      pendingWeight: "",
      pendingShare: null,
    });
    expect(course({ rows: rows(["9/10", ""], ["50/100", ""]) })).toMatchObject({
      percent: "53.64%",
      method: "points",
      earned: "59",
      counted: "110",
    });
    expect(course({ rows: rows(["9/10", ""], ["50", ""]) })).toMatchObject({
      percent: "70%",
      method: "equal",
    });
  });

  it("says what to fix, row by row or for the whole list", () => {
    expect(courseErrors({ rows: rows(["abc", "20"], ["5/0", "20"], ["201", "20"]) })).toEqual({
      rows: {
        0: "Enter the grade as a percent, such as 92, or as points, such as 45/50.",
        1: "Points possible can't be 0. Enter points earned over points possible, such as 45/50.",
        2: "Enter a grade of at most 200%.",
      },
      fields: { 0: "grade", 1: "grade", 2: "grade" },
      error: null,
    });
    const weights = courseErrors({ rows: rows(["80", "x"], ["80", "1001"]) });
    expect(weights.rows).toEqual({
      0: "Enter the weight as a number, such as 20.",
      1: "Enter a weight of at most 1,000.",
    });
    expect(weights.fields).toEqual({ 0: "weight", 1: "weight" });
    expect(courseErrors({ rows: rows(["80", "50"], ["90", ""]) }).rows).toEqual({
      1: "Enter a weight for this item, or clear every weight to average the grades equally.",
    });
    expect(courseErrors({ rows: rows(["", "50"]) })).toEqual({
      rows: {},
      fields: {},
      error: "Enter at least one grade.",
    });
    expect(courseErrors({ rows: rows(["80", "0"]) }).error).toBe(
      "The weights of the graded work add up to 0. Give at least one of them a weight above 0.",
    );
  });

  it("carries the grade and the weight still to come to the final exam mode", () => {
    const view = course({});
    expect(finalFromCourse(defaultDraft(), view)).toMatchObject({
      mode: "final",
      current: "86.92",
      finalWeight: "35",
      target: "90",
    });
    const equal = course({ rows: rows(["80", ""], ["", ""]) });
    expect(finalFromCourse(defaultDraft(), equal)).toEqual(defaultDraft());
  });
});

describe("the final exam", () => {
  it("opens on the example: 95.72% needed, between 56.5% and 91.5%, a score per letter", () => {
    const view = final({});
    expect(view.needed).toEqual({ value: 95.72, percent: "95.72%", status: "reachable" });
    expect([view.low, view.high]).toEqual(["56.5%", "91.5%"]);
    expect(view.letters.map(({ letter, needed }) => `${letter} ${needed.percent}`)).toEqual([
      "A 95.72%",
      "B 67.15%",
      "C 38.58%",
      "D 10.01%",
    ]);
    const plus = final({ scale: "plusMinus" }).letters;
    expect(
      plus.map(({ letter, needed }) => `${letter} ${needed.percent} ${needed.status}`),
    ).toEqual(["A 104.3% above", "B 75.72% reachable", "C 47.15% reachable", "D 10.01% reachable"]);
  });

  it("marks a score above 100% and a grade already secured", () => {
    expect(final({ target: "100" }).needed).toEqual({
      value: 124.3,
      percent: "124.3%",
      status: "above",
    });
    expect(final({ target: "50" }).needed).toEqual({ value: 0, percent: "0%", status: "secured" });
    expect(final({ current: "50", finalWeight: "100", target: "50" }).needed.percent).toBe("50%");
  });

  it("says what to fix in each field", () => {
    expect(finalErrors({ current: "", finalWeight: "", target: "" })).toEqual({
      current: "Enter your current grade.",
      finalWeight: "Enter the final exam's weight.",
      target: "Enter the grade you want.",
    });
    expect(finalErrors({ current: "a", finalWeight: "x", target: "9/10" })).toEqual({
      current: "Enter the grade as a percent, such as 85.5.",
      finalWeight: "Enter the weight as a percent, such as 25.",
      target: "Enter the grade as a percent, such as 90.",
    });
    expect(finalErrors({ current: "201", finalWeight: "101", target: "250" })).toEqual({
      current: "Enter a grade of at most 200%.",
      finalWeight: "The final can count for at most 100% of the course grade.",
      target: "Enter a grade of at most 200%.",
    });
    expect(finalErrors({ finalWeight: "0" })).toEqual({ finalWeight: "Enter a weight above 0%." });
  });
});

describe("the result as text", () => {
  it("copies the course grade or the score needed", () => {
    expect(resultText(defaultDraft(), "en")).toBe("Course grade: 86.92% (B, 3.0 grade points)");
    expect(resultText(draft({ mode: "final" }), "en")).toBe("Score needed on the final: 95.72%");
    expect(resultText(draft({ rows: rows(["x", ""]) }), "en")).toBeNull();
  });
});

describe("share links", () => {
  it("round-trips every input, empty rows and names included", () => {
    const state = draft({
      mode: "final",
      scale: "plusMinus",
      rows: [
        { name: "Essay & draft", grade: "88", weight: "30" },
        { name: "", grade: "", weight: "" },
        { name: "Lab", grade: "18/20", weight: "" },
      ],
      current: "84.5",
      finalWeight: "40",
      target: "80",
    });
    const hash = codec.encode(toState(state));
    expect(hash).toContain("r=3");
    expect(readFragment(`#${hash}`)).toEqual({ draft: state, invalid: false });
  });

  it("reads a value left out of a link as empty, never as the example", () => {
    const { draft: state } = readFragment("#v=1&r=2&g0=90");
    expect(state.rows).toEqual([
      { name: "", grade: "90", weight: "" },
      { name: "", grade: "", weight: "" },
    ]);
    expect([state.current, state.finalWeight, state.target]).toEqual(["", "", ""]);
    expect([state.mode, state.scale]).toEqual(["course", "tenPoint"]);
  });

  it("flags invalid links and opens with the rows the link has data for", () => {
    expect(readFragment("#v=1&m=exam&s=x&r=2").invalid).toBe(true);
    const noCount = readFragment("#v=1&g2=70");
    expect(noCount.invalid).toBe(true);
    expect(noCount.draft.rows).toHaveLength(3);
    // A count below the last row with data opens every row, and is flagged.
    const short = readFragment("#v=1&r=1&g0=80&g2=70");
    expect(short.invalid).toBe(true);
    expect(short.draft.rows.map((row) => row.grade)).toEqual(["80", "", "70"]);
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
    names: ["Homework", "Quizzes", "Midterm exam", "Final exam"],
    grades: ["95", "45/50", "78", ""],
    weights: ["20", "20", "25", "35"],
    scale: "tenPoint",
    current: "86.92",
    finalWeight: "35",
    target: "90",
    targets: ["100", "50"],
    points: ["9/10", "50/100"],
    extra: ["105", "90", "0"],
    missing: ["105", "90"],
  };

  it("computes every figure the page shows", () => {
    const result = example.compute(inputs) as Record<string, Record<string, unknown>>;
    expect(result["course"]).toEqual({
      percent: "86.92%",
      letter: "B",
      points: "3.0",
      tenLetter: "B",
      tenPoints: "3.0",
      plusLetter: "B",
      plusPoints: "3.0",
      counted: "65",
      pending: "35",
      pendingShare: "35",
      productSum: "5,650",
    });
    expect(result["rows"]).toMatchObject({
      a: { name: "Homework", percent: "95%", weight: "20", product: "1,900" },
      b: { grade: "45/50", percent: "90%", product: "1,800" },
      d: { grade: "not graded yet", percent: "—", weight: "35", product: "—" },
    });
    expect(result["final"]).toMatchObject({
      current: "86.92%",
      weight: "35%",
      target: "90%",
      needed: "95.72%",
      low: "56.5%",
      high: "91.5%",
      tenPoint: { A: "95.72%", D: "10.01%" },
      plusMinus: { A: "104.3%" },
    });
    expect(result["targets"]).toEqual({
      a: { target: "100%", needed: "124.3%", status: "above" },
      b: { target: "50%", needed: "0%", status: "secured" },
    });
    expect(result["points"]).toEqual({
      total: "53.64%",
      earned: "59",
      possible: "110",
      average: "70%",
    });
    expect(result["extra"]).toEqual({ percent: "65%", count: "3" });
    expect(result["missing"]).toEqual({ percent: "97.5%", count: "2" });
    expect(result["scales"]).toMatchObject({
      tenPoint: { A: { range: "90–100", points: "4.0" }, F: { range: "below 60", points: "0.0" } },
      plusMinus: { A: { range: "93–100" }, Am: { letter: "A−", range: "90–92", points: "3.7" } },
    });
  });

  it("opens the page on the same inputs as the example", () => {
    const defaults = defaultDraft();
    expect(defaults.rows.map((row) => row.name)).toEqual(inputs.names);
    expect(defaults.rows.map((row) => row.grade)).toEqual(inputs.grades);
    expect(defaults.rows.map((row) => row.weight)).toEqual(inputs.weights);
    expect([defaults.scale, defaults.current, defaults.finalWeight, defaults.target]).toEqual([
      inputs.scale,
      inputs.current,
      inputs.finalWeight,
      inputs.target,
    ]);
  });

  it("names the input it can't compute", () => {
    expect(() => example.compute({ ...inputs, grades: ["x", "", "", ""] })).toThrow(/rows/);
    expect(() => example.compute({ ...inputs, scale: "uk" })).toThrow(/scale/);
    expect(() => example.compute({ ...inputs, points: ["90", "80"] })).toThrow(/points/);
  });
});
