// Colour handling for HEIC to JPG: which colour space the decoded pixels are in,
// Display P3 → sRGB in the Worker, and alpha for JPG. Output is always untagged sRGB pixels (the
// browser's encoder may add its own generic sRGB profile). libheif decodes YCbCr to RGB but does
// not convert primaries, so P3 pixels written as-is would look dull.

/** The colour information of the primary image, as libheif reports it (`colr` box). */
export interface ColourProfile {
  /** Raw ICC profile (`colr` type `prof`/`rICC`), preferred when present. */
  readonly icc: Uint8Array | null;
  /** nclx code points (ISO/IEC 23091-2, H.273). */
  readonly nclx: { readonly primaries: number; readonly transfer: number } | null;
}

export type ColourSpace = "srgb" | "display-p3" | "other";

export interface Colour {
  readonly space: ColourSpace;
  /** PQ or HLG transfer: converted without tone mapping, so it may look different. */
  readonly hdr: boolean;
}

// H.273 code points. Primaries: 1 BT.709 (= sRGB), 2 unspecified, 12 SMPTE EG 432-1 (Display P3).
// Transfer: 16 PQ (SMPTE ST 2084), 18 HLG; the SDR curves read as sRGB: 1 and 6 (BT.709/601),
// 2 unspecified, 13 sRGB, 14 and 15 (BT.2020, same curve as BT.709).
const SRGB_PRIMARIES = new Set([1, 2]);
const P3_PRIMARIES = 12;
const HDR_TRANSFERS = new Set([16, 18]);
const SDR_TRANSFERS = new Set([1, 2, 6, 13, 14, 15]);

function fromNclx(nclx: { primaries: number; transfer: number }): Colour {
  if (HDR_TRANSFERS.has(nclx.transfer)) return { space: "other", hdr: true };
  if (!SDR_TRANSFERS.has(nclx.transfer)) return { space: "other", hdr: false };
  if (SRGB_PRIMARIES.has(nclx.primaries)) return { space: "srgb", hdr: false };
  if (nclx.primaries === P3_PRIMARIES) return { space: "display-p3", hdr: false };
  return { space: "other", hdr: false };
}

/** The colour space of a profile: ICC first, then nclx; neither means sRGB (HEIF default). */
export function colourOf(profile: ColourProfile): Colour {
  if (profile.icc) return { space: iccSpace(profile.icc), hdr: false };
  if (profile.nclx) return fromNclx(profile.nclx);
  return { space: "srgb", hdr: false };
}

// Colorants (rXYZ, gXYZ, bXYZ, D50-adapted, ICC.1:2022 §9.2) of the two RGB spaces we recognise.
// sRGB: the ICC sRGB v4 profile (sRGB_v4_ICC_preference.icc). Display P3: Apple's Display P3
// profile, the values the heic.fyi display-p3-10bit.heic profile carries.
const COLORANTS: ReadonlyArray<readonly [ColourSpace, readonly number[]]> = [
  ["srgb", [0.4361, 0.2225, 0.0139, 0.3851, 0.7169, 0.0971, 0.1431, 0.0606, 0.7141]],
  ["display-p3", [0.5151, 0.2412, -0.0011, 0.292, 0.6922, 0.0419, 0.1571, 0.0666, 0.7841]],
];
const COLORANT_TOLERANCE = 0.003;
// sRGB transfer as an ICC parametric curve, function type 3 (ICC.1:2022 §10.18):
// g = 2.4, a = 1/1.055, b = 0.055/1.055, c = 1/12.92, d = 0.04045.
const SRGB_PARA = [2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045];
const CURVE_TOLERANCE = 0.002;
const TRC_SAMPLE_TOLERANCE = 0.001;

const ascii = (view: DataView, at: number) =>
  String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
const s15 = (view: DataView, at: number) => view.getInt32(at) / 65536;

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);

/** True when a TRC tag is the sRGB curve: `para` type 3 (or 4 with e = f = 0), or a sampled `curv`. */
function isSrgbCurve(view: DataView, at: number, length: number): boolean {
  const type = ascii(view, at);
  if (type === "para") {
    const fn = view.getUint16(at + 8);
    if (fn !== 3 && fn !== 4) return false;
    const params = Array.from({ length: fn === 3 ? 5 : 7 }, (_, i) => s15(view, at + 12 + 4 * i));
    const offsets = params.slice(5);
    if (offsets.some((value) => Math.abs(value) > CURVE_TOLERANCE)) return false;
    return SRGB_PARA.every((p, i) => Math.abs((params[i] ?? Number.NaN) - p) <= CURVE_TOLERANCE);
  }
  if (type === "curv") {
    const count = view.getUint32(at + 8);
    if (count < 2 || 12 + 2 * count > length) return false;
    for (let i = 0; i < count; i++) {
      const value = view.getUint16(at + 12 + 2 * i) / 65535;
      if (Math.abs(value - srgbToLinear(i / (count - 1))) > TRC_SAMPLE_TOLERANCE) return false;
    }
    return true;
  }
  return false;
}

/**
 * The space of an RGB matrix/TRC ICC profile whose colorants match sRGB or Display P3 and whose
 * three curves are the sRGB curve; anything else (LUT profiles, other gamuts, gamma 2.2, damaged
 * bytes) is "other" and converted unchanged.
 */
