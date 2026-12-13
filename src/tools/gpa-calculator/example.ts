import { t, type UiKey } from "../../i18n";
import {
  type CourseLevel,
  GPA_SCALE_IDS,
  GPA_SCALES,
  type GpaScaleId,
  LEVEL_BONUS,
  LEVELS,
  MAX_PRIOR_CREDITS,
  multiply,
  parseCredits,
  parseGpa,
  pointsRatio,
  type Ratio,
  roundRatio,
} from "../../lib/school/grades";
import type { ExampleInputs, ToolExample } from "../types";
import {
  defaultDraft,
  evaluate,
  formatCredits,
  formatGpa,
  formatPoints,
  type GpaDraft,
  type GpaView,
  rowPoints,
} from "./gpa-tool";

// The worked example: the build runs the frontmatter `example` through the same code as the
// island, so no figure on the page is typed by hand. Inputs: `names`, `grades` and `credits` (one
// entry per course of a college term) on `scale`; `priorGpa` and `priorCredits` (the GPA so far);
// `hsNames`, `hsGrades`, `hsCredits` and `hsLevels` (a high school term) on `hsScale`. Results:
// `result.term.*` the college term, with `equalGpa` the same grades counted equally;
// `result.rows.<a…>.*` each course with its grade points and quality points;
// `result.cumulative.*` the term added to the GPA so far; `result.hs.*` the high school term,
// unweighted and weighted, with `result.hs.rows.<a…>.*`; `result.scales.<scale>.<letter>.*` the
// letter tables, keys `Ap`, `A`, `Am`, `Bp` … for A+, A, A−, B+; `result.bonus.*` the level
// bonuses. Input the page can't compute throws, naming the key. Build time only.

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

const scaleOf = (inputs: ExampleInputs, key: string): GpaScaleId => {
  const value = text(inputs, key);
  if (!(GPA_SCALE_IDS as readonly string[]).includes(value)) {
    throw new Error(`example input "${key}" must be one of ${GPA_SCALE_IDS.join(", ")}`);
  }
  return value as GpaScaleId;
};

/** A list entry's key: placeholder paths hold letters only, so 0 → a, 1 → b. */
const entryKey = (index: number): string => String.fromCharCode(97 + index);

/** A letter's key: A+ → Ap, A− → Am. */
const letterKey = (letter: string): string => letter.replace("+", "p").replace("−", "m");

function view(draft: GpaDraft, key: string): GpaView {
  const outcome = evaluate(draft, "en");
  if (!outcome.ok) {
    const reasons = [
      outcome.error,
      ...[...outcome.rows.values()].map((row) => row.message),
      ...outcome.prior.values(),
    ].filter(Boolean);
    throw new Error(`example "${key}" is not one the page can compute: ${reasons.join(" ")}`);
  }
  return outcome.view;
}

/** A parsed number, or a throw naming its input. */
function number(parsed: { kind: string; value?: Ratio }, key: string): Ratio {
  if (parsed.kind !== "ok" || !parsed.value) throw new Error(`example input "${key}" is not valid`);
  return parsed.value;
}

/** Same-length lists, or a throw naming them. */
function sameLength(inputs: ExampleInputs, keys: readonly string[]): string[][] {
  const lists = keys.map((key) => list(inputs, key));
  if (lists.some((l) => l.length !== lists[0]?.length)) {
    throw new Error(`example inputs ${keys.join(", ")} must be the same length`);
  }
  return lists;
}

