import {
  add,
  type LetterBand,
  letterFor,
  multiply,
  parseGrade,
  parseWeight,
  type Ratio,
  roundRatio,
  SCALE_IDS,
  SCALES,
  type ScaleId,
  weightedGrade,
  whole,
} from "../../lib/school/grades";
import type { ExampleInputs, ToolExample } from "../types";
import {
  defaultDraft,
  evaluateCourse,
  evaluateFinal,
  formatNumber,
  formatPercent,
  formatPoints,
  type GradeDraft,
} from "./grade-tool";

// The worked example: the build runs the frontmatter `example` through the same code as the
// island, so no figure on the page is typed by hand. Inputs: `names`, `grades` and `weights` (one
// entry per row of graded work), `scale`, the final exam's `current`, `finalWeight` and `target`,
// `targets` (more grades wanted with the same final), `points` (grades in points, no weights),
// `extra` (grades in percent with a zero, no weights) and `missing` (the same without the zero).
// Results: `result.course.*` the course grade; `result.rows.<a…>.*` each row with its grade times
// its weight; `result.final.*` the score needed on the final, with `result.final.<scale>.<A…D>`
// the score for each letter; `result.targets.<a…>.*`; `result.points.*` total points against the
// plain average of the same grades; `result.extra.*` and `result.missing.*`; `result.scales.<scale>.<band>.*` the letter
// scales, band keys `A`, `Am`, `Bp` … for A, A−, B+. Input the page can't compute throws, naming
// the key. Build time only.

const text = (inputs: ExampleInputs, key: string): string => {
  const value = inputs[key];
  if (typeof value !== "string") throw new Error(`example input "${key}" must be a string`);
  return value;
};

const list = (inputs: ExampleInputs, key: string): string[] => {
  const value = inputs[key];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`example input "${key}" must be a list of strings`);
  }
  return value as string[];
};

/** A list entry's key: placeholder paths hold letters only, so 0 → a, 1 → b. */
const entryKey = (index: number): string => String.fromCharCode(97 + index);

/** A band's key: A− → Am, B+ → Bp. */
const bandKey = (letter: string): string => letter.replace("+", "p").replace("−", "m");

/** A scale as rows: each band's letter, its whole-percent range ("93–100") and its points. */
function scaleTable(scale: ScaleId): Record<string, Record<string, string>> {
  const bands: readonly LetterBand[] = SCALES[scale];
  return Object.fromEntries(
    bands.map((band, i) => {
      const above = bands[i - 1];
      const range =
        band.min === 0 ? `below ${above?.min ?? 0}` : `${band.min}–${above ? above.min - 1 : 100}`;
      const row = { letter: band.letter, range, points: formatPoints(band.points, "en") };
      return [bandKey(band.letter), row];
    }),
  );
}

