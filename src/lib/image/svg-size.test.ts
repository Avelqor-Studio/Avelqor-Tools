import { describe, expect, it } from "vitest";
import { svgOutputSize, svgSize } from "./svg-size";

// An SVG's own size and the output size: absolute units at 96 px per inch, else the
// viewBox; relative units count as absent.
describe("svgSize", () => {
  it.each([
    ['<svg width="300" height="150"/>', { width: 300, height: 150 }],
    ['<svg width="300px" height="1.5in">', { width: 300, height: 144 }],
    ['<svg width="210mm" height="297mm">', { width: 794, height: 1123 }],
    ['<svg width="72pt" height="6pc">', { width: 96, height: 96 }],
    ['<svg viewBox="0 0 24 24">', { width: 24, height: 24 }],
    ['<svg viewBox="0,0,200,100" width="400">', { width: 400, height: 200 }],
    ["<svg height='50' viewBox='0 0 200 100'>", { width: 100, height: 50 }],
    ['<svg width="100%" height="100%" viewBox="0 0 64 32">', { width: 64, height: 32 }],
    [
      '﻿<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg [ <!ENTITY a "b"> ]>\n<svg\n  xmlns="http://www.w3.org/2000/svg"\n  WIDTH="10" height="20">',
      { width: 10, height: 20 },
    ],
  ])("%s", (text, size) => {
    expect(svgSize(text)).toEqual(size);
  });

  it.each([
    "<svg>",
    '<svg width="10em" height="5em">',
    '<svg width="-4" height="4">',
    '<svg viewBox="0 0 0 10">',
    "<html><svg width='1' height='1'></svg></html>",
  ])("gives no size for %s", (text) => {
    expect(svgSize(text)).toBeNull();
  });
});

describe("svgOutputSize", () => {
  const own = { width: 300, height: 150 };

  it("scales the own size, or sets a width keeping the proportions", () => {
    expect(svgOutputSize(own, { mode: "scale", scale: 2 })).toEqual({
      ok: true,
      value: { width: 600, height: 300 },
    });
    expect(svgOutputSize(own, { mode: "width", width: 1001 })).toEqual({
      ok: true,
      value: { width: 1001, height: 501 },
    });
    expect(svgOutputSize(null, { mode: "width", width: 512 })).toEqual({
      ok: true,
      value: { width: 512, height: 512 },
    });
  });

  it("needs an own size to scale, and refuses sizes past the limits", () => {
    expect(svgOutputSize(null, { mode: "scale", scale: 1 })).toEqual({
      ok: false,
      code: "svg-no-size",
    });
    expect(svgOutputSize({ width: 3000, height: 3000 }, { mode: "scale", scale: 3 })).toEqual({
      ok: false,
      code: "svg-too-large",
    });
    // 8,192 × 8,192 is within the side limit but over 50 megapixels.
    expect(svgOutputSize(null, { mode: "width", width: 8192 })).toEqual({
      ok: false,
      code: "svg-too-large",
    });
    expect(svgOutputSize({ width: 100, height: 1 }, { mode: "width", width: 8192 })).toEqual({
      ok: true,
      value: { width: 8192, height: 82 },
    });
  });
});
