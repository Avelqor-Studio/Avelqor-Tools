import { describe, expect, it } from "vitest";
import { colourOf, flattenOnWhite, iccSpace, P3_TO_SRGB, p3ToSrgb, unpremultiply } from "./colour";
import { openPrimary } from "./decode";
import { fixture, loadLibheif } from "./test-libheif";

// Reference conversion in floating point, straight from the formulas the LUTs implement: sRGB
// EOTF/OETF (IEC 61966-2-1) and the CSS Color 4 matrices (colour.ts).
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
function reference(r: number, g: number, b: number): number[] {
  const lin = [r, g, b].map((v) => toLinear(v / 255));
  return P3_TO_SRGB.map((row) => {
    const value = row.reduce((sum, m, i) => sum + m * (lin[i] ?? 0), 0);
    return Math.round(toSrgb(Math.min(1, Math.max(0, value))) * 255);
  });
}

function convert(...rgb: number[]): number[] {
  const rgba = new Uint8ClampedArray([...rgb, 255]);
  p3ToSrgb(rgba);
  return [...rgba];
}

/** A minimal RGB matrix/TRC ICC profile: header, tag table, three XYZ and three TRC tags. */
function icc(
  colorants: readonly number[],
  trc: { type: "para"; params: readonly number[] } | { type: "curv"; values: readonly number[] },
  space = "RGB ",
): Uint8Array {
  const tags: [string, Uint8Array][] = [];
  const s15 = (view: DataView, at: number, v: number) => view.setInt32(at, Math.round(v * 65536));
  ["rXYZ", "gXYZ", "bXYZ"].forEach((name, k) => {
    const data = new Uint8Array(20);
    const view = new DataView(data.buffer);
    data.set(new TextEncoder().encode("XYZ "));
    for (let i = 0; i < 3; i++) s15(view, 8 + 4 * i, colorants[3 * k + i] ?? 0);
    tags.push([name, data]);
  });
  const curve =
    trc.type === "para"
      ? new Uint8Array(12 + 4 * trc.params.length)
      : new Uint8Array(12 + 2 * trc.values.length);
  const curveView = new DataView(curve.buffer);
  curve.set(new TextEncoder().encode(trc.type));
  if (trc.type === "para") {
    curveView.setUint16(8, trc.params.length === 5 ? 3 : 4);
    for (const [i, p] of trc.params.entries()) s15(curveView, 12 + 4 * i, p);
  } else {
    curveView.setUint32(8, trc.values.length);
    for (const [i, v] of trc.values.entries())
      curveView.setUint16(12 + 2 * i, Math.round(v * 65535));
  }
  for (const name of ["rTRC", "gTRC", "bTRC"]) tags.push([name, curve]);
  const tableEnd = 132 + 12 * tags.length;
  const size = tableEnd + tags.reduce((sum, [, d]) => sum + d.length, 0);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string) => out.set(new TextEncoder().encode(s), at);
  view.setUint32(0, size);
  text(12, "mntr");
  text(16, space);
  text(20, "XYZ ");
  text(36, "acsp");
  view.setUint32(128, tags.length);
  let at = tableEnd;
  tags.forEach(([name, data], i) => {
    text(132 + 12 * i, name);
    view.setUint32(136 + 12 * i, at);
    view.setUint32(140 + 12 * i, data.length);
    out.set(data, at);
    at += data.length;
  });
  return out;
}

// ICC sRGB v4 and Apple Display P3 colorants (colour.ts), and the sRGB parametric curve.
const SRGB = [0.4361, 0.2225, 0.0139, 0.3851, 0.7169, 0.0971, 0.1431, 0.0606, 0.7141];
const P3 = [0.5151, 0.2412, -0.0011, 0.292, 0.6922, 0.0419, 0.1571, 0.0666, 0.7841];
const SRGB_CURVE = {
  type: "para",
  params: [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045],
} as const;