/** The course grade of rows without weights, as the page shows it. */
function unweighted(grades: readonly string[], key: string) {
  const draft: GradeDraft = {
    ...defaultDraft(),
    rows: grades.map((grade) => ({ name: "", grade, weight: "" })),
  };
  const outcome = evaluateCourse(draft, "en");
  if (!outcome.ok) throw new Error(`example input "${key}" is not a list of grades`);
  return outcome.view;
}

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const names = list(inputs, "names");
    const grades = list(inputs, "grades");
    const weights = list(inputs, "weights");
    if (names.length !== grades.length || names.length !== weights.length) {
      throw new Error('example inputs "names", "grades" and "weights" must be the same length');
    }
    const scale = text(inputs, "scale");
    if (!(SCALE_IDS as readonly string[]).includes(scale)) {
      throw new Error(`example input "scale" must be one of ${SCALE_IDS.join(", ")}`);
    }
    const draft: GradeDraft = {
      ...defaultDraft(),
      scale: scale as ScaleId,
      rows: names.map((name, i) => ({ name, grade: grades[i] ?? "", weight: weights[i] ?? "" })),
      current: text(inputs, "current"),
      finalWeight: text(inputs, "finalWeight"),
      target: text(inputs, "target"),
    };

    const course = evaluateCourse(draft, "en");
    if (!course.ok) {
      const reason = course.error ?? [...course.rows.values()].map((row) => row.message).join(" ");
      throw new Error(`example rows are not ones the page can compute: ${reason}`);
    }
    const rows = Object.fromEntries(
      draft.rows.map((row, i) => {
        const grade = parseGrade(row.grade);
        const weight = parseWeight(row.weight);
        const percent = grade.kind === "ok" ? roundRatio(grade.value, 2, "nearest") : null;
        const product =
          grade.kind === "ok" && weight.kind === "ok"
            ? formatNumber(roundRatio(multiply(grade.value, weight.value), 2, "nearest"), "en")
            : "—";
        return [
          entryKey(i),
          {
            name: row.name,
            grade: row.grade === "" ? "not graded yet" : row.grade,
            percent: percent === null ? "—" : formatPercent(percent, "en"),
            weight: weight.kind === "ok" ? row.weight : "—",
            product,
          },
        ];
      }),
    );
    const products = draft.rows.map((row) => {
      const grade = parseGrade(row.grade);
      const weight = parseWeight(row.weight);
      return grade.kind === "ok" && weight.kind === "ok"
        ? multiply(grade.value, weight.value)
        : null;
    });
    const productSum = products.reduce<Ratio>((total, p) => (p ? add(total, p) : total), whole(0));

    const final = evaluateFinal(draft, "en");
    if (!final.ok) {
      throw new Error(`example final exam inputs are not valid: ${[...final.errors.values()]}`);
    }
    const letters = (id: ScaleId) => {
      const outcome = evaluateFinal({ ...draft, scale: id }, "en");
      if (!outcome.ok) throw new Error("example final exam inputs are not valid");
      return Object.fromEntries(
        outcome.view.letters.map(({ letter, needed }) => [letter, needed.percent]),
      );
    };
    const targets = Object.fromEntries(
      list(inputs, "targets").map((target, i) => {
        const outcome = evaluateFinal({ ...draft, target }, "en");
        if (!outcome.ok) throw new Error(`example input "targets" entry ${i} is not valid`);
        const { needed } = outcome.view;
        return [
          entryKey(i),
          {
            target: formatPercent(Number(target), "en"),
            needed: needed.percent,
            status: needed.status,
          },
        ];
      }),
    );

    const pointGrades = list(inputs, "points");
    const total = unweighted(pointGrades, "points");
    if (total.method !== "points") throw new Error('example input "points" must all be points');
    // The same grades as percents, averaged: what a plain average would give instead.
    const percents = pointGrades.map((grade) => {
      const parsed = parseGrade(grade);
      if (parsed.kind !== "ok") throw new Error(`example input "points" has "${grade}"`);
      return { grade: parsed.value, weight: null };
    });
    const average = weightedGrade(percents);
    if (!average.ok) throw new Error('example input "points" has no grades');
    const extra = unweighted(list(inputs, "extra"), "extra");
    const missing = unweighted(list(inputs, "missing"), "missing");

    const ten = letterFor(course.view.value, "tenPoint");
    const plus = letterFor(course.view.value, "plusMinus");
    return {
      course: {
        percent: course.view.percent,
        letter: course.view.letter,
        points: course.view.points,
        tenLetter: ten.letter,
        tenPoints: formatPoints(ten.points, "en"),
        plusLetter: plus.letter,
        plusPoints: formatPoints(plus.points, "en"),
        counted: course.view.counted,
        pending: course.view.pendingWeight,
        pendingShare:
          course.view.pendingShare === null ? "—" : formatNumber(course.view.pendingShare, "en"),
        productSum: formatNumber(roundRatio(productSum, 2, "nearest"), "en"),
      },
      rows,
      final: {
        current: formatPercent(Number(draft.current), "en"),
        weight: formatPercent(Number(draft.finalWeight), "en"),
        target: formatPercent(Number(draft.target), "en"),
        needed: final.view.needed.percent,
        status: final.view.needed.status,
        low: final.view.low,
        high: final.view.high,
        ...Object.fromEntries(SCALE_IDS.map((id) => [id, letters(id)])),
      },
      targets,
      points: {
        total: total.percent,
        earned: total.earned,
        possible: total.counted,
        average: formatPercent(roundRatio(average.percent, 2, "nearest"), "en"),
      },
      extra: { percent: extra.percent, count: String(extra.graded) },
      missing: { percent: missing.percent, count: String(missing.graded) },
      scales: Object.fromEntries(SCALE_IDS.map((id) => [id, scaleTable(id)])),
    };
  },
};
