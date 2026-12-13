// Course grades: a grade read as a percent or as points earned out of points possible, the
// weighted average of graded work, the score needed on a final exam, the letter and 4.0-scale
// grade points for a percent on a published letter scale, and the grade points of letters on GPA
// scales with the weighted-GPA bonus for honors and accelerated courses. Grades, weights and
// credits are read from their digits and kept as exact fractions (BigInt numerator and
// denominator), so a result that lies on a letter cutoff or on a rounding boundary is rounded the
// same way a person working it out by hand would round it; floating-point sums never decide a
// letter.

/** An exact fraction `n / d`, with `d > 0`. */
export interface Ratio {
  readonly n: bigint;
  readonly d: bigint;
}

const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
};

function ratio(n: bigint, d: bigint): Ratio {
  if (d === 0n) throw new RangeError("division by zero");
  const sign = d < 0n ? -1n : 1n;
  const g = gcd(n, d) || 1n;
  return { n: (sign * n) / g, d: (sign * d) / g };
}

/** A whole number as a fraction. */
export const whole = (value: number): Ratio => ratio(BigInt(value), 1n);

const ZERO = whole(0);
const ONE = whole(1);
const HUNDRED = whole(100);

export const add = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.d + b.n * a.d, a.d * b.d);
const subtract = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.d - b.n * a.d, a.d * b.d);
export const multiply = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.n, a.d * b.d);
const divide = (a: Ratio, b: Ratio): Ratio => ratio(a.n * b.d, a.d * b.n);
/** −1, 0 or 1 as `a` is below, equal to or above `b`. */
export const compare = (a: Ratio, b: Ratio): number => {
  const diff = a.n * b.d - b.n * a.d;
  return diff < 0n ? -1 : diff > 0n ? 1 : 0;
};
const sum = (values: readonly Ratio[]): Ratio => values.reduce(add, ZERO);

/**
 * The fraction rounded to `decimals` places, as a number: `nearest` rounds half away from zero
 * (85.125 → 85.13), `up` rounds any remainder up (85.3333… → 85.34), so a score rounded up is
 * always enough.
 */
export function roundRatio(value: Ratio, decimals: number, mode: "nearest" | "up"): number {
  const scale = 10n ** BigInt(decimals);
  const scaled = value.n * scale;
  // BigInt division truncates toward zero.
  let q = scaled / value.d;
  const r = scaled % value.d;
  if (mode === "up" && r > 0n) q += 1n;
  if (mode === "nearest" && (r < 0n ? -r : r) * 2n >= value.d) q += r < 0n ? -1n : 1n;
  return Number(q) / Number(scale);
}

/** Up to 4 digits before the point and 3 after it ("92", "92.5", "45.25", ".5"). */
const DECIMAL = /^(\d{1,4})(?:\.(\d{1,3}))?$/u;

/** Reads a decimal number into an exact fraction; null when it is not one. */
function parseDecimal(text: string): Ratio | null {
  const match = DECIMAL.exec(text.startsWith(".") ? `0${text}` : text);
  if (!match) return null;
  const [, integer = "0", fraction = ""] = match;
  return ratio(BigInt(`${integer}${fraction}`), 10n ** BigInt(fraction.length));
}

/** A number with an optional percent sign after it ("92", "92%", "92 %"). */
const percentText = (text: string): Ratio | null => parseDecimal(text.replace(/\s*%$/u, ""));

/** The highest grade the page takes, in percent: room for extra credit. */
export const MAX_GRADE = 200;
/** The highest weight one row takes. */
export const MAX_WEIGHT = 1000;

/** Points earned out of points possible, as typed in "45/50". */
export interface Points {
  readonly earned: Ratio;
  readonly possible: Ratio;
}

export type Parsed<E extends string, X = object> =
  | { readonly kind: "empty" }
  | ({ readonly kind: "ok"; readonly value: Ratio } & X)
  | { readonly kind: "error"; readonly error: E };

export type GradeError =
  /** Not a percent or points: letters, a comma, two points, a minus sign. */
  | "format"
  /** Points possible of zero. */
  | "zeroPossible"
  /** Above MAX_GRADE percent. */
  | "tooHigh";

const EMPTY = { kind: "empty" } as const;
const fail = <E extends string>(error: E) => ({ kind: "error", error }) as const;

/**
 * A grade as typed: a percent ("92", "92.5", "92%") or points earned out of points possible
 * ("45/50", "45 / 50"), read as a percent with its points kept. Empty means not graded yet.
 */
