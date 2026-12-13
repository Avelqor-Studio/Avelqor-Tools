// The GPA calculator's state: the letter scale, whether course levels count (a weighted GPA), the
// rows of courses with a letter grade, credits and level, and the optional GPA so far with its
// credits; their share-link keys, the checks with their messages, and the results as the island
// and the worked example show them. No DOM, so it is tested in node.
import "../../i18n/gpa-calculator";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  baseLetter,
  type CourseLevel,
  GPA_SCALE_IDS,
  GPA_SCALES,
  type GpaScaleId,
  type GradeRow,
  gradePointsFor,
  LEVELS,
  MAX_CREDITS,
  MAX_GPA,
  MAX_PRIOR_CREDITS,
  multiply,
  normalizeLetter,
  type Parsed,
  parseCredits,
  parseGpa,
  pointsRatio,
  type Ratio,
  roundRatio,
  weightedGrade,
  weightedPoints,
} from "../../lib/school/grades";
import {
  booleanField,
  defineUrlState,
  enumField,
  type Fields,
  numberField,
  stringField,
} from "../../lib/url-state";

/** The most courses the page takes. */
export const MAX_ROWS = 20;
const ROW_INDEXES = Array.from({ length: MAX_ROWS }, (_, index) => index);
/** Longest course name, letter and number, in characters. */
export const MAX_NAME = 40;
const MAX_LETTER = 2;
export const MAX_NUMBER_TEXT = 8;

export interface GpaRowDraft {
  name: string;
  /** A letter of the chosen scale, or empty for a course without a grade yet. */
  grade: string;
  credits: string;
  level: CourseLevel;
}

export interface GpaDraft {
  scale: GpaScaleId;
  /** Whether the Level column shows and counts: honors and AP classes for a weighted GPA. */
  levels: boolean;
  rows: GpaRowDraft[];
  /** The GPA so far and the credits it stands for, for a cumulative GPA; both or neither. */
  priorGpa: string;
  priorCredits: string;
}

/** The page opens on its worked example: one college term of five courses, 15 credits. */
const DEFAULT_ROWS: readonly GpaRowDraft[] = [
  { name: "English Composition", grade: "B+", credits: "3", level: "regular" },
  { name: "Calculus I", grade: "A−", credits: "4", level: "regular" },
  { name: "General Chemistry I", grade: "B", credits: "4", level: "regular" },
  { name: "Chemistry Lab", grade: "A", credits: "1", level: "regular" },
  { name: "Intro to Psychology", grade: "C+", credits: "3", level: "regular" },
];

export const defaultDraft = (): GpaDraft => ({
  scale: "plusMinus",
  levels: false,
  rows: DEFAULT_ROWS.map((row) => ({ ...row })),
  priorGpa: "",
  priorCredits: "",
});

export const emptyRow = (): GpaRowDraft => ({
  name: "",
  grade: "",
  credits: "",
  level: "regular",
});

/** State field → fragment key: `n0`…`n19` names, `g0`… grades, `c0`… credits, `l0`… levels. */
export const STATE_KEYS: Readonly<Record<string, string>> = {
  scale: "s",
  levels: "h",
  rows: "r",
  priorGpa: "p",
  priorCredits: "q",
  ...Object.fromEntries(
    ROW_INDEXES.flatMap((i) => [
      [`name${i}`, `n${i}`],
      [`grade${i}`, `g${i}`],
      [`credits${i}`, `c${i}`],
      [`level${i}`, `l${i}`],
    ]),
  ),
};

/**
 * A link carries every input that is not empty, and always the number of rows (its default, 0,
 * is no valid count), so an input left out of a link is empty, never the page's example: a later
 * change of the example can't change an old link.
 */
