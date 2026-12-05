// The image resizer on the shared image pipeline:
// what it accepts, its output options and its plan, shared by the Worker (worker.ts), the page
// fallback and the island.
import type { CanvasFormat } from "../../lib/image/formats";
import type { OutputOptions, PlanFn } from "../../lib/image/pipeline";
import type { ImageOps } from "../../lib/image/serve";
import { failure } from "../../lib/worker/protocol";
import { type PlanCode, planResize, type ResizeSettings } from "./logic";

/** JPG, PNG and WebP. HEIC is refused with its own message. */
export const RESIZER_ACCEPT: readonly CanvasFormat[] = ["jpeg", "png", "webp"];

export type OutputChoice = CanvasFormat | "same";

/** Quality bounds of JPG and WebP output, as in HEIC to JPG. */
export const QUALITY_MIN = 0.5;
export const QUALITY_MAX = 1;
export const DEFAULT_OUTPUT: OutputOptions = { format: "same", quality: 0.92 };

/** Output options from any input: unknown format → same as input; quality clamped, two decimals. */
export function normalizeOutput(input: {
  readonly format?: unknown;
  readonly quality?: unknown;
}): OutputOptions {
  const known = ["same", "jpeg", "png", "webp"] as const;
  const format = known.find((choice) => choice === input.format) ?? DEFAULT_OUTPUT.format;
  const raw = typeof input.quality === "number" ? input.quality : Number.NaN;
  const quality = Number.isFinite(raw)
    ? Math.round(Math.min(QUALITY_MAX, Math.max(QUALITY_MIN, raw)) * 100) / 100
    : DEFAULT_OUTPUT.quality;
  return { format, quality };
}

/** planResize as the pipeline's plan. */
export const resizerPlan: PlanFn<ResizeSettings, PlanCode> = (source, settings) => {
  const result = planResize(source, settings);
  return result.ok ? result : failure(result.code, `${source.width} × ${source.height}`);
};

export type ResizerOps = ImageOps<ResizeSettings, PlanCode>;
