// Image resizer: the dimension math of every mode. Pure and integer-exact:
// a derived side is round(a × b ÷ c) of whole pixels, never a chain of floating-point scales, so
// the same inputs give the same size in every browser and in the build's worked example.
import { MAX_DECODE_PIXELS } from "../../lib/image/limits";
import type { Rect, Size } from "../../lib/image/pixels";

export type { Rect, Size };

/** Width or height a user may type, in pixels: 1 to MAX_SIDE. */
export const MAX_SIDE = 30_000;
/** Percentage bounds (whole percent). 1000 % is a tenfold enlargement. */
export const PERCENT_MIN = 1;
export const PERCENT_MAX = 1000;

export type ResizeMode = "pixels" | "percent" | "fit" | "fill";

export type ResizeSettings =
  /** Aspect lock on: one side is typed, the other follows each image's own ratio. */
  | {
      readonly mode: "pixels";
      readonly lock: true;
      readonly side: "width" | "height";
      readonly size: number;
    }
  /** Aspect lock off: exactly width × height, stretched if the ratio differs. */
  | {
      readonly mode: "pixels";
      readonly lock: false;
      readonly width: number;
      readonly height: number;
    }
  | { readonly mode: "percent"; readonly percent: number }
  /** The largest size that fits inside width × height, ratio kept. */
  | { readonly mode: "fit"; readonly width: number; readonly height: number }
  /** Exactly width × height: the source is cropped to that ratio around its center. */
  | { readonly mode: "fill"; readonly width: number; readonly height: number };

export interface ResizePlan extends Size {
  /** The part of the source that is resized; null means all of it. */
  readonly crop: Rect | null;
  /** The output has more pixels along a side than the source part it comes from. */
  readonly upscaled: boolean;
}

export type PlanCode =
  /** A typed size or percentage outside its bounds, or not a whole number. */
  | "invalid-settings"
  /** The output would be above MAX_SIDE on a side or above the decode pixel limit in area. */
  | "output-too-large";

export type PlanResult =
  | { readonly ok: true; readonly value: ResizePlan }
  | { readonly ok: false; readonly code: PlanCode };

const isWhole = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;
const validSide = (value: number) => isWhole(value, 1, MAX_SIDE);

/** round(a × b ÷ c), at least 1. Exact for every product below 2^53 (30,000² × 30,000 is). */
export function scaleSide(a: number, b: number, c: number): number {
  return Math.max(1, Math.round((a * b) / c));
}

/** True when every typed number of `settings` is within its bounds. */
export function validSettings(settings: ResizeSettings): boolean {
  switch (settings.mode) {
    case "pixels":
      return settings.lock
        ? validSide(settings.size)
        : validSide(settings.width) && validSide(settings.height);
    case "percent":
      return isWhole(settings.percent, PERCENT_MIN, PERCENT_MAX);
    default:
      return validSide(settings.width) && validSide(settings.height);
  }
}

/**
 * The centered crop of `source` with the ratio of `target` ("crop to fill"): the full
 * height of a wider source, or the full width of a taller one. A half-pixel offset rounds down.
 */
export function centeredCrop(source: Size, target: Size): Rect {
  const { width: sw, height: sh } = source;
  if (sw * target.height > sh * target.width) {
    const width = Math.min(sw, scaleSide(sh, target.width, target.height));
    return { x: Math.floor((sw - width) / 2), y: 0, width, height: sh };
  }
  const height = Math.min(sh, scaleSide(sw, target.height, target.width));
  return { x: 0, y: Math.floor((sh - height) / 2), width: sw, height };
}

/** Output size (and crop) of the mode, before any limit is checked. */
function sizeFor(source: Size, settings: ResizeSettings): Size & { readonly crop: Rect | null } {
  const { width: sw, height: sh } = source;
  switch (settings.mode) {
    case "pixels":
      if (!settings.lock) return { width: settings.width, height: settings.height, crop: null };
      return settings.side === "width"
        ? { width: settings.size, height: scaleSide(sh, settings.size, sw), crop: null }
        : { width: scaleSide(sw, settings.size, sh), height: settings.size, crop: null };
    case "percent":
      return {
        width: scaleSide(sw, settings.percent, 100),
        height: scaleSide(sh, settings.percent, 100),
        crop: null,
      };
    case "fit":
      // Width-limited when the source is at least as wide as the box, relative to its height.
      return sw * settings.height >= sh * settings.width
        ? { width: settings.width, height: scaleSide(sh, settings.width, sw), crop: null }
        : { width: scaleSide(sw, settings.height, sh), height: settings.height, crop: null };
    case "fill": {
      const target = { width: settings.width, height: settings.height };
      const crop = centeredCrop(source, target);
      const whole = crop.width === sw && crop.height === sh;
      return { ...target, crop: whole ? null : crop };
    }
  }
}

/** The output size of `source` (already upright) under `settings`, or why there is none. */
export function planResize(source: Size, settings: ResizeSettings): PlanResult {
  const validSource = [source.width, source.height].every(
    (side) => Number.isInteger(side) && side > 0,
  );
  if (!validSource || !validSettings(settings)) return { ok: false, code: "invalid-settings" };
  const { width, height, crop } = sizeFor(source, settings);
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_DECODE_PIXELS) {
    return { ok: false, code: "output-too-large" };
  }
  const from = crop ?? source;
  const upscaled = width > from.width || height > from.height;
  return { ok: true, value: { width, height, crop, upscaled } };
}
