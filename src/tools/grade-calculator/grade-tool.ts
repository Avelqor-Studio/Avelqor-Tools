// The grade calculator's state: the mode (the course grade from graded work, or the score needed
// on a final exam), the letter scale, the rows of graded work and the final exam's three
// percents; their share-link keys, the checks with their messages, and the results as the island
// and the worked example show them. No DOM, so it is tested in node.
import "../../i18n/grade-calculator";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  type GradeMethod,
  gradeWithFinal,
  letterCutoffs,
  letterFor,
  MAX_GRADE,
  MAX_WEIGHT,
  neededOnFinal,
  type Parsed,
  parseGrade,
  parsePercent,
  parseWeight,
  type Ratio,
  roundRatio,
  SCALE_IDS,
  type ScaleId,
  shareOf,
  weightedGrade,
  whole,
} from "../../lib/school/grades";
import {
  defineUrlState,
  enumField,
  type Fields,
  numberField,
  stringField,
} from "../../lib/url-state";

export const MODES = ["course", "final"] as const;
export type Mode = (typeof MODES)[number];

/** The most rows of graded work the page takes. */
export const MAX_ROWS = 20;
const ROW_INDEXES = Array.from({ length: MAX_ROWS }, (_, index) => index);
/** Longest name, grade and weight or percent, in characters. */
export const MAX_NAME = 40;
export const MAX_GRADE_TEXT = 16;
export const MAX_NUMBER_TEXT = 10;

export interface GradeRowDraft {
  name: string;
  grade: string;
  weight: string;
}

export interface GradeDraft {
  mode: Mode;
  scale: ScaleId;
  rows: GradeRowDraft[];
  /** The final exam: the grade so far, the final's weight and the grade wanted, in percent. */
  current: string;
  finalWeight: string;
  target: string;
}

/**
 * The page opens on its worked example: three pieces of graded work and a final exam still to
 * come, and in the final exam mode that course grade with the final worth the 35 % still to come.
 */
const DEFAULT_ROWS: readonly GradeRowDraft[] = [
  { name: "Homework", grade: "95", weight: "20" },
  { name: "Quizzes", grade: "45/50", weight: "20" },
  { name: "Midterm exam", grade: "78", weight: "25" },
  { name: "Final exam", grade: "", weight: "35" },
];
const DEFAULT_FINAL = { current: "86.92", finalWeight: "35", target: "90" } as const;

export const defaultDraft = (): GradeDraft => ({
  mode: "course",
  scale: "tenPoint",
  rows: DEFAULT_ROWS.map((row) => ({ ...row })),
  ...DEFAULT_FINAL,
});

export const emptyRow = (): GradeRowDraft => ({ name: "", grade: "", weight: "" });

/** State field → fragment key: `n0`…`n19` names, `g0`… grades, `w0`… weights. */
export const STATE_KEYS: Readonly<Record<string, string>> = {
  mode: "m",
  scale: "s",
  rows: "r",
  current: "c",
  finalWeight: "f",
  target: "t",
  ...Object.fromEntries(
    ROW_INDEXES.flatMap((i) => [
      [`name${i}`, `n${i}`],
      [`grade${i}`, `g${i}`],
      [`weight${i}`, `w${i}`],
    ]),
  ),
};

/**
 * A link carries every input that is not empty, and always the number of rows (its default, 0,
 * is no valid count), so an input left out of a link is empty, never the page's example: a later
 * change of the example can't change an old link.
 */
