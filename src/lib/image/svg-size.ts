// An SVG's own size and the output size the user picks. Pure, so the
// island can read it when a file is added, without a DOM. The size comes from the root element's
// `width` and `height` in absolute units (CSS: 96 px per inch), else its `viewBox`; relative units
// (%, em, ex) count as absent.
import { MAX_DECODE_PIXELS, pixelCount, SVG_MAX_SIDE } from "./limits";
import type { Size } from "./pixels";

/** Bytes read to find the root element; any prolog and the `<svg …>` tag fit. */
export const SVG_HEAD_BYTES = 64 * 1024;

const PX_PER_UNIT: Readonly<Record<string, number>> = {
  "": 1,
  px: 1,
  pt: 96 / 72,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
  q: 96 / 101.6,
};

/** A length in px, or null for a missing, relative or invalid one. */
function length(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = /^\s*([+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(value);
  if (!match) return null;
  const unit = PX_PER_UNIT[(match[2] ?? "").toLowerCase()];
  const number = Number(match[1]);
  return unit !== undefined && number > 0 && Number.isFinite(number) ? number * unit : null;
}

/** The attributes of the root `<svg>` start tag in `text`, or null when there is none. */
function rootAttributes(text: string): Map<string, string> | null {
  // Skip the prolog: declaration, comments, doctype (with an internal subset), whitespace.
  const prolog = /^(?:﻿)?(?:\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>)*/i;
  const start = prolog.exec(text)?.[0].length ?? 0;
  const tag = /^<svg(\s[^>]*)?\/?>/.exec(text.slice(start));
  if (!tag) return null;
  const attributes = new Map<string, string>();
  for (const [, name = "", , double, single] of (tag[1] ?? "").matchAll(
    /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g,
  )) {
    attributes.set(name.toLowerCase(), double ?? single ?? "");
  }
  return attributes;
}

/** The SVG's own size in px, rounded, or null when it gives none (the user then sets a width). */
export function svgSize(text: string): Size | null {
  const attributes = rootAttributes(text);
  if (!attributes) return null;
  const box = (attributes.get("viewbox") ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const [, , boxWidth = Number.NaN, boxHeight = Number.NaN] = box;
  const ratio = box.length === 4 && boxWidth > 0 && boxHeight > 0 ? boxWidth / boxHeight : null;
  let width = length(attributes.get("width"));
  let height = length(attributes.get("height"));
  if (width === null && height === null && ratio !== null) {
    width = boxWidth;
    height = boxHeight;
  } else if (width !== null && height === null && ratio !== null) {
    height = width / ratio;
  } else if (height !== null && width === null && ratio !== null) {
    width = height * ratio;
  }
  if (width === null || height === null) return null;
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

/** How the output size is chosen: a scale of the SVG's own size, or a width in px. */
export type SvgChoice =
  | { readonly mode: "scale"; readonly scale: number }
  | { readonly mode: "width"; readonly width: number };

export type SvgSizeCode =
  /** Scale chosen, but the SVG has no size of its own. */
  | "svg-no-size"
  /** Above SVG_MAX_SIDE on a side or MAX_DECODE_PIXELS. */
  | "svg-too-large";

/**
 * The output size for an SVG of `own` size (null: none of its own). A width keeps the SVG's
 * proportions; without them, a square.
 */
export function svgOutputSize(
  own: Size | null,
  choice: SvgChoice,
):
  | { readonly ok: true; readonly value: Size }
  | { readonly ok: false; readonly code: SvgSizeCode } {
  let size: Size;
  if (choice.mode === "scale") {
    if (!own) return { ok: false, code: "svg-no-size" };
    size = {
      width: Math.max(1, Math.round(own.width * choice.scale)),
      height: Math.max(1, Math.round(own.height * choice.scale)),
    };
  } else {
    const height = own ? Math.round((choice.width * own.height) / own.width) : choice.width;
    size = { width: choice.width, height: Math.max(1, height) };
  }
  const tooLarge =
    size.width > SVG_MAX_SIDE ||
    size.height > SVG_MAX_SIDE ||
    pixelCount(size.width, size.height) > MAX_DECODE_PIXELS;
  return tooLarge ? { ok: false, code: "svg-too-large" } : { ok: true, value: size };
}
