// The image converter on the shared pipeline: the plan keeps the
// source size, so nothing is resized and pica stays out of this Worker. Shared by the Worker
// (worker.ts), the page fallback and the island.
import type { OutputOptions, PlanFn } from "../../lib/image/pipeline";
import type { ImageOps } from "../../lib/image/serve";

/** Settings beyond the output options: the sizes of an ICO. */
export interface ConvertParams {
  readonly icoSizes?: readonly number[];
}

/** The converter's plan never fails. */
export type ConvertCode = never;

export type ConverterOps = ImageOps<ConvertParams, ConvertCode>;

/** Quality bounds of JPG and WebP output, as in HEIC to JPG. */
export const QUALITY_MIN = 0.5;
export const QUALITY_MAX = 1;
export const DEFAULT_QUALITY = 0.92;

/** The output size is the upright source size: a conversion, not a resize. */
export const keepSize: PlanFn<ConvertParams, ConvertCode> = (source) => ({
  ok: true,
  value: { width: source.width, height: source.height, crop: null, upscaled: false },
});

/** Output options for `format` with a quality clamped to the bounds and rounded to two decimals. */
export function outputOf(format: OutputOptions["format"], quality: number): OutputOptions {
  const clamped = Number.isFinite(quality)
    ? Math.min(QUALITY_MAX, Math.max(QUALITY_MIN, quality))
    : DEFAULT_QUALITY;
  return { format, quality: Math.round(clamped * 100) / 100 };
}
