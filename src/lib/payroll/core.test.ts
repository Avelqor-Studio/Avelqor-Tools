import { describe, expect, it } from "vitest";
import { bandParts, bandTax, divideRounded, percentOf, perPeriod } from "./core";

const penny = (mode: "half-down" | "half-up" | "down") => ({ mode, step: 1n }) as const;

describe("divideRounded", () => {
  it.each([
    // n / d in minor units, mode, expected
    [5n, 2n, "half-down", 2n],
    [5n, 2n, "half-up", 3n],
    [5n, 2n, "down", 2n],
    [7n, 2n, "half-down", 3n],
    [11n, 4n, "half-down", 3n],
    [9n, 4n, "half-up", 2n],
    [0n, 3n, "half-down", 0n],
  ] as const)("%s / %s rounded %s is %s", (n, d, mode, expected) => {
    expect(divideRounded(n, d, penny(mode))).toBe(expected);
  });

  it("rounds down to a whole number of steps", () => {
    // 4,581 pence (£45.81) down to whole pounds: £45, as GOV.UK's Plan 1 example.
    expect(divideRounded(4581n, 1n, { mode: "down", step: 100n })).toBe(4500n);
    expect(divideRounded(4599n, 1n, { mode: "down", step: 100n })).toBe(4500n);
    expect(divideRounded(4600n, 1n, { mode: "down", step: 100n })).toBe(4600n);
  });

  it("refuses a negative amount or a zero divisor", () => {
    expect(() => divideRounded(-1n, 1n, penny("down"))).toThrow(RangeError);
    expect(() => divideRounded(1n, 0n, penny("down"))).toThrow(RangeError);
  });
});

describe("percentOf", () => {
  it("takes an exact percentage before rounding once", () => {
    // 8% of £0.06 is 0.48p: 0p. 1.85% of £100 is £1.85 exactly.
    expect(percentOf(6n, "8", penny("half-down"))).toBe(0n);
    expect(percentOf(10_000n, "1.85", penny("half-down"))).toBe(185n);
    // 2% of 25p is exactly half a penny: down with half-down, up with half-up.
    expect(percentOf(25n, "2", penny("half-down"))).toBe(0n);
    expect(percentOf(25n, "2", penny("half-up"))).toBe(1n);
  });
});

describe("bands", () => {
  const bands = [{ rate: "0", upTo: 100n }, { rate: "10", upTo: 300n }, { rate: "50" }];

  it("splits an amount into its bands; the parts add up to it", () => {
    expect(bandParts(0n, bands)).toEqual([0n, 0n, 0n]);
    expect(bandParts(100n, bands)).toEqual([100n, 0n, 0n]);
    expect(bandParts(250n, bands)).toEqual([100n, 150n, 0n]);
    expect(bandParts(1000n, bands)).toEqual([100n, 200n, 700n]);
  });

  it("sums the bands exactly and rounds once", () => {
    // 3 at 10% (0.3) and 1 at 50% (0.5) is 0.8: 1 rounded once, 0 + 1 rounded per band.
    expect(
      bandTax(
        304n,
        [{ rate: "0", upTo: 300n }, { rate: "10", upTo: 303n }, { rate: "50" }],
        penny("half-down"),
      ).tax,
    ).toBe(1n);
    expect(bandTax(1000n, bands, penny("half-down"))).toEqual({
      parts: [100n, 200n, 700n],
      tax: 370n,
    });
  });

  it("mixes rates with different decimals exactly", () => {
    // 1,000 at 1.85% (18.5) and 1,000 at 2% (20): 38.5, an exact half, down to 38.
    const mixed = [{ rate: "1.85", upTo: 1000n }, { rate: "2" }];
    expect(bandTax(2000n, mixed, penny("half-down")).tax).toBe(38n);
    expect(bandTax(2000n, mixed, penny("half-up")).tax).toBe(39n);
  });

  it("refuses a limit missing below the top band, and limits that fall", () => {
    expect(() => bandParts(1n, [{ rate: "1" }, { rate: "2" }])).toThrow(RangeError);
    expect(() =>
      bandParts(1n, [{ rate: "1", upTo: 5n }, { rate: "2", upTo: 4n }, { rate: "3" }]),
    ).toThrow(RangeError);
  });
});

describe("perPeriod", () => {
  it("shares the year and keeps each period's lines adding up exactly", () => {
    // £40,000 a year with £5,486 and £2,194.40 of deductions, per month: test inputs.
    const month = perPeriod(
      4_000_000n,
      [
        { id: "a", amount: 548_600n },
        { id: "b", amount: 219_440n },
      ],
      12,
    );
    expect(month.gross).toBe(333_333n);
    expect(month.deductions).toEqual([
      { id: "a", amount: 45_717n },
      { id: "b", amount: 18_287n },
    ]);
    expect(month.net).toBe(333_333n - 45_717n - 18_287n);
  });

  it("leaves the year as it is, and refuses a period count that is not a whole number", () => {
    const year = perPeriod(101n, [{ id: "a", amount: 1n }], 1);
    expect(year).toEqual({ gross: 101n, deductions: [{ id: "a", amount: 1n }], net: 100n });
    expect(() => perPeriod(1n, [], 0)).toThrow(RangeError);
    expect(() => perPeriod(1n, [], 1.5)).toThrow(RangeError);
  });
});
