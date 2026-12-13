import { describe, expect, it } from "vitest";
import {
  isExactAt,
  MAX_DECIMALS,
  MAX_INTEGER_DIGITS,
  millionths,
  parseList,
  parseNumber,
  parseWeight,
  roundTo,
  summarize,
  weightedAverage,
} from "./average";
import { type Ratio, roundRatio } from "./grades";

/** A decimal as millionths, from its text: the expected values are written by hand. */
const m = (text: string): bigint => {
  const parsed = parseNumber(text);
  if (parsed.kind !== "ok") throw new Error(`${text} is not a number`);
  return parsed.value;
};

/** A seeded generator, so a failure can be replayed. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

describe("parseNumber", () => {
  it("reads whole numbers, decimals, signs and a bare point into millionths", () => {
    expect(parseNumber("92")).toEqual({ kind: "ok", value: 92_000_000n });
    expect(parseNumber(" 92.5 ")).toEqual({ kind: "ok", value: 92_500_000n });
    expect(parseNumber(".5")).toEqual({ kind: "ok", value: 500_000n });
    expect(parseNumber("5.")).toEqual({ kind: "ok", value: 5_000_000n });
    expect(parseNumber("-3.25")).toEqual({ kind: "ok", value: -3_250_000n });
    expect(parseNumber("−3.25")).toEqual({ kind: "ok", value: -3_250_000n });
    expect(parseNumber("+0.000001")).toEqual({ kind: "ok", value: 1n });
    expect(parseNumber("-0")).toEqual({ kind: "ok", value: 0n });
  });

  it("does not count leading zeros or trailing zeros toward the limits", () => {
    expect(parseNumber("000000000000123")).toEqual({ kind: "ok", value: 123_000_000n });
    expect(parseNumber("1.50000000")).toEqual({ kind: "ok", value: 1_500_000n });
    expect(parseNumber("999999999999.999999")).toEqual({
      kind: "ok",
      value: 999_999_999_999_999_999n,
    });
  });

  it("refuses anything that is not a number, and numbers past the limits", () => {
    for (const text of ["abc", "1.2.3", "-", "+", ".", "1e5", "1,5", "--2", "2-", "½", "0x10"]) {
      expect(parseNumber(text), text).toEqual({ kind: "error", error: "format" });
    }
    expect(parseNumber("1".repeat(MAX_INTEGER_DIGITS + 1))).toEqual({
      kind: "error",
      error: "tooLong",
    });
    expect(parseNumber(`0.${"1".repeat(MAX_DECIMALS + 1)}`)).toEqual({
      kind: "error",
      error: "tooLong",
    });
    expect(parseNumber("   ")).toEqual({ kind: "empty" });
  });
});

describe("parseWeight", () => {
  it("takes 0 or more, with an optional percent sign", () => {
    expect(parseWeight("20%")).toEqual({ kind: "ok", value: 20_000_000n });
    expect(parseWeight("20 %")).toEqual({ kind: "ok", value: 20_000_000n });
    expect(parseWeight("0")).toEqual({ kind: "ok", value: 0n });
    expect(parseWeight("-1")).toEqual({ kind: "error", error: "negative" });
    expect(parseWeight("%")).toEqual({ kind: "empty" });
    expect(parseWeight("2x")).toEqual({ kind: "error", error: "format" });
  });
});

describe("parseList", () => {
  it("splits on commas, semicolons, spaces, tabs and new lines", () => {
    const list = parseList("85, 92;78\t92\n88\r\n\n 71 ,");
    expect(list.values).toEqual([85, 92, 78, 92, 88, 71].map((v) => BigInt(v) * 1_000_000n));
    expect(list.errors).toEqual([]);
    expect(list.digitComma).toBe(false);
  });

  it("lists every piece that is not a number, with the reason", () => {
    const list = parseList("4, five, 6.1234567, 7");
    expect(list.values).toEqual([m("4"), m("7")]);
    expect(list.errors).toEqual([
      { text: "five", error: "format" },
      { text: "6.1234567", error: "tooLong" },
    ]);
  });

  it("flags a comma right between two digits: a thousands separator or a decimal comma", () => {
    expect(parseList("1,000, 2").digitComma).toBe(true);
    expect(parseList("3,5 4").digitComma).toBe(true);
    expect(parseList("1000, 2000").digitComma).toBe(false);
    expect(parseList("1 ,2").digitComma).toBe(false);
    expect(parseList("1000\n2000").digitComma).toBe(false);
  });
});

describe("summarize", () => {
  it("works out every figure of an even list by hand", () => {
    // 85 + 92 + 78 + 92 + 88 + 71 = 506; sorted 71 78 85 88 92 92.
    const s = summarize(parseList("85, 92, 78, 92, 88, 71").values);
    if (!s) throw new Error("no summary");
    expect(s.count).toBe(6);
    expect(s.sum).toBe(m("506"));
    expect(roundTo(s.mean, 2)).toBe(8433n); // 506 ÷ 6 = 84.333…
    expect(roundTo(s.median, 2)).toBe(8650n); // (85 + 88) ÷ 2
    expect(s.middle).toEqual([m("85"), m("88")]);
    expect(s.modes).toEqual([m("92")]);
    expect(s.modeCount).toBe(2);
    expect([s.min, s.max, s.range]).toEqual([m("71"), m("92"), m("21")]);
    expect(s.sorted).toEqual(["71", "78", "85", "88", "92", "92"].map(m));
  });

  it("takes the middle value of an odd list, negatives and decimals included", () => {
    const s = summarize(parseList("-2.5 4 0.75 -2.5 10").values);
    if (!s) throw new Error("no summary");
    expect(s.median).toEqual({ n: m("0.75"), d: 1_000_000n });
    expect(s.middle).toEqual([m("0.75")]);
    // −2.5 + 4 + 0.75 − 2.5 + 10 = 9.75; ÷ 5 = 1.95.
    expect(roundTo(s.mean, 2)).toBe(195n);
    expect(s.range).toBe(m("12.5"));
    expect(s.modes).toEqual([m("-2.5")]);
  });

  it("has no mode when each value appears once, and every tied value otherwise", () => {
    expect(summarize([m("3"), m("1"), m("2")])?.modes).toEqual([]);
    expect(summarize([m("3"), m("1"), m("2")])?.modeCount).toBe(1);
    const tied = summarize(["2", "1", "2", "1", "3"].map(m));
    expect(tied?.modes).toEqual([m("1"), m("2")]);
    expect(tied?.modeCount).toBe(2);
    expect(summarize(["5", "5", "5"].map(m))?.modes).toEqual([m("5")]);
    expect(summarize(["5", "5.0", "5.000000"].map(m))?.modeCount).toBe(3);
  });

  it("handles one number and the empty list", () => {
    const s = summarize([m("7.5")]);
    expect(s?.median).toEqual({ n: m("7.5"), d: 1_000_000n });
    expect(s?.range).toBe(0n);
    expect(s?.modes).toEqual([]);
    expect(summarize([])).toBeNull();
  });

  it("stays exact past floating point: 0.1 + 0.2 and 15-digit numbers", () => {
    expect(summarize([m("0.1"), m("0.2")])?.sum).toBe(m("0.3"));
    const big = summarize([m("999999999999.999999"), m("999999999999.999999")]);
    expect(big?.sum).toBe(1_999_999_999_999_999_998n);
    expect(big && roundTo(big.mean, 6)).toBe(999_999_999_999_999_999n);
  });

  it("equals an independent integer computation on 2,000 random lists, rounding included", () => {
    const next = random(154);
    for (let run = 0; run < 2000; run++) {
      const count = 1 + Math.floor(next() * 30);
      // Hundredths from −100.00 to 100.00, often repeated so the lists have modes.
      const hundredths = Array.from(
        { length: count },
        () => Math.floor(next() * 201) * 100 - 10000,
      );
      for (let i = 0; i < count; i += 3) {
        hundredths[i] = Math.floor(next() * 20001) - 10000;
      }
      const s = summarize(hundredths.map((h) => BigInt(h) * 10_000n));
      if (!s) throw new Error("no summary");

      // Half away from zero on whole hundredths: |x| ÷ n rounded, with the sign put back.
      const roundHalf = (numerator: number, denominator: number): number => {
        const q = Math.floor((2 * Math.abs(numerator) + denominator) / (2 * denominator));
        return numerator < 0 ? -q : q;
      };
      const total = hundredths.reduce((a, b) => a + b, 0);
      expect(roundTo(s.mean, 2), `run ${run}`).toBe(BigInt(roundHalf(total, count)));
      const sorted = [...hundredths].sort((a, b) => a - b);
      const mid = Math.floor(count / 2);
      const median =
        count % 2 ? (sorted[mid] ?? 0) : roundHalf((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0), 2);
      expect(roundTo(s.median, 2), `run ${run}`).toBe(BigInt(median));
      const freq = new Map<number, number>();
      for (const h of hundredths) freq.set(h, (freq.get(h) ?? 0) + 1);
      const top = Math.max(...freq.values());
      const modes = top > 1 ? [...freq].filter(([, n]) => n === top).map(([h]) => h) : [];
      expect(s.modes, `run ${run}`).toEqual(
        modes.sort((a, b) => a - b).map((h) => BigInt(h) * 10_000n),
      );
      expect(s.range, `run ${run}`).toBe(
        BigInt(((sorted.at(-1) ?? 0) - (sorted[0] ?? 0)) * 10_000),
      );
    }
  });
});

describe("weightedAverage", () => {
  it("divides Σ(value × weight) by Σ(weight)", () => {
    // 4.5 × 120 + 5 × 80 + 5.5 × 200 = 540 + 400 + 1,100 = 2,040; ÷ 400 = 5.1.
    const result = weightedAverage([
      { value: m("4.5"), weight: m("120") },
      { value: m("5"), weight: m("80") },
      { value: m("5.5"), weight: m("200") },
    ]);
    if (!result.ok) throw new Error(result.error);
    expect(roundTo(result.average, 6)).toBe(5_100_000n);
    expect(roundTo(result.products, 6)).toBe(m("2040"));
    expect(result.totalWeight).toBe(m("400"));
    expect(roundTo(result.mean, 6)).toBe(5_000_000n);
    expect(result.count).toBe(3);
  });

  it("counts a weight of 0 as nothing, and refuses no values or weights adding up to 0", () => {
    const result = weightedAverage([
      { value: m("10"), weight: m("0") },
      { value: m("-4"), weight: m("0.5") },
    ]);
    expect(result.ok && roundTo(result.average, 2)).toBe(-400n);
    expect(weightedAverage([])).toEqual({ ok: false, error: "noValues" });
    expect(weightedAverage([{ value: m("3"), weight: 0n }])).toEqual({
      ok: false,
      error: "zeroWeight",
    });
  });

  it("matches the formula on 2,000 random sets", () => {
    const next = random(1540);
    for (let run = 0; run < 2000; run++) {
      const count = 1 + Math.floor(next() * 20);
      const values = Array.from({ length: count }, () => Math.floor(next() * 20001) - 10000);
      // Weights in hundredths, 0 to 10.00, so decimals and zeros are covered; one is never 0.
      const weights = Array.from({ length: count }, () => Math.floor(next() * 1001));
      weights[0] = 1 + Math.floor(next() * 1000);
      const result = weightedAverage(
        values.map((v, i) => ({
          value: BigInt(v) * 10_000n,
          weight: BigInt(weights[i] ?? 0) * 10_000n,
        })),
      );
      if (!result.ok) throw new Error(result.error);
      // Σ(hundredths × weight) ÷ Σ weight, in hundredths, half away from zero.
      const products = values.reduce((total, v, i) => total + v * (weights[i] ?? 0), 0);
      const total = weights.reduce((a, b) => a + b, 0);
      const q = Math.floor((2 * Math.abs(products) + total) / (2 * total));
      expect(roundTo(result.average, 2), `run ${run}`).toBe(BigInt(products < 0 ? -q : q));
    }
  });
});

describe("roundTo", () => {
  it("rounds half away from zero, as the grade module does", () => {
    const cases: [Ratio, number, bigint][] = [
      [{ n: 85125n, d: 1000n }, 2, 8513n],
      [{ n: -85125n, d: 1000n }, 2, -8513n],
      [{ n: 5n, d: 2n }, 0, 3n],
      [{ n: -5n, d: 2n }, 0, -3n],
      [{ n: 1n, d: 3n }, 4, 3333n],
      [{ n: 2n, d: -3n }, 2, -67n],
      [{ n: 0n, d: 7n }, 3, 0n],
    ];
    for (const [value, decimals, expected] of cases) {
      expect(roundTo(value, decimals)).toBe(expected);
    }
    for (const [value, decimals] of cases.slice(0, 5)) {
      expect(Number(roundTo(value, decimals)) / 10 ** decimals).toBe(
        roundRatio(value, decimals, "nearest"),
      );
    }
  });

  it("knows when rounding changes nothing", () => {
    expect(isExactAt(millionths(m("86.5")), 1)).toBe(true);
    expect(isExactAt(millionths(m("86.5")), 0)).toBe(false);
    expect(isExactAt({ n: 506n, d: 6n }, 6)).toBe(false);
  });
});