const FIELDS: Fields = {
  mode: enumField(MODES, "course"),
  scale: enumField(SCALE_IDS, "tenPoint"),
  rows: numberField({ min: 0, max: MAX_ROWS, step: 1, default: 0 }),
  current: stringField({ maxLength: MAX_NUMBER_TEXT, default: "" }),
  finalWeight: stringField({ maxLength: MAX_NUMBER_TEXT, default: "" }),
  target: stringField({ maxLength: MAX_NUMBER_TEXT, default: "" }),
  ...Object.fromEntries(
    ROW_INDEXES.flatMap((i) => [
      [`name${i}`, stringField({ maxLength: MAX_NAME, default: "" })],
      [`grade${i}`, stringField({ maxLength: MAX_GRADE_TEXT, default: "" })],
      [`weight${i}`, stringField({ maxLength: MAX_NUMBER_TEXT, default: "" })],
    ]),
  ),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The draft as the codec's flat fields; rows past the count stay empty. */
export function toState(draft: GradeDraft): Record<string, string | number> {
  const state: Record<string, string | number> = {
    mode: draft.mode,
    scale: draft.scale,
    rows: draft.rows.length,
    current: draft.current,
    finalWeight: draft.finalWeight,
    target: draft.target,
  };
  draft.rows.forEach((row, i) => {
    state[`name${i}`] = row.name;
    state[`grade${i}`] = row.grade;
    state[`weight${i}`] = row.weight;
  });
  return state;
}

/** The draft in a shared link; `invalid` when the link held a value that is not allowed. */
export function readFragment(hash: string): { draft: GradeDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  const value = (key: string): string => {
    const text = state[key];
    return typeof text === "string" ? text : "";
  };
  // The page writes a count of 1 to 20; a link without one is not complete. It opens with every
  // row the link has data for, and at least one.
  const count = Number(state["rows"]);
  const filled = ROW_INDEXES.filter((i) =>
    ["name", "grade", "weight"].some((field) => value(`${field}${i}`) !== ""),
  );
  const needed = (filled.at(-1) ?? 0) + 1;
  const rows = Math.max(count, needed, 1);
  return {
    draft: {
      mode: state["mode"] as Mode,
      scale: state["scale"] as ScaleId,
      rows: Array.from({ length: rows }, (_, i) => ({
        name: value(`name${i}`),
        grade: value(`grade${i}`),
        weight: value(`weight${i}`),
      })),
      current: value("current"),
      finalWeight: value("finalWeight"),
      target: value("target"),
    },
    // A count below the last row with data would hide that data: open every row, and say so.
    invalid: issues.length > 0 || count === 0 || count < needed,
  };
}

const latn = { numberingSystem: "latn" } as const;
const percentFormat = (locale: Locale) =>
  new Intl.NumberFormat(locale, { ...latn, style: "percent", maximumFractionDigits: 2 });
const pointsFormat = (locale: Locale) =>
  new Intl.NumberFormat(locale, { ...latn, minimumFractionDigits: 1, maximumFractionDigits: 1 });
const numberFormat = (locale: Locale) =>
  new Intl.NumberFormat(locale, { ...latn, maximumFractionDigits: 2 });

/** A percent as shown: "86.92%", at most 2 decimals. */
export const formatPercent = (value: number, locale: Locale): string =>
  percentFormat(locale).format(value / 100);
/** Grade points as shown: "3.0". */
export const formatPoints = (value: number, locale: Locale): string =>
  pointsFormat(locale).format(value);
/** A weight or a number of points as shown, at most 2 decimals. */
export const formatNumber = (value: number, locale: Locale): string =>
  numberFormat(locale).format(value);

const round = (value: Ratio): number => roundRatio(value, 2, "nearest");

export interface CourseView {
  /** The course grade rounded to 2 decimals, as a number and as shown; its letter is that value's. */
  readonly value: number;
  readonly percent: string;
  readonly letter: string;
  /** Grade points on the 4.0 scale, "3.0". */
  readonly points: string;
  readonly method: GradeMethod;
  /** Σ(weight), Σ(points possible) or the number of graded rows, by method, as shown. */
  readonly counted: string;
  /** Σ(points earned), shown, for the total-points method; empty otherwise. */
  readonly earned: string;
  /** The weight of the rows not graded yet, shown; empty when there is none. */
  readonly pendingWeight: string;
  /** That weight as a share of all the weights, in percent: the final exam mode's weight. */
  readonly pendingShare: number | null;
  readonly graded: number;
}

/** A row's message and the input it is about, which alone is marked invalid. */
interface RowError {
  readonly field: "grade" | "weight";
  readonly message: string;
}

export type CourseOutcome =
  | { readonly ok: true; readonly view: CourseView }
  | {
      readonly ok: false;
      /** Messages by row index, with the input they are about. */
      readonly rows: ReadonlyMap<number, RowError>;
      /** A message for the whole list, when no row is to blame. */
      readonly error: string | null;
    };

const message = (key: string, locale: Locale, values: Record<string, string> = {}): string =>
  t(key as UiKey, values, locale);

/** The course grade from the rows, or the messages that say what to fix. */
export function evaluateCourse(draft: GradeDraft, locale: Locale): CourseOutcome {
  const errors = new Map<number, RowError>();
  const limits = {
    max: formatPercent(MAX_GRADE, locale),
    maxWeight: formatNumber(MAX_WEIGHT, locale),
  };
  const rows = draft.rows.map((row, i) => {
    const grade = parseGrade(row.grade);
    const weight = parseWeight(row.weight);
    if (grade.kind === "error") {
      errors.set(i, {
        field: "grade",
        message: message(`gc.error.grade.${grade.error}`, locale, limits),
      });
    } else if (weight.kind === "error") {
      errors.set(i, {
        field: "weight",
        message: message(`gc.error.weight.${weight.error}`, locale, limits),
      });
    }
    return {
      grade: grade.kind === "ok" ? grade.value : null,
      points: grade.kind === "ok" ? grade.points : null,
      weight: weight.kind === "ok" ? weight.value : null,
    };
  });
  if (errors.size > 0) return { ok: false, rows: errors, error: null };
  const result = weightedGrade(rows);
  if (!result.ok) {
    if (result.error === "missingWeight") {
      const missing = {
        field: "weight",
        message: message("gc.error.missingWeight", locale),
      } as const;
      return { ok: false, rows: new Map(result.rows.map((i) => [i, missing])), error: null };
    }
    return { ok: false, rows: errors, error: message(`gc.error.${result.error}`, locale) };
  }
  const value = round(result.percent);
  const band = letterFor(value, draft.scale);
  // Weights still to come mean something only when the graded work is weighted.
  const pending = result.method === "weighted" && result.pendingWeight.n > 0n;
  return {
    ok: true,
    view: {
      value,
      percent: formatPercent(value, locale),
      letter: band.letter,
      points: formatPoints(band.points, locale),
      method: result.method,
      counted: formatNumber(round(result.counted), locale),
      earned: result.earned ? formatNumber(round(result.earned), locale) : "",
      pendingWeight: pending ? formatNumber(round(result.pendingWeight), locale) : "",
      pendingShare: pending ? round(shareOf(result.pendingWeight, result.counted)) : null,
      graded: result.graded,
    },
  };
}

/** Where a needed score falls: within 0–100 %, above 100 %, or reached even at 0 %. */
type NeededStatus = "reachable" | "above" | "secured";

interface NeededScore {
  /** Rounded up to 2 decimals, so it is always enough; 0 when the grade is secured. */
  readonly value: number;
  readonly percent: string;
  readonly status: NeededStatus;
}

export interface FinalView {
  readonly needed: NeededScore;
  /** The course grade with 0 % and with 100 % on the final. */
  readonly low: string;
  readonly high: string;
  /** The score needed for each plain letter of the scale. */
  readonly letters: readonly { readonly letter: string; readonly needed: NeededScore }[];
}

type FinalField = "current" | "finalWeight" | "target";

export type FinalOutcome =
  | { readonly ok: true; readonly view: FinalView }
  | { readonly ok: false; readonly errors: ReadonlyMap<FinalField, string> };

function neededScore(value: Ratio, locale: Locale): NeededScore {
  const up = roundRatio(value, 2, "up");
  if (up <= 0) return { value: 0, percent: formatPercent(0, locale), status: "secured" };
  return {
    value: up,
    percent: formatPercent(up, locale),
    status: up > 100 ? "above" : "reachable",
  };
}

/** The score needed on the final, or the messages that say what to fix. */
export function evaluateFinal(draft: GradeDraft, locale: Locale): FinalOutcome {
  const limits = { max: formatPercent(MAX_GRADE, locale) };
  const errors = new Map<FinalField, string>();
  const read = (field: FinalField, parsed: Parsed<string>): Ratio | null => {
    if (parsed.kind === "ok") return parsed.value;
    const reason = parsed.kind === "empty" ? "empty" : parsed.error;
    errors.set(field, message(`gc.error.${field}.${reason}`, locale, limits));
    return null;
  };
  const current = read("current", parsePercent(draft.current));
  const weight = read("finalWeight", parsePercent(draft.finalWeight, true));
  const target = read("target", parsePercent(draft.target));
  if (!current || !weight || !target) return { ok: false, errors };
  return {
    ok: true,
    view: {
      needed: neededScore(neededOnFinal(current, weight, target), locale),
      low: formatPercent(round(gradeWithFinal(current, weight, whole(0))), locale),
      high: formatPercent(round(gradeWithFinal(current, weight, whole(100))), locale),
      letters: letterCutoffs(draft.scale).map((band) => ({
        letter: band.letter,
        needed: neededScore(neededOnFinal(current, weight, whole(band.min)), locale),
      })),
    },
  };
}

/**
 * The final exam mode from a course grade with weighted work still to come: the grade so far as
 * the current grade, the share still to come as the final's weight; the grade wanted is kept.
 */
export function finalFromCourse(draft: GradeDraft, view: CourseView): GradeDraft {
  if (view.pendingShare === null) return draft;
  return {
    ...draft,
    mode: "final",
    current: String(view.value),
    finalWeight: String(view.pendingShare),
  };
}

/** The result as plain text for Copy result. */
export function resultText(draft: GradeDraft, locale: Locale): string | null {
  if (draft.mode === "course") {
    const outcome = evaluateCourse(draft, locale);
    if (!outcome.ok) return null;
    const { percent, letter, points } = outcome.view;
    return message("gc.copy.course", locale, { percent, letter, points });
  }
  const outcome = evaluateFinal(draft, locale);
  if (!outcome.ok) return null;
  return message("gc.copy.final", locale, { percent: outcome.view.needed.percent });
}