export const example: ToolExample = {
  compute: (inputs: ExampleInputs) => {
    const [names = [], grades = [], credits = []] = sameLength(inputs, [
      "names",
      "grades",
      "credits",
    ]);
    const scale = scaleOf(inputs, "scale");
    const term: GpaDraft = {
      ...defaultDraft(),
      scale,
      levels: false,
      rows: names.map((name, i) => ({
        name,
        grade: grades[i] ?? "",
        credits: credits[i] ?? "",
        level: "regular",
      })),
    };
    const college = view(term, "names");
    const equal = view(
      { ...term, rows: term.rows.map((row) => ({ ...row, credits: "" })) },
      "grades",
    );
    const rows = Object.fromEntries(
      term.rows.map((row, i) => {
        const points = rowPoints(row, scale, false);
        if (points === null) throw new Error(`example input "grades" entry ${i} is not a letter`);
        const hours = number(parseCredits(row.credits), "credits");
        return [
          entryKey(i),
          {
            name: row.name,
            grade: row.grade,
            credits: row.credits,
            points: formatPoints(points, "en"),
            quality: formatGpa(
              roundRatio(multiply(pointsRatio(points), hours), 2, "nearest"),
              "en",
            ),
          },
        ];
      }),
    );

    const priorGpa = text(inputs, "priorGpa");
    const priorCredits = text(inputs, "priorCredits");
    const withPrior = view({ ...term, priorGpa, priorCredits }, "priorGpa");
    if (!withPrior.cumulative) throw new Error('example input "priorGpa" gives no cumulative GPA');
    const priorProduct = multiply(
      number(parseGpa(priorGpa), "priorGpa"),
      number(parseCredits(priorCredits, MAX_PRIOR_CREDITS), "priorCredits"),
    );
    const priorQuality = roundRatio(priorProduct, 2, "nearest");

    const [hsNames = [], hsGrades = [], hsCredits = [], hsLevels = []] = sameLength(inputs, [
      "hsNames",
      "hsGrades",
      "hsCredits",
      "hsLevels",
    ]);
    const hsScale = scaleOf(inputs, "hsScale");
    const levelOf = (value: string): CourseLevel => {
      if (!(LEVELS as readonly string[]).includes(value)) {
        throw new Error(`example input "hsLevels" must hold ${LEVELS.join(", ")}`);
      }
      return value as CourseLevel;
    };
    const hsTerm: GpaDraft = {
      ...defaultDraft(),
      scale: hsScale,
      levels: true,
      rows: hsNames.map((name, i) => ({
        name,
        grade: hsGrades[i] ?? "",
        credits: hsCredits[i] ?? "",
        level: levelOf(hsLevels[i] ?? ""),
      })),
    };
    const hs = view(hsTerm, "hsNames");
    if (!hs.weighted) throw new Error('example input "hsLevels" needs a level above regular');
    const hsRows = Object.fromEntries(
      hsTerm.rows.map((row, i) => [
        entryKey(i),
        {
          name: row.name,
          grade: row.grade,
          level: t(`gpa.level.${row.level}` as UiKey, {}, "en"),
          points: formatPoints(rowPoints(row, hsScale, false) ?? 0, "en"),
          weighted: formatPoints(rowPoints(row, hsScale, true) ?? 0, "en"),
        },
      ]),
    );

    const scales = Object.fromEntries(
      GPA_SCALE_IDS.map((id) => [
        id,
        Object.fromEntries(
          GPA_SCALES[id].map((entry) => [
            letterKey(entry.letter),
            { letter: entry.letter, points: formatPoints(entry.points, "en") },
          ]),
        ),
      ]),
    );

    return {
      term: {
        courses: String(college.courses),
        credits: college.unweighted.counted,
        qualityPoints: college.unweighted.qualityPoints,
        gpa: college.unweighted.gpa,
        equalGpa: equal.unweighted.gpa,
        equalSum: equal.unweighted.qualityPoints,
        equalCount: equal.unweighted.counted,
      },
      rows,
      cumulative: {
        priorGpa: formatGpa(Number(priorGpa), "en"),
        priorCredits: formatCredits(Number(priorCredits), "en"),
        priorQuality: formatGpa(priorQuality, "en"),
        totalQuality: withPrior.cumulative.qualityPoints,
        totalCredits: withPrior.cumulative.counted,
        gpa: withPrior.cumulative.gpa,
      },
      hs: {
        rows: hsRows,
        count: String(hs.courses),
        gpa: hs.unweighted.gpa,
        sum: hs.unweighted.qualityPoints,
        weighted: hs.weighted.gpa,
        weightedSum: hs.weighted.qualityPoints,
        credits: hs.unweighted.counted,
      },
      scales,
      bonus: {
        honors: formatPoints(LEVEL_BONUS.honors, "en"),
        advanced: formatPoints(LEVEL_BONUS.advanced, "en"),
        apA: formatPoints(4 + LEVEL_BONUS.advanced, "en"),
        honorsA: formatPoints(4 + LEVEL_BONUS.honors, "en"),
      },
    };
  },
};