export function parseGrade(text: string): Parsed<GradeError, { readonly points: Points | null }> {
  const trimmed = text.trim();
  if (trimmed === "") return EMPTY;
  const parts = trimmed.split("/");
  let value: Ratio;
  let points: Points | null = null;
  if (parts.length === 2) {
    const earned = parseDecimal((parts[0] ?? "").trim());
    const possible = parseDecimal((parts[1] ?? "").trim());
    if (!earned || !possible) return fail("format");
    if (possible.n === 0n) return fail("zeroPossible");
    value = multiply(divide(earned, possible), HUNDRED);
    points = { earned, possible };
  } else {
    const percent = percentText(trimmed);
    if (!percent) return fail("format");
    value = percent;
  }
  if (compare(value, whole(MAX_GRADE)) > 0) return fail("tooHigh");
  return { kind: "ok", value, points };
}

export type WeightError = "format" | "tooHigh";

/** A weight as typed: a number of percent or points ("20", "20%", "12.5"). Empty means none. */
export function parseWeight(text: string): Parsed<WeightError> {
  const trimmed = text.trim();
  if (trimmed === "") return EMPTY;
  const value = percentText(trimmed);
  if (!value) return fail("format");
  return compare(value, whole(MAX_WEIGHT)) > 0 ? fail("tooHigh") : { kind: "ok", value };
}

/** The most credits (credit hours or units) one course takes. */
export const MAX_CREDITS = 100;
/** The most credits a GPA so far stands for. */
export const MAX_PRIOR_CREDITS = 999;
/** The highest GPA the page takes: a weighted GPA can pass 4.0. */
export const MAX_GPA = 5;

/** A number of credits as typed ("3", "4", "0.5", "1.25"), 0 to `max`. Empty means none. */
export function parseCredits(text: string, max = MAX_CREDITS): Parsed<WeightError> {
  const trimmed = text.trim();
  if (trimmed === "") return EMPTY;
  const value = parseDecimal(trimmed);
  if (!value) return fail("format");
  return compare(value, whole(max)) > 0 ? fail("tooHigh") : { kind: "ok", value };
}

/** A GPA as typed ("3.42"), 0 to MAX_GPA. Empty means none. */
export function parseGpa(text: string): Parsed<WeightError> {
  const trimmed = text.trim();
  if (trimmed === "") return EMPTY;
  const value = parseDecimal(trimmed);
  if (!value) return fail("format");
  return compare(value, whole(MAX_GPA)) > 0 ? fail("tooHigh") : { kind: "ok", value };
}

/** Grade points as an exact fraction: 3.7 → 37/10. Scales print at most 2 decimals. */
export const pointsRatio = (points: number): Ratio => ratio(BigInt(Math.round(points * 100)), 100n);

export type PercentError = "format" | "tooHigh" | "zero";

/**
 * A percent for the final exam: the current grade and the grade wanted take 0 to MAX_GRADE, the
 * final's weight (`weight`) more than 0 and at most 100.
 */
export function parsePercent(text: string, weight = false): Parsed<PercentError> {
  const trimmed = text.trim();
  if (trimmed === "") return EMPTY;
  const value = percentText(trimmed);
  if (!value) return fail("format");
  if (weight && value.n === 0n) return fail("zero");
  const max = whole(weight ? 100 : MAX_GRADE);
  return compare(value, max) > 0 ? fail("tooHigh") : { kind: "ok", value };
}

/** One row of graded work: its grade in percent (with its points, if typed) and its weight. */
export interface GradeRow {
  readonly grade: Ratio | null;
  readonly points?: Points | null;
  readonly weight: Ratio | null;
}

/**
 * How the graded rows were combined. `weighted`: Σ(grade × weight) ÷ Σ(weight). `points`: no
 * weights and every grade in points, so Σ(points earned) ÷ Σ(points possible), as a total-points
 * syllabus counts. `equal`: no weights, so every grade counts the same (a plain average).
 */
export type GradeMethod = "weighted" | "points" | "equal";

export type WeightedResult =
  | {
      readonly ok: true;
      readonly percent: Ratio;
      readonly method: GradeMethod;
      /** Σ(weight), Σ(points possible) or the number of rows, by method. */
      readonly counted: Ratio;
      /** Σ(points earned) for `points`; null otherwise. */
      readonly earned: Ratio | null;
      /** Σ(weight) over the rows with a weight and no grade yet. */
      readonly pendingWeight: Ratio;
      readonly graded: number;
    }
  | {
      readonly ok: false;
      /**
       * `noGrades`: no row has a grade. `missingWeight`: some graded rows have a weight and these
       * (`rows`, by index) don't. `zeroWeight`: the graded rows' weights add up to 0.
       */
      readonly error: "noGrades" | "missingWeight" | "zeroWeight";
      readonly rows: readonly number[];
    };

