import { describe, expect, it } from "vitest";
import { barCentre, labelStep, MAX_X_LABELS, MIN_SLOTS, niceTicks, slots } from "./scale";

describe("niceTicks", () => {
  it.each([1, 7, 9_999, 10_001, 123_456.78, 1e9, 1.27e39])("starts at 0 and reaches %d", (max) => {
    const { values, step, top } = niceTicks(max);
    expect(values[0]).toBe(0);
    expect(top).toBeGreaterThanOrEqual(max);
    expect(values.length).toBeGreaterThanOrEqual(3);
    expect(values.length).toBeLessThanOrEqual(6);
    const mantissa = step / 10 ** Math.floor(Math.log10(step));
    expect([1, 2, 2.5, 5]).toContain(Number(mantissa.toPrecision(6)));
    values.forEach((value, i) => {
      expect(value).toBeCloseTo(i * step, 6 - Math.floor(Math.log10(step)));
    });
  });

  it("uses round steps", () => {
    expect(niceTicks(1000).values).toEqual([0, 250, 500, 750, 1000]);
    expect(niceTicks(9_999).values).toEqual([0, 2500, 5000, 7500, 10_000]);
    expect(niceTicks(0.9).values).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it("keeps a zero-only axis at 0", () => {
    expect(niceTicks(0)).toEqual({ values: [0], step: 1, top: 1 });
  });
});

describe("labelStep", () => {
  it.each([
    [1, 1],
    [6, 1],
    [7, 2],
    [12, 2],
    [30, 5],
    [60, 10],
    [100, 20],
    [101, 20],
  ])("labels every step-th of %d categories", (count, step) => {
    expect(labelStep(count)).toBe(step);
  });

  it("keeps at most MAX_X_LABELS labels, at least 1/8 of the plot apart, for 1 to 101 bars", () => {
    for (let count = 1; count <= 101; count++) {
      const step = labelStep(count);
      const labelled = Array.from({ length: count }, (_, i) => i).filter(
        (i) => (i + 1) % step === 0,
      );
      expect(labelled.length, `${count}`).toBeGreaterThanOrEqual(1);
      expect(labelled.length, `${count}`).toBeLessThanOrEqual(MAX_X_LABELS);
      const layout = slots(count);
      const pitch = barCentre(layout, step) - barCentre(layout, 0);
      expect(pitch, `${count}`).toBeGreaterThanOrEqual(100 / MIN_SLOTS - 1e-9);
    }
  });
});

describe("slots", () => {
  it("centres a single bar", () => {
    expect(barCentre(slots(1), 0)).toBe(50);
  });

  it("gives every bar its own slot from MIN_SLOTS bars up", () => {
    expect(slots(100)).toEqual({ slots: 100, offset: 0, fill: 0.8 });
    expect(slots(MIN_SLOTS).offset).toBe(0);
  });
});