describe("Display P3 → sRGB", () => {
  it("uses the CSS Color 4 linear P3 → linear sRGB matrix", () => {
    // Expected: the product of CSS Color 4's lin_P3_to_XYZ and XYZ_to_lin_sRGB, 7 decimals.
    const expected = [
      [1.2249401, -0.2249404, 0],
      [-0.0420569, 1.0420571, 0],
      [-0.0196376, -0.0786361, 1.0982735],
    ];
    for (const [i, row] of P3_TO_SRGB.entries())
      for (const [j, value] of row.entries())
        expect(value).toBeCloseTo(expected[i]?.[j] ?? Number.NaN, 6);
  });

  it("matches Chromium's own conversion of P3 (200, 100, 50)", () => {
    // Measured in Chromium: a display-p3 ImageData put into an sRGB canvas reads back
    // as (215, 93, 31) in Chromium.
    const [r = 0, g = 0, b = 0] = convert(200, 100, 50);
    expect(Math.abs(r - 215)).toBeLessThanOrEqual(1);
    expect(Math.abs(g - 93)).toBeLessThanOrEqual(1);
    expect(Math.abs(b - 31)).toBeLessThanOrEqual(1);
  });

  it("keeps white, black and greys (same D65 white point) and leaves alpha alone", () => {
    for (const v of [0, 1, 17, 128, 254, 255]) expect(convert(v, v, v)).toEqual([v, v, v, 255]);
    const rgba = new Uint8ClampedArray([10, 20, 30, 77]);
    p3ToSrgb(rgba);
    expect(rgba[3]).toBe(77);
  });

  it("clips out-of-gamut P3 primaries to the sRGB edge", () => {
    // P3 red is sRGB (1.093, -0.227, -0.150) unclipped (CSS Color 4 example), so (255, 0, 0).
    expect(convert(255, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(convert(0, 255, 0)).toEqual([0, 255, 0, 255]);
  });

  it("is within one level of the floating-point conversion everywhere sampled", () => {
    for (let r = 0; r < 256; r += 15)
      for (let g = 0; g < 256; g += 15)
        for (let b = 0; b < 256; b += 15) {
          const got = convert(r, g, b);
          for (const [i, v] of reference(r, g, b).entries())
            expect(Math.abs((got[i] ?? 0) - v)).toBeLessThanOrEqual(1);
        }
  });
});

describe("colour space of a HEIC primary image", () => {
  it("reads nclx: sRGB, Display P3, HDR (PQ, HLG) and others", () => {
    const nclx = (primaries: number, transfer: number) =>
      colourOf({ icc: null, nclx: { primaries, transfer } });
    expect(nclx(1, 13)).toEqual({ space: "srgb", hdr: false });
    expect(nclx(2, 2)).toEqual({ space: "srgb", hdr: false });
    expect(nclx(1, 1)).toEqual({ space: "srgb", hdr: false });
    expect(nclx(12, 13)).toEqual({ space: "display-p3", hdr: false });
    expect(nclx(9, 16)).toEqual({ space: "other", hdr: true });
    expect(nclx(9, 18)).toEqual({ space: "other", hdr: true });
    expect(nclx(9, 14)).toEqual({ space: "other", hdr: false });
    expect(nclx(1, 8)).toEqual({ space: "other", hdr: false }); // linear transfer
    expect(colourOf({ icc: null, nclx: null })).toEqual({ space: "srgb", hdr: false });
  });

  it("recognises the Display P3 ICC profile of display-p3-10bit.heic", () => {
    const opened = openPrimary(loadLibheif(), fixture("display-p3-10bit.heic"));
    if (!opened.ok) throw new Error(opened.code);
    const profile = opened.value.colour.icc;
    opened.value.close();
    expect(profile).not.toBeNull();
    expect(iccSpace(profile ?? new Uint8Array())).toBe("display-p3");
  });

  it("recognises sRGB and Display P3 matrix/TRC profiles, parametric or sampled curves", () => {
    expect(iccSpace(icc(SRGB, SRGB_CURVE))).toBe("srgb");
    expect(iccSpace(icc(P3, SRGB_CURVE))).toBe("display-p3");
    const sampled = Array.from({ length: 1024 }, (_, i) => toLinear(i / 1023));
    expect(iccSpace(icc(P3, { type: "curv", values: sampled }))).toBe("display-p3");
    // Parametric type 4 with e = f = 0 is the same curve.
    expect(iccSpace(icc(P3, { type: "para", params: [...SRGB_CURVE.params, 0, 0] }))).toBe(
      "display-p3",
    );
  });

  it("treats other gamuts, other curves, grey and damaged profiles as other", () => {
    // Adobe RGB (1998) colorants, D50-adapted.
    const adobe = [0.6097, 0.3111, 0.0195, 0.2053, 0.6257, 0.0609, 0.1492, 0.0632, 0.7446];
    expect(iccSpace(icc(adobe, SRGB_CURVE))).toBe("other");
    const gamma22 = Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
    expect(iccSpace(icc(P3, { type: "curv", values: gamma22 }))).toBe("other");
    expect(iccSpace(icc(P3, SRGB_CURVE, "GRAY"))).toBe("other");
    expect(iccSpace(icc(P3, SRGB_CURVE).subarray(0, 200))).toBe("other");
    expect(iccSpace(new Uint8Array(10))).toBe("other");
  });

  it("prefers the ICC profile over nclx when a file has both", () => {
    expect(colourOf({ icc: icc(P3, SRGB_CURVE), nclx: { primaries: 1, transfer: 13 } })).toEqual({
      space: "display-p3",
      hdr: false,
    });
  });
});

describe("alpha for JPG and PNG", () => {
  it("composites straight alpha on white", () => {
    // 50 % red: 255 × 128/255 + 127 = 255 red; green and blue 0 × … + 127 = 127.
    const rgba = new Uint8ClampedArray([255, 0, 0, 128, 0, 0, 0, 0, 10, 20, 30, 255]);
    flattenOnWhite(rgba, false);
    expect([...rgba]).toEqual([255, 127, 127, 255, 255, 255, 255, 255, 10, 20, 30, 255]);
  });

  it("composites premultiplied alpha on white", () => {
    // Premultiplied 50 % red is (128, 0, 0, 128): 128 + 127 = 255, 0 + 127 = 127.
    const rgba = new Uint8ClampedArray([128, 0, 0, 128]);
    flattenOnWhite(rgba, true);
    expect([...rgba]).toEqual([255, 127, 127, 255]);
  });

  it("turns premultiplied into straight alpha for PNG", () => {
    const rgba = new Uint8ClampedArray([64, 32, 0, 128, 0, 0, 0, 0, 9, 9, 9, 255]);
    unpremultiply(rgba);
    // 64 × 255/128 = 127.5 → 128 (round half to even); 32 × 255/128 = 63.75 → 64.
    expect([...rgba]).toEqual([128, 64, 0, 128, 0, 0, 0, 0, 9, 9, 9, 255]);
  });
});