/**
 * The grade of the graded rows. A row without a grade is work not graded yet and counts nothing.
 * Without weights, grades all in points are added up as points, and any other mix counts equally;
 * once one graded row has a weight, every graded row needs one.
 */
export function weightedGrade(rows: readonly GradeRow[]): WeightedResult {
  const graded = rows.flatMap((row, index) => (row.grade ? [{ ...row, index }] : []));
  if (graded.length === 0) return { ok: false, error: "noGrades", rows: [] };
  const pendingWeight = sum(rows.flatMap((row) => (!row.grade && row.weight ? [row.weight] : [])));
  const result = { pendingWeight, graded: graded.length };
  const grades = graded.map((row) => row.grade ?? ZERO);
  const weighted = graded.filter((row) => row.weight);
  if (weighted.length === 0) {
    const points = graded.flatMap((row) => (row.points ? [row.points] : []));
    if (points.length === graded.length) {
      const earned = sum(points.map((p) => p.earned));
      const possible = sum(points.map((p) => p.possible));
      const percent = multiply(divide(earned, possible), HUNDRED);
      return { ok: true, percent, method: "points", counted: possible, earned, ...result };
    }
    const count = whole(graded.length);
    const percent = divide(sum(grades), count);
    return { ok: true, percent, method: "equal", counted: count, earned: null, ...result };
  }
  if (weighted.length < graded.length) {
    const missing = graded.filter((row) => !row.weight).map((row) => row.index);
    return { ok: false, error: "missingWeight", rows: missing };
  }
  const total = sum(graded.map((row) => row.weight ?? ZERO));
  if (total.n === 0n) return { ok: false, error: "zeroWeight", rows: [] };
  const products = graded.map((row) => multiply(row.grade ?? ZERO, row.weight ?? ZERO));
  const percent = divide(sum(products), total);
  return { ok: true, percent, method: "weighted", counted: total, earned: null, ...result };
}

/**
 * The score needed on a final exam worth `weight` percent of the course, with a current grade of
 * `current` percent on the rest, to finish with `target` percent:
 * (target − current × (1 − w)) ÷ w, with w = weight ÷ 100. It can be above 100 (not reachable
 * without extra credit) or at or below 0 (the target is reached whatever the final score).
 */
export function neededOnFinal(current: Ratio, weight: Ratio, target: Ratio): Ratio {
  const w = divide(weight, HUNDRED);
  return divide(subtract(target, multiply(current, subtract(ONE, w))), w);
}

/** The course grade for a final exam score: current × (1 − w) + final × w. */
export function gradeWithFinal(current: Ratio, weight: Ratio, final: Ratio): Ratio {
  const w = divide(weight, HUNDRED);
  return add(multiply(current, subtract(ONE, w)), multiply(final, w));
}

/** part ÷ (part + other) × 100: the share of a total, in percent. */
export function shareOf(part: Ratio, other: Ratio): Ratio {
  return multiply(divide(part, add(part, other)), HUNDRED);
}

/** A letter on a scale: from `min` percent (inclusive), worth `points` on the 4.0 scale. */
export interface LetterBand {
  readonly letter: string;
  readonly min: number;
  readonly points: number;
}

export const SCALE_IDS = ["tenPoint", "plusMinus"] as const;
export type ScaleId = (typeof SCALE_IDS)[number];

/**
 * The two letter scales, highest band first, each with its published source. `tenPoint`: Florida
 * Statutes s. 1003.437 (A 90–100 worth 4 points, B 80, C 70, D 60, F below 60 worth 0).
 * `plusMinus`: SUNY Broome Community College policy AA4010 (A 93, A− 90, B+ 87, B 83, B− 80,
 * C+ 77, C 73, C− 70, D 60, F below 60, worth 4.0 to 0.0). Both print whole percents; a band
 * starts at its minimum, so 89.99 is below 90.
 */