export function iccSpace(icc: Uint8Array): ColourSpace {
  const view = new DataView(icc.buffer, icc.byteOffset, icc.byteLength);
  if (icc.byteLength < 132 || ascii(view, 36) !== "acsp") return "other";
  if (ascii(view, 16) !== "RGB " || ascii(view, 20) !== "XYZ ") return "other";
  const count = view.getUint32(128);
  if (132 + 12 * count > icc.byteLength) return "other";
  const tags = new Map<string, { at: number; length: number }>();
  for (let i = 0; i < count; i++) {
    const entry = 132 + 12 * i;
    const at = view.getUint32(entry + 4);
    const length = view.getUint32(entry + 8);
    if (at + length > icc.byteLength || length < 12) return "other";
    tags.set(ascii(view, entry), { at, length });
  }
  const colorants: number[] = [];
  for (const name of ["rXYZ", "gXYZ", "bXYZ"]) {
    const tag = tags.get(name);
    if (!tag || tag.length < 20 || ascii(view, tag.at) !== "XYZ ") return "other";
    colorants.push(s15(view, tag.at + 8), s15(view, tag.at + 12), s15(view, tag.at + 16));
  }
  for (const name of ["rTRC", "gTRC", "bTRC"]) {
    const tag = tags.get(name);
    if (!tag || !isSrgbCurve(view, tag.at, tag.length)) return "other";
  }
  const match = COLORANTS.find(([, ref]) =>
    ref.every((value, i) => Math.abs((colorants[i] ?? Number.NaN) - value) <= COLORANT_TOLERANCE),
  );
  return match?.[0] ?? "other";
}

// Linear Display P3 → linear sRGB, both D65: XYZ_to_lin_sRGB × lin_P3_to_XYZ from CSS Color 4
// §18 "Sample code for color conversions" (w3.org/TR/css-color-4/#color-conversion-code).
const LIN_P3_TO_XYZ = [
  [608311 / 1250200, 189793 / 714400, 198249 / 1000160],
  [35783 / 156275, 247089 / 357200, 198249 / 2500400],
  [0, 32229 / 714400, 5220557 / 5000800],
];
const XYZ_TO_LIN_SRGB = [
  [3.2409699419045226, -1.537383177570094, -0.4986107602930034],
  [-0.9692436362808796, 1.8759675015077202, 0.04155505740717559],
  [0.05563007969699366, -0.20397695888897652, 1.0569715142428786],
];
export const P3_TO_SRGB: readonly (readonly number[])[] = XYZ_TO_LIN_SRGB.map((row) =>
  [0, 1, 2].map((col) =>
    row.reduce((sum, value, k) => sum + value * (LIN_P3_TO_XYZ[k]?.[col] ?? 0), 0),
  ),
);

/** sRGB-encoded 8-bit value → linear, per channel value. */
const DECODE = Float32Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
/** Linear in [0, 1] at ENCODE_STEPS → sRGB-encoded 8-bit (max error ~0.2 of a level). */
const ENCODE_STEPS = 16_384;
const ENCODE = Uint8Array.from({ length: ENCODE_STEPS + 1 }, (_, i) =>
  Math.round(linearToSrgb(i / ENCODE_STEPS) * 255),
);

const encode = (linear: number) =>
  ENCODE[Math.round(Math.min(1, Math.max(0, linear)) * ENCODE_STEPS)] ?? 0;

/** Converts RGBA pixels from Display P3 to sRGB in place; out-of-gamut colours are clipped. */
export function p3ToSrgb(rgba: Uint8ClampedArray): void {
  const [m0 = [], m1 = [], m2 = []] = P3_TO_SRGB;
  const [a = 0, b = 0, c = 0] = m0;
  const [d = 0, e = 0, f = 0] = m1;
  const [g = 0, h = 0, k = 0] = m2;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = DECODE[rgba[i] ?? 0] ?? 0;
    const gr = DECODE[rgba[i + 1] ?? 0] ?? 0;
    const bl = DECODE[rgba[i + 2] ?? 0] ?? 0;
    rgba[i] = encode(a * r + b * gr + c * bl);
    rgba[i + 1] = encode(d * r + e * gr + f * bl);
    rgba[i + 2] = encode(g * r + h * gr + k * bl);
  }
}

/** Composites RGBA pixels on white and makes them opaque (JPG has no alpha). */
export function flattenOnWhite(rgba: Uint8ClampedArray, premultiplied: boolean): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] ?? 255;
    if (alpha === 255) continue;
    const white = 255 - alpha;
    for (let j = i; j < i + 3; j++) {
      const colour = rgba[j] ?? 0;
      rgba[j] = premultiplied ? colour + white : (colour * alpha) / 255 + white;
    }
    rgba[i + 3] = 255;
  }
}

/** Turns premultiplied RGBA into straight alpha, as ImageData expects (PNG keeps alpha). */
export function unpremultiply(rgba: Uint8ClampedArray): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] ?? 255;
    if (alpha === 255 || alpha === 0) continue;
    for (let j = i; j < i + 3; j++) rgba[j] = ((rgba[j] ?? 0) * 255) / alpha;
  }
}