const FIELDS: Fields = {
  scale: enumField(GPA_SCALE_IDS, "plusMinus"),
  levels: booleanField(false),
  rows: numberField({ min: 0, max: MAX_ROWS, step: 1, default: 0 }),
  priorGpa: stringField({ maxLength: MAX_NUMBER_TEXT, default: "" }),
  priorCredits: stringField({ maxLength: MAX_NUMBER_TEXT, default: "" }),
  ...Object.fromEntries(
    ROW_INDEXES.flatMap((i) => [
      [`name${i}`, stringField({ maxLength: MAX_NAME, default: "" })],
      [`grade${i}`, stringField({ maxLength: MAX_LETTER, default: "" })],
      [`credits${i}`, stringField({ maxLength: MAX_NUMBER_TEXT, default: "" })],
      [`level${i}`, enumField(LEVELS, "regular")],
    ]),
  ),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** The draft as the codec's flat fields; rows past the count stay empty. */
export function toState(draft: GpaDraft): Record<string, string | number | boolean> {
  const state: Record<string, string | number | boolean> = {
    scale: draft.scale,
    levels: draft.levels,
    rows: draft.rows.length,
    priorGpa: draft.priorGpa,
    priorCredits: draft.priorCredits,
  };
  draft.rows.forEach((row, i) => {
    state[`name${i}`] = row.name;
    state[`grade${i}`] = row.grade;
    state[`credits${i}`] = row.credits;
    state[`level${i}`] = row.level;
  });
  return state;
}

/** The draft in a shared link; `invalid` when the link held a value that is not allowed. */
export function readFragment(hash: string): { draft: GpaDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  const value = (key: string): string => {
    const text = state[key];
    return typeof text === "string" ? text : "";
  };
  const scale = state["scale"] as GpaScaleId;
  // The page writes a count of 1 to 20; a link without one is not complete. It opens with every
  // row the link has data for, and at least one.
  const count = Number(state["rows"]);
  const filled = ROW_INDEXES.filter(
    (i) =>
      ["name", "grade", "credits"].some((field) => value(`${field}${i}`) !== "") ||
      state[`level${i}`] !== "regular",
  );
  const needed = (filled.at(-1) ?? 0) + 1;
  const length = Math.max(count, needed, 1);
  // A letter that is not on the link's scale can't be shown: it is left empty and flagged.
  let unknownLetter = false;
  const rows = Array.from({ length }, (_, i): GpaRowDraft => {
    const typed = value(`grade${i}`);
    const letter = typed === "" ? "" : normalizeLetter(typed);
    const known = letter === "" || gradePointsFor(letter, scale) !== null;
    if (!known) unknownLetter = true;
    return {
      name: value(`name${i}`),
      grade: known ? letter : "",
      credits: value(`credits${i}`),
      level: state[`level${i}`] as CourseLevel,
    };
  });
  return {
    draft: {
      scale,
      levels: state["levels"] === true,
      rows,
      priorGpa: value("priorGpa"),
      priorCredits: value("priorCredits"),
    },
    // A count below the last row with data would hide that data: open every row, and say so.
    invalid: issues.length > 0 || count === 0 || count < needed || unknownLetter,
  };
}

/**
 * The draft on another scale. On the scale of whole letters a plus or minus is dropped (B+ → B),
 * as a school without them records the grade; every whole letter is on the plus/minus scale.
 */
export function withScale(draft: GpaDraft, scale: GpaScaleId): GpaDraft {
  return {
    ...draft,
    scale,
    rows: draft.rows.map((row) => {
      if (row.grade === "" || gradePointsFor(row.grade, scale) !== null) return row;
      return { ...row, grade: baseLetter(row.grade) };
    }),
  };
}

const latn = { numberingSystem: "latn" } as const;
const gpaFormat = (locale: Locale) =>
  new Intl.NumberFormat(locale, { ...latn, minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pointsFormat = (locale: Locale) =>
  new Intl.NumberFormat(locale, { ...latn, minimumFractionDigits: 1, maximumFractionDigits: 2 });
const numberFormat = (locale: Locale) =>
  new Intl.NumberFormat(locale, { ...latn, maximumFractionDigits: 3 });

/** A GPA or a sum of quality points as shown: always 2 decimals, "3.17", "47.60". */
export const formatGpa = (value: number, locale: Locale): string => gpaFormat(locale).format(value);
/** Grade points as shown: "4.0", "3.7", "4.5". */
export const formatPoints = (value: number, locale: Locale): string =>
  pointsFormat(locale).format(value);
/** Credits as shown, up to 3 decimals: "15", "0.5". */
export const formatCredits = (value: number, locale: Locale): string =>
  numberFormat(locale).format(value);

const round = (value: Ratio): number => roundRatio(value, 2, "nearest");
const exact = (value: Ratio): number => roundRatio(value, 3, "nearest");

/** One GPA as shown: the GPA, the quality points and the credits (or courses) it divides by. */
interface GpaFigures {
  readonly value: number;
  readonly gpa: string;
  /** Σ(points × credits), shown; the sum of the points when every course counts the same. */
  readonly qualityPoints: string;
  /** Σ credits, or the number of courses when every course counts the same, shown. */
  readonly counted: string;
}

export interface GpaView {
  /** `weighted`: credits as weights. `equal`: no credits, every course counts the same. */
  readonly method: "weighted" | "equal";
  readonly courses: number;
  readonly unweighted: GpaFigures;
  /** With a level other than Regular on a graded course (and levels on); null otherwise. */
  readonly weighted: GpaFigures | null;
  /** With a GPA so far: this term added to it, weighted when `weighted` is shown. */
  readonly cumulative: (GpaFigures & { readonly kind: "weighted" | "unweighted" }) | null;
}

type PriorField = "priorGpa" | "priorCredits";

/** A row's message and the input it is about, which alone is marked invalid. */
interface RowError {
  readonly field: "credits";
  readonly message: string;
}

export type GpaOutcome =
  | { readonly ok: true; readonly view: GpaView }
  | {
      readonly ok: false;
      /** Messages by row index. */
      readonly rows: ReadonlyMap<number, RowError>;
      readonly prior: ReadonlyMap<PriorField, string>;
      /** A message for the whole list, when no row is to blame. */
      readonly error: string | null;
    };

const message = (key: string, locale: Locale, values: Record<string, string> = {}): string =>
  t(key as UiKey, values, locale);

function figures(rows: readonly GradeRow[], locale: Locale): GpaFigures | null {
  const result = weightedGrade(rows);
  if (!result.ok) return null;
  const value = round(result.percent);
  return {
    value,
    gpa: formatGpa(value, locale),
    qualityPoints: formatGpa(round(multiply(result.percent, result.counted)), locale),
    counted: formatCredits(exact(result.counted), locale),
  };
}

/** The GPA from the rows, or the messages that say what to fix. */
export function evaluate(draft: GpaDraft, locale: Locale): GpaOutcome {
  const rowErrors = new Map<number, RowError>();
  const prior = new Map<PriorField, string>();
  const limits = {
    maxCredits: formatCredits(MAX_CREDITS, locale),
    maxPrior: formatCredits(MAX_PRIOR_CREDITS, locale),
    maxGpa: formatGpa(MAX_GPA, locale),
  };
  const parsed = draft.rows.map((row, i) => {
    const credits = parseCredits(row.credits);
    if (credits.kind === "error") {
      rowErrors.set(i, {
        field: "credits",
        message: message(`gpa.error.credits.${credits.error}`, locale, limits),
      });
    }
    const points = row.grade === "" ? null : gradePointsFor(row.grade, draft.scale);
    return {
      points,
      level: draft.levels ? row.level : ("regular" as const),
      credits: credits.kind === "ok" ? credits.value : null,
    };
  });

  const read = (field: PriorField, result: Parsed<string>): Ratio | null => {
    if (result.kind === "ok") return result.value;
    if (result.kind === "error") {
      prior.set(field, message(`gpa.error.${field}.${result.error}`, locale, limits));
    }
    return null;
  };
  const priorGpa = read("priorGpa", parseGpa(draft.priorGpa));
  const priorCreditsParsed = parseCredits(draft.priorCredits, MAX_PRIOR_CREDITS);
  let priorCredits = read("priorCredits", priorCreditsParsed);
  if (priorCredits && priorCredits.n === 0n) {
    prior.set("priorCredits", message("gpa.error.priorCredits.zero", locale));
    priorCredits = null;
  }
  const gpaTyped = draft.priorGpa.trim() !== "";
  const creditsTyped = draft.priorCredits.trim() !== "";
  if (creditsTyped && !gpaTyped) prior.set("priorGpa", message("gpa.error.priorGpa.empty", locale));
  if (gpaTyped && !creditsTyped) {
    prior.set("priorCredits", message("gpa.error.priorCredits.empty", locale));
  }
  if (rowErrors.size > 0 || prior.size > 0) {
    return { ok: false, rows: rowErrors, prior, error: null };
  }

  const plain: GradeRow[] = parsed.map((row) => ({
    grade: row.points === null ? null : pointsRatio(row.points),
    weight: row.credits,
  }));
  const result = weightedGrade(plain);
  if (!result.ok) {
    if (result.error === "missingWeight") {
      const missing = {
        field: "credits",
        message: message("gpa.error.missingCredits", locale),
      } as const;
      return {
        ok: false,
        rows: new Map(result.rows.map((i) => [i, missing])),
        prior,
        error: null,
      };
    }
    return {
      ok: false,
      rows: rowErrors,
      prior,
      error: message(`gpa.error.${result.error}`, locale),
    };
  }
  const method = result.method === "equal" ? "equal" : "weighted";
  const graded = parsed.filter((row) => row.points !== null);
  const withLevels: GradeRow[] = parsed.map((row) => ({
    grade: row.points === null ? null : weightedPoints(row.points, row.level),
    weight: row.credits,
  }));
  const hasLevel = graded.some((row) => row.level !== "regular");

  let cumulative: GpaView["cumulative"] = null;
  if (priorGpa && priorCredits) {
    if (method === "equal") {
      prior.set("priorCredits", message("gpa.error.priorCredits.noCredits", locale));
      return { ok: false, rows: rowErrors, prior, error: null };
    }
    const priorRow: GradeRow = { grade: priorGpa, weight: priorCredits };
    const rows = [...(hasLevel ? withLevels : plain), priorRow];
    const f = figures(rows, locale);
    if (f) cumulative = { ...f, kind: hasLevel ? "weighted" : "unweighted" };
  }
  const unweighted = figures(plain, locale);
  const weighted = hasLevel ? figures(withLevels, locale) : null;
  if (!unweighted) throw new Error("a GPA with grades has figures");
  return {
    ok: true,
    view: {
      method,
      courses: result.graded,
      unweighted,
      weighted,
      cumulative,
    },
  };
}

/** The grade points one row adds, as shown in the worked example: "3.3", "4.5", or "—". */
export function rowPoints(row: GpaRowDraft, scale: GpaScaleId, levels: boolean): number | null {
  const points = row.grade === "" ? null : gradePointsFor(row.grade, scale);
  if (points === null) return null;
  return round(weightedPoints(points, levels ? row.level : "regular"));
}

/** The letters a row can take on a scale, highest first. */
export const lettersOf = (scale: GpaScaleId): readonly string[] =>
  GPA_SCALES[scale].map((entry) => entry.letter);

/** The result as plain text for Copy result. */
export function resultText(draft: GpaDraft, locale: Locale): string | null {
  const outcome = evaluate(draft, locale);
  if (!outcome.ok) return null;
  const { unweighted, weighted, cumulative, method } = outcome.view;
  const parts = [
    message(method === "equal" ? "gpa.copy.equal" : "gpa.copy.gpa", locale, {
      gpa: unweighted.gpa,
      counted: unweighted.counted,
    }),
  ];
  if (weighted) parts.push(message("gpa.copy.weighted", locale, { gpa: weighted.gpa }));
  if (cumulative) {
    parts.push(message(`gpa.copy.cumulative.${cumulative.kind}`, locale, { gpa: cumulative.gpa }));
  }
  return parts.join("; ");
}