export const SCALES: Readonly<Record<ScaleId, readonly LetterBand[]>> = {
  tenPoint: [
    { letter: "A", min: 90, points: 4 },
    { letter: "B", min: 80, points: 3 },
    { letter: "C", min: 70, points: 2 },
    { letter: "D", min: 60, points: 1 },
    { letter: "F", min: 0, points: 0 },
  ],
  plusMinus: [
    { letter: "A", min: 93, points: 4 },
    { letter: "A−", min: 90, points: 3.7 },
    { letter: "B+", min: 87, points: 3.3 },
    { letter: "B", min: 83, points: 3 },
    { letter: "B−", min: 80, points: 2.7 },
    { letter: "C+", min: 77, points: 2.3 },
    { letter: "C", min: 73, points: 2 },
    { letter: "C−", min: 70, points: 1.7 },
    { letter: "D", min: 60, points: 1 },
    { letter: "F", min: 0, points: 0 },
  ],
};

/** The band a percent falls in: the first whose minimum it reaches. Above 100 is the top band. */
export function letterFor(percent: number, scale: ScaleId): LetterBand {
  const bands = SCALES[scale];
  const band = bands.find((b) => percent >= b.min) ?? bands[bands.length - 1];
  if (!band) throw new Error(`scale ${scale} has no bands`);
  return band;
}

/** The plain letters of a scale (A, B, C, D), each with the lowest percent it starts at. */
export function letterCutoffs(scale: ScaleId): readonly LetterBand[] {
  return SCALES[scale].filter((band) => /^[A-D]$/u.test(band.letter));
}

/** A letter and its grade points on a GPA scale, which lists letters without percent cutoffs. */
export interface GradePoints {
  readonly letter: string;
  readonly points: number;
}

export const GPA_SCALE_IDS = ["aToF", "plusMinus"] as const;
export type GpaScaleId = (typeof GPA_SCALE_IDS)[number];

/**
 * The letters a GPA is worked out from, highest first, each with its published source. `aToF`:
 * Florida Statutes s. 1003.437 (A 4, B 3, C 2, D 1, F 0). `plusMinus`: Southern Connecticut State
 * University's undergraduate catalog (A+ and A 4.0, A− 3.7 … D− 0.7, F 0.0). Neither prints percent
 * cutoffs, so these are not `SCALES` bands.
 */
export const GPA_SCALES: Readonly<Record<GpaScaleId, readonly GradePoints[]>> = {
  aToF: [
    { letter: "A", points: 4 },
    { letter: "B", points: 3 },
    { letter: "C", points: 2 },
    { letter: "D", points: 1 },
    { letter: "F", points: 0 },
  ],
  plusMinus: [
    { letter: "A+", points: 4 },
    { letter: "A", points: 4 },
    { letter: "A−", points: 3.7 },
    { letter: "B+", points: 3.3 },
    { letter: "B", points: 3 },
    { letter: "B−", points: 2.7 },
    { letter: "C+", points: 2.3 },
    { letter: "C", points: 2 },
    { letter: "C−", points: 1.7 },
    { letter: "D+", points: 1.3 },
    { letter: "D", points: 1 },
    { letter: "D−", points: 0.7 },
    { letter: "F", points: 0 },
  ],
};

/** A letter as typed or linked, with an ASCII hyphen read as the minus sign ("A-" → "A−"). */
export const normalizeLetter = (text: string): string =>
  text.trim().toUpperCase().replace(/[-–]$/u, "−");

/** The grade points of a letter on a GPA scale; null when the scale has no such letter. */
export function gradePointsFor(letter: string, scale: GpaScaleId): number | null {
  const wanted = normalizeLetter(letter);
  return GPA_SCALES[scale].find((entry) => entry.letter === wanted)?.points ?? null;
}

/** The letter without its plus or minus: what it is on a scale of whole letters ("B+" → "B"). */
export const baseLetter = (letter: string): string => normalizeLetter(letter).replace(/[+−]$/u, "");

export const LEVELS = ["regular", "honors", "advanced"] as const;
export type CourseLevel = (typeof LEVELS)[number];

/**
 * Extra grade points by course level, for a weighted GPA: Florida Administrative Code Rule
 * 6A-1.09953 adds 0.5 for honors courses and 1.0 for accelerated ones (Advanced Placement,
 * International Baccalaureate, AICE, dual enrollment), on completion, so never on an F.
 */
export const LEVEL_BONUS: Readonly<Record<CourseLevel, number>> = {
  regular: 0,
  honors: 0.5,
  advanced: 1,
};

/** A course's grade points with its level's bonus: a failing grade (0 points) gets none. */
export function weightedPoints(points: number, level: CourseLevel): Ratio {
  const base = pointsRatio(points);
  return base.n === 0n ? base : add(base, pointsRatio(LEVEL_BONUS[level]));
}
