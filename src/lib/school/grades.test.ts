import { describe, expect, it } from "vitest";
import {
  baseLetter,
  compare,
  GPA_SCALES,
  type GpaScaleId,
  gradePointsFor,
  gradeWithFinal,
  LEVEL_BONUS,
  LEVELS,
  letterCutoffs,
  letterFor,
  neededOnFinal,
  parseCredits,
  parseGpa,
  parseGrade,
  parsePercent,
  parseWeight,
  pointsRatio,
  type Ratio,
  roundRatio,
  SCALES,
  shareOf,
  weightedGrade,
  weightedPoints,
  whole,
} from "./grades";

const r = (n: number, d = 1): Ratio => ({ n: BigInt(n), d: BigInt(d) });
const asNumber = (value: Ratio): number => Number(value.n) / Number(value.d);

function percent(text: string): number {
  const parsed = parseGrade(text);
  if (parsed.kind !== "ok") throw new Error(`"${text}" is not a grade`);
  return asNumber(parsed.value);
}

/** A seeded generator, so a failure can be replayed. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

describe("parseGrade", () => {
  it("reads a percent with or without the sign, and points out of points possible", () => {
    expect(percent("92")).toBe(92);
    expect(percent("92.5")).toBe(92.5);
    expect(percent(" 92% ")).toBe(92);
    expect(percent("92 %")).toBe(92);
    expect(percent(".5")).toBe(0.5);
    expect(percent("0")).toBe(0);
    expect(percent("45/50")).toBe(90);
    expect(percent("45 / 50")).toBe(90);
    expect(percent("9.5/10")).toBe(95);
    expect(percent("52/50")).toBe(104);
    expect(parseGrade("45/50")).toMatchObject({ points: { earned: r(45), possible: r(50) } });
    expect(parseGrade("92")).toMatchObject({ points: null });
  });

  it("treats an empty grade as not graded yet", () => {
    expect(parseGrade("")).toEqual({ kind: "empty" });
    expect(parseGrade("   ")).toEqual({ kind: "empty" });
  });

  it("refuses text that is not a grade, points possible of 0 and grades above 200%", () => {
    for (const text of ["abc", "92,5", "-5", "1e2", "9 2", "45/50/2", "/50", "45/", "B+", "92%%"]) {
      expect(parseGrade(text), text).toEqual({ kind: "error", error: "format" });
    }
    expect(parseGrade("5/0")).toEqual({ kind: "error", error: "zeroPossible" });
    expect(parseGrade("200")).toMatchObject({ kind: "ok" });
    expect(parseGrade("200.001")).toEqual({ kind: "error", error: "tooHigh" });
    expect(parseGrade("101/50")).toEqual({ kind: "error", error: "tooHigh" });
  });
});

describe("parseWeight and parsePercent", () => {
  it("reads weights of 0 to 1,000, with or without a percent sign", () => {
    expect(parseWeight("20")).toEqual({ kind: "ok", value: r(20) });
    expect(parseWeight("12.5%")).toEqual({ kind: "ok", value: r(25, 2) });
    expect(parseWeight("0")).toEqual({ kind: "ok", value: r(0) });
    expect(parseWeight("")).toEqual({ kind: "empty" });
    expect(parseWeight("1000")).toMatchObject({ kind: "ok" });
    expect(parseWeight("1000.5")).toEqual({ kind: "error", error: "tooHigh" });
    expect(parseWeight("20/100")).toEqual({ kind: "error", error: "format" });
  });

  it("takes a final weight above 0 and at most 100, other percents up to 200", () => {
    expect(parsePercent("35", true)).toEqual({ kind: "ok", value: r(35) });
    expect(parsePercent("0", true)).toEqual({ kind: "error", error: "zero" });
    expect(parsePercent("100.01", true)).toEqual({ kind: "error", error: "tooHigh" });
    expect(parsePercent("150")).toEqual({ kind: "ok", value: r(150) });
    expect(parsePercent("201")).toEqual({ kind: "error", error: "tooHigh" });
    expect(parsePercent("4/5")).toEqual({ kind: "error", error: "format" });
  });
});

describe("parseCredits, parseGpa and pointsRatio", () => {
  it("reads credits of 0 to 100 with up to 3 decimals, and no percent sign", () => {
    expect(parseCredits("3")).toEqual({ kind: "ok", value: r(3) });
    expect(parseCredits(" 0.5 ")).toEqual({ kind: "ok", value: r(1, 2) });
    expect(parseCredits("1.125")).toEqual({ kind: "ok", value: r(9, 8) });
    expect(parseCredits("0")).toEqual({ kind: "ok", value: r(0) });
    expect(parseCredits("100")).toMatchObject({ kind: "ok" });
    expect(parseCredits("")).toEqual({ kind: "empty" });
    expect(parseCredits("100.001")).toEqual({ kind: "error", error: "tooHigh" });
    for (const text of ["3%", "3,5", "-1", "1.2345", "three", "3/4"]) {
      expect(parseCredits(text), text).toEqual({ kind: "error", error: "format" });
    }
  });

  it("reads a GPA of 0 to 5 with up to 3 decimals", () => {
    expect(parseGpa("3.42")).toEqual({ kind: "ok", value: r(171, 50) });
    expect(parseGpa("5")).toEqual({ kind: "ok", value: r(5) });
    expect(parseGpa("0")).toEqual({ kind: "ok", value: r(0) });
    expect(parseGpa("")).toEqual({ kind: "empty" });
    expect(parseGpa("5.001")).toEqual({ kind: "error", error: "tooHigh" });
    for (const text of ["3.4%", "A", "3,4", "-2", "3.4567"]) {
      expect(parseGpa(text), text).toEqual({ kind: "error", error: "format" });
    }
  });

  it("turns printed grade points into exact fractions", () => {
    expect(pointsRatio(3.7)).toEqual(r(37, 10));
    expect(pointsRatio(2.3)).toEqual(r(23, 10));
    expect(pointsRatio(1.33)).toEqual(r(133, 100));
    expect(pointsRatio(4)).toEqual(r(4));
    expect(pointsRatio(0)).toEqual(r(0));
  });
});

describe("roundRatio", () => {
  it("rounds half away from zero to the nearest, or any remainder up", () => {
    expect(roundRatio(r(85125, 1000), 2, "nearest")).toBe(85.13);
    expect(roundRatio(r(85124, 1000), 2, "nearest")).toBe(85.12);
    expect(roundRatio(r(-1005, 1000), 2, "nearest")).toBe(-1.01);
    expect(roundRatio(r(256, 3), 2, "up")).toBe(85.34);
    expect(roundRatio(r(8534, 100), 2, "up")).toBe(85.34);
    expect(roundRatio(r(-2505, 1000), 2, "up")).toBe(-2.5);
  });
});

describe("weightedGrade", () => {
  const row = (grade: string, weight: string) => {
    const g = parseGrade(grade);
    const w = parseWeight(weight);
    return {
      grade: g.kind === "ok" ? g.value : null,
      points: g.kind === "ok" ? g.points : null,
      weight: w.kind === "ok" ? w.value : null,
    };
  };

  it("divides the sum of grade × weight by the graded weights; ungraded rows count nothing", () => {
    // 95 × 20 + 90 × 20 + 78 × 25 = 5,650, over 65.
    const result = weightedGrade([
      row("95", "20"),
      row("45/50", "20"),
      row("78", "25"),
      row("", "35"),
    ]);
    expect(result).toEqual({
      ok: true,
      percent: r(1130, 13),
      method: "weighted",
      counted: r(65),
      earned: null,
      pendingWeight: r(35),
      graded: 3,
    });
    if (result.ok) expect(roundRatio(result.percent, 2, "nearest")).toBe(86.92);
  });

  it("averages equally without weights, and adds up points when every grade is in points", () => {
    expect(weightedGrade([row("80", ""), row("90", ""), row("", "")])).toMatchObject({
      ok: true,
      percent: r(85),
      method: "equal",
      counted: r(2),
    });
    // 9 + 50 of 10 + 100: 59 / 110, not the 70 % a plain average of 90 % and 50 % gives.
    expect(weightedGrade([row("9/10", ""), row("50/100", "")])).toMatchObject({
      ok: true,
      percent: r(590, 11),
      method: "points",
      counted: r(110),
      earned: r(59),
    });
    expect(weightedGrade([row("9/10", ""), row("50", "")])).toMatchObject({
      percent: r(70),
      method: "equal",
    });
  });

  it("names the graded rows without a weight, and refuses no grades or weights of 0", () => {
    expect(weightedGrade([row("80", "50"), row("90", ""), row("", ""), row("70", "")])).toEqual({
      ok: false,
      error: "missingWeight",
      rows: [1, 3],
    });
    expect(weightedGrade([row("", "20"), row("", "")])).toEqual({
      ok: false,
      error: "noGrades",
      rows: [],
    });
    expect(weightedGrade([row("80", "0"), row("90", "0")])).toEqual({
      ok: false,
      error: "zeroWeight",
      rows: [],
    });
  });

  it("equals an independent integer computation on 2,000 random rows, rounding included", () => {
    const next = random(152);
    for (let run = 0; run < 2000; run++) {
      const count = 1 + Math.floor(next() * 20);
      // Grades in hundredths of a percent and whole weights keep the reference exact in integers.
      const hundredths = Array.from({ length: count }, () => Math.floor(next() * 20001));
      const weights = Array.from({ length: count }, () => 1 + Math.floor(next() * 100));
      const rows = hundredths.map((h, i) => row((h / 100).toFixed(2), String(weights[i])));
      const result = weightedGrade(rows);
      if (!result.ok) throw new Error("expected a grade");
      const sum = hundredths.reduce((total, h, i) => total + h * (weights[i] ?? 0), 0);
      const total = weights.reduce((a, b) => a + b, 0);
      // Σ(h × w) ÷ Σ(w) in hundredths, rounded half up: floor((2S + W) / 2W).
      const expected = Math.floor((2 * sum + total) / (2 * total)) / 100;
      expect(roundRatio(result.percent, 2, "nearest"), `run ${run}`).toBe(expected);
      expect(asNumber(result.percent)).toBeCloseTo(sum / total / 100, 9);
    }
  });
});

describe("the final exam", () => {
  it("finds the score needed, the grades at 0 and 100, and exactly 95.72 for the example", () => {
    // (90 − 86.92 × 0.65) ÷ 0.35 = 33.502 ÷ 0.35 = 95.72 exactly; floating point gives 95.72000…1.
    expect(roundRatio(neededOnFinal(r(8692, 100), r(35), r(90)), 2, "up")).toBe(95.72);
    expect(roundRatio(neededOnFinal(r(80), r(20), r(85)), 2, "up")).toBe(105);
    expect(roundRatio(neededOnFinal(r(80), r(100), r(85)), 2, "up")).toBe(85);
    expect(roundRatio(neededOnFinal(r(95), r(30), r(60)), 2, "up")).toBe(-21.66);
    expect(roundRatio(gradeWithFinal(r(8692, 100), r(35), whole(0)), 2, "nearest")).toBe(56.5);
    expect(roundRatio(gradeWithFinal(r(8692, 100), r(35), whole(100)), 2, "nearest")).toBe(91.5);
  });

  it("matches the formula on random inputs, and the score rounded up is always enough", () => {
    const next = random(35);
    for (let run = 0; run < 2000; run++) {
      const current = r(Math.floor(next() * 20001), 100);
      const weight = r(1 + Math.floor(next() * 10000), 100);
      const target = r(Math.floor(next() * 10001), 100);
      const needed = neededOnFinal(current, weight, target);
      const w = asNumber(weight) / 100;
      const float = (asNumber(target) - asNumber(current) * (1 - w)) / w;
      expect(asNumber(needed)).toBeCloseTo(float, 6);
      const up = roundRatio(needed, 2, "up");
      const reached = gradeWithFinal(current, weight, r(Math.round(up * 100), 100));
      expect(compare(reached, target), `run ${run}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("gives the share of the course still to come", () => {
    expect(shareOf(r(35), r(65))).toEqual(r(35));
    expect(roundRatio(shareOf(r(1), r(2)), 2, "nearest")).toBe(33.33);
  });
});

describe("letter scales", () => {
  it("starts each letter at its cutoff on the 10-point scale", () => {
    const letter = (value: number) => letterFor(value, "tenPoint").letter;
    expect([100, 90, 89.99, 80, 79.99, 70, 60, 59.99, 0].map(letter)).toEqual([
      "A",
      "A",
      "B",
      "B",
      "C",
      "C",
      "D",
      "F",
      "F",
    ]);
    expect(letterFor(150, "tenPoint")).toEqual({ letter: "A", min: 90, points: 4 });
  });

  it("follows the plus/minus policy's cutoffs and points", () => {
    const band = (value: number) => {
      const { letter, points } = letterFor(value, "plusMinus");
      return `${letter} ${points}`;
    };
    expect([93, 92.99, 90, 87, 86.99, 83, 80, 77, 73, 70, 69.99, 60, 59.99].map(band)).toEqual([
      "A 4",
      "A− 3.7",
      "A− 3.7",
      "B+ 3.3",
      "B 3",
      "B 3",
      "B− 2.7",
      "C+ 2.3",
      "C 2",
      "C− 1.7",
      "D 1",
      "D 1",
      "F 0",
    ]);
  });

  it("lists bands from the highest, ending at 0, and the plain letters with their cutoffs", () => {
    for (const bands of Object.values(SCALES)) {
      expect(bands.map((b) => b.min)).toEqual(bands.map((b) => b.min).toSorted((a, b) => b - a));
      expect(bands.at(-1)).toMatchObject({ letter: "F", min: 0, points: 0 });
    }
    expect(letterCutoffs("tenPoint").map((b) => `${b.letter}${b.min}`)).toEqual([
      "A90",
      "B80",
      "C70",
      "D60",
    ]);
    expect(letterCutoffs("plusMinus").map((b) => `${b.letter}${b.min}`)).toEqual([
      "A93",
      "B83",
      "C73",
      "D60",
    ]);
  });
});

describe("GPA scales and course levels", () => {
  it("lists the published letters and points, highest first", () => {
    const listed = (id: GpaScaleId) => GPA_SCALES[id].map((e) => `${e.letter} ${e.points}`);
    expect(listed("aToF")).toEqual(["A 4", "B 3", "C 2", "D 1", "F 0"]);
    expect(listed("plusMinus")).toEqual([
      "A+ 4",
      "A 4",
      "A− 3.7",
      "B+ 3.3",
      "B 3",
      "B− 2.7",
      "C+ 2.3",
      "C 2",
      "C− 1.7",
      "D+ 1.3",
      "D 1",
      "D− 0.7",
      "F 0",
    ]);
  });

  it("gives every letter of the grade calculator's scales the same points here", () => {
    for (const band of SCALES.tenPoint)
      expect(gradePointsFor(band.letter, "aToF")).toBe(band.points);
    for (const band of SCALES.plusMinus) {
      expect(gradePointsFor(band.letter, "plusMinus")).toBe(band.points);
    }
  });

  it("reads letters with an ASCII hyphen or in lower case, and drops a plus or minus", () => {
    expect(gradePointsFor("a-", "plusMinus")).toBe(3.7);
    expect(gradePointsFor(" b+ ", "plusMinus")).toBe(3.3);
    expect(gradePointsFor("B+", "aToF")).toBeNull();
    expect(gradePointsFor("E", "aToF")).toBeNull();
    expect(gradePointsFor("", "aToF")).toBeNull();
    expect(baseLetter("B+")).toBe("B");
    expect(baseLetter("A−")).toBe("A");
    expect(baseLetter("a-")).toBe("A");
    expect(baseLetter("F")).toBe("F");
  });

  it("adds 0.5 for honors and 1.0 for AP, IB or dual enrollment, never to an F", () => {
    expect(weightedPoints(4, "regular")).toEqual(r(4));
    expect(weightedPoints(4, "honors")).toEqual(r(9, 2));
    expect(weightedPoints(4, "advanced")).toEqual(r(5));
    expect(weightedPoints(3.7, "advanced")).toEqual(r(47, 10));
    expect(weightedPoints(0.7, "honors")).toEqual(r(6, 5));
    expect(weightedPoints(0, "advanced")).toEqual(r(0));
    expect(weightedPoints(0, "honors")).toEqual(r(0));
  });

  it("works out a GPA with credits as weights, equal to integer arithmetic on 2,000 terms", () => {
    const next = random(153);
    const letters = GPA_SCALES.plusMinus;
    for (let run = 0; run < 2000; run += 1) {
      const count = 1 + Math.floor(next() * 20);
      // Points in hundredths, credits in thousandths, so the check needs no fractions.
      let products = 0n;
      let credits = 0n;
      const rows = Array.from({ length: count }, () => {
        const entry = letters[Math.floor(next() * letters.length)] ?? letters[0];
        const level = LEVELS[Math.floor(next() * LEVELS.length)] ?? "regular";
        const thousandths = Math.floor(next() * 6000);
        const bonus = entry && entry.points > 0 ? LEVEL_BONUS[level] : 0;
        const hundredths = BigInt(Math.round(((entry?.points ?? 0) + bonus) * 100));
        products += hundredths * BigInt(thousandths);
        credits += BigInt(thousandths);
        const text = (thousandths / 1000).toFixed(3);
        const parsed = parseCredits(text);
        if (parsed.kind !== "ok") throw new Error(`credits ${text}`);
        return { grade: weightedPoints(entry?.points ?? 0, level), weight: parsed.value };
      });
      const result = weightedGrade(rows);
      if (credits === 0n) {
        expect(result).toMatchObject({ ok: false, error: "zeroWeight" });
        continue;
      }
      if (!result.ok) throw new Error("no result");
      // products ÷ credits is the GPA in hundredths; rounded half up with integers only.
      const expected = Number((products * 2n + credits) / (credits * 2n)) / 100;
      expect(roundRatio(result.percent, 2, "nearest"), `run ${run}`).toBe(expected);
    }
  });
});
