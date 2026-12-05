import { describe, expect, it } from "vitest";
import {
  centeredCrop,
  MAX_SIDE,
  planResize,
  type ResizeSettings,
  type Size,
  scaleSide,
  validSettings,
} from "./logic";

const size = (width: number, height: number): Size => ({ width, height });

function plan(source: Size, settings: ResizeSettings) {
  const result = planResize(source, settings);
  if (!result.ok) throw new Error(`expected a plan, got ${result.code}`);
  return result.value;
}

describe("scaleSide", () => {
  it("rounds half up and never goes below 1 px", () => {
    expect(scaleSide(3, 150, 100)).toBe(5); // 4.5
    expect(scaleSide(667, 500, 1001)).toBe(333); // 333.17
    expect(scaleSide(1, 100, 10_000)).toBe(1); // 0.01
  });
});

describe("pixels mode", () => {
  it("derives the height from a typed width with the lock on", () => {
    expect(
      plan(size(4032, 3024), { mode: "pixels", lock: true, side: "width", size: 1920 }),
    ).toEqual({ width: 1920, height: 1440, crop: null, upscaled: false });
    expect(plan(size(1001, 667), { mode: "pixels", lock: true, side: "width", size: 500 })).toEqual(
      {
        width: 500,
        height: 333,
        crop: null,
        upscaled: false,
      },
    );
  });

  it("derives the width from a typed height with the lock on", () => {
    expect(
      plan(size(1001, 667), { mode: "pixels", lock: true, side: "height", size: 100 }),
    ).toEqual({ width: 150, height: 100, crop: null, upscaled: false });
  });

  it("keeps at least 1 px on the derived side of extreme ratios", () => {
    expect(plan(size(10_000, 1), { mode: "pixels", lock: true, side: "width", size: 100 })).toEqual(
      {
        width: 100,
        height: 1,
        crop: null,
        upscaled: false,
      },
    );
    expect(plan(size(1, 10_000), { mode: "pixels", lock: true, side: "height", size: 50 })).toEqual(
      {
        width: 1,
        height: 50,
        crop: null,
        upscaled: false,
      },
    );
  });

  it("uses both sides exactly with the lock off and flags upscaling per side", () => {
    expect(plan(size(800, 600), { mode: "pixels", lock: false, width: 300, height: 300 })).toEqual({
      width: 300,
      height: 300,
      crop: null,
      upscaled: false,
    });
    expect(plan(size(100, 100), { mode: "pixels", lock: false, width: 200, height: 50 })).toEqual({
      width: 200,
      height: 50,
      crop: null,
      upscaled: true,
    });
  });
});

describe("percent mode", () => {
  it("scales both sides and rounds each one", () => {
    expect(plan(size(4032, 3024), { mode: "percent", percent: 50 })).toEqual({
      width: 2016,
      height: 1512,
      crop: null,
      upscaled: false,
    });
    expect(plan(size(333, 201), { mode: "percent", percent: 33 })).toEqual({
      width: 110,
      height: 66,
      crop: null,
      upscaled: false,
    });
  });

  it("keeps 1 px minimum and flags enlargement", () => {
    expect(plan(size(1, 1), { mode: "percent", percent: 1 })).toEqual({
      width: 1,
      height: 1,
      crop: null,
      upscaled: false,
    });
    expect(plan(size(3, 3), { mode: "percent", percent: 150 })).toEqual({
      width: 5,
      height: 5,
      crop: null,
      upscaled: true,
    });
  });
});

describe("fit mode", () => {
  it("is limited by the height for a landscape photo in a wide box", () => {
    expect(plan(size(4032, 3024), { mode: "fit", width: 1920, height: 1080 })).toEqual({
      width: 1440,
      height: 1080,
      crop: null,
      upscaled: false,
    });
  });

  it("is limited by the height for a portrait photo", () => {
    expect(plan(size(3024, 4032), { mode: "fit", width: 1920, height: 1080 })).toEqual({
      width: 810,
      height: 1080,
      crop: null,
      upscaled: false,
    });
  });

  it("is limited by the width for a panorama and for equal ratios", () => {
    expect(plan(size(6000, 1000), { mode: "fit", width: 1920, height: 1080 })).toEqual({
      width: 1920,
      height: 320,
      crop: null,
      upscaled: false,
    });
    expect(plan(size(500, 500), { mode: "fit", width: 200, height: 200 })).toEqual({
      width: 200,
      height: 200,
      crop: null,
      upscaled: false,
    });
  });

  it("enlarges a small image to the box and keeps 1 px on extreme ratios", () => {
    expect(plan(size(100, 50), { mode: "fit", width: 1000, height: 1000 })).toEqual({
      width: 1000,
      height: 500,
      crop: null,
      upscaled: true,
    });
    expect(plan(size(30_000, 1), { mode: "fit", width: 100, height: 100 })).toEqual({
      width: 100,
      height: 1,
      crop: null,
      upscaled: false,
    });
  });
});

describe("fill mode", () => {
  it("crops a landscape photo to a centered square", () => {
    expect(plan(size(4032, 3024), { mode: "fill", width: 1080, height: 1080 })).toEqual({
      width: 1080,
      height: 1080,
      crop: { x: 504, y: 0, width: 3024, height: 3024 },
      upscaled: false,
    });
  });

  it("crops a square to 16:9, rounding the offset down, and flags enlargement", () => {
    expect(plan(size(1000, 1000), { mode: "fill", width: 1920, height: 1080 })).toEqual({
      width: 1920,
      height: 1080,
      crop: { x: 0, y: 218, width: 1000, height: 563 },
      upscaled: true,
    });
  });

  it("handles odd sizes and extreme ratios", () => {
    expect(plan(size(1001, 667), { mode: "fill", width: 300, height: 300 }).crop).toEqual({
      x: 167,
      y: 0,
      width: 667,
      height: 667,
    });
    expect(plan(size(10_000, 10), { mode: "fill", width: 10, height: 10 }).crop).toEqual({
      x: 4995,
      y: 0,
      width: 10,
      height: 10,
    });
  });

  it("needs no crop when the ratios match", () => {
    expect(plan(size(800, 600), { mode: "fill", width: 400, height: 300 })).toEqual({
      width: 400,
      height: 300,
      crop: null,
      upscaled: false,
    });
  });

  it("never crops beyond the source", () => {
    const crop = centeredCrop(size(3, 2), size(1, 1));
    expect(crop).toEqual({ x: 0, y: 0, width: 2, height: 2 });
  });
});

describe("limits", () => {
  it("refuses sizes outside the bounds", () => {
    const bad: ResizeSettings[] = [
      { mode: "pixels", lock: true, side: "width", size: 0 },
      { mode: "pixels", lock: true, side: "width", size: 1.5 },
      { mode: "pixels", lock: false, width: MAX_SIDE + 1, height: 10 },
      { mode: "percent", percent: 0 },
      { mode: "percent", percent: 1001 },
      { mode: "fit", width: Number.NaN, height: 10 },
      { mode: "fill", width: 10, height: -1 },
    ];
    for (const settings of bad) {
      expect(validSettings(settings)).toBe(false);
      expect(planResize(size(100, 100), settings)).toEqual({ ok: false, code: "invalid-settings" });
    }
  });

  it("refuses an output above the side or pixel limit", () => {
    expect(planResize(size(8000, 6000), { mode: "percent", percent: 1000 })).toEqual({
      ok: false,
      code: "output-too-large",
    });
    expect(
      planResize(size(100, 100), { mode: "pixels", lock: false, width: 10_000, height: 10_000 }),
    ).toEqual({ ok: false, code: "output-too-large" });
  });
});
