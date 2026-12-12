// One layout for every output: the page preview, the SVG file and the PNG raster all draw these
// rectangles and labels, in pixels, so the three never differ.
import type { Barcode } from "./types";

export interface BarcodeSize {
  /** Pixels per module: the width of the narrowest bar. */
  readonly moduleWidth: number;
  /** Pixels from the top of the bars to the bottom of the short bars. */
  readonly height: number;
  /** Whether the human-readable text is drawn under the bars. */
  readonly text: boolean;
}

interface BarRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface TextLabel {
  readonly text: string;
  /** Horizontal centre and the alphabetic baseline, in pixels. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

export interface BarcodeLayout {
  /** The CSS font list of the labels, carried here so a renderer needs no other import. */
  readonly font: string;
  /** Bars and text, and the background: always black on white, whatever the page theme. */
  readonly ink: string;
  readonly paper: string;
  readonly width: number;
  readonly height: number;
  readonly bars: readonly BarRect[];
  readonly labels: readonly TextLabel[];
}

/** System monospace fonts: every digit the same width, so a digit sits over its own symbol. */
const INK = "#000";
const PAPER = "#fff";
const FONT_FAMILY = "ui-monospace, Menlo, Consolas, 'Liberation Mono', monospace";
/** The advance of a monospace character, as a share of the font size (0.6 in the fonts above). */
const ADVANCE = 0.6;
/** Text size in modules: a digit (6 modules wide at 0.6 em) fits its 7-module symbol. */
const TEXT_MODULES = 10;
/** White above and below the bars, in modules. */
const MARGIN_MODULES = 2;

/** Rounds to 1/100 px, so the SVG carries no float noise. */
const px = (value: number) => Math.round(value * 100) / 100;

export function layoutBarcode(barcode: Barcode, size: BarcodeSize): BarcodeLayout {
  const w = size.moduleWidth;
  const margin = MARGIN_MODULES * w;
  const width = barcode.modules.length * w;

  let fontSize = TEXT_MODULES * w;
  if (barcode.type === "code128") {
    // The text must fit the image width, quiet zones included: shrink it when the bars are narrower.
    const label = barcode.labels[0]?.text ?? "";
    fontSize = Math.min(fontSize, width / Math.max(1, label.length * ADVANCE));
  }
  const textHeight = size.text ? fontSize : 0;
  const height = margin + size.height + textHeight + margin;
  const longBottom = size.text ? size.height + fontSize / 2 : size.height;

  const isLong = (module: number) =>
    barcode.long.some(([from, to]) => module >= from && module < to);
  const bars: BarRect[] = [];
  const modules = barcode.modules;
  for (let i = 0; i < modules.length; i++) {
    if (modules[i] !== 1) continue;
    let end = i + 1;
    while (end < modules.length && modules[end] === 1) end += 1;
    bars.push({
      x: i * w,
      y: margin,
      width: (end - i) * w,
      height: isLong(i) ? longBottom : size.height,
    });
    i = end - 1;
  }

  const labels: TextLabel[] = size.text
    ? barcode.labels.map((label) => ({
        text: label.text,
        x: px(label.center * w),
        y: px(margin + size.height + fontSize * 0.85),
        size: px(fontSize),
      }))
    : [];
  return { font: FONT_FAMILY, ink: INK, paper: PAPER, width, height: px(height), bars, labels };
}

const escapeXml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Every bar as one SVG path: a rectangle per run of bar modules. */
export const barsPath = (layout: BarcodeLayout): string =>
  layout.bars
    .map((bar) => `M${bar.x} ${bar.y}h${bar.width}v${px(bar.height)}h${-bar.width}z`)
    .join("");

/** The layout as a standalone SVG file: black bars and text on a white background. */
export function barcodeSvg(layout: BarcodeLayout, title: string): string {
  const path = barsPath(layout);
  const text = layout.labels
    .map(
      (label) =>
        `<text x="${label.x}" y="${label.y}" font-size="${label.size}">${escapeXml(label.text)}</text>`,
    )
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" ` +
    `viewBox="0 0 ${layout.width} ${layout.height}" role="img">` +
    `<title>${escapeXml(title)}</title>` +
    `<rect width="100%" height="100%" fill="${layout.paper}"/>` +
    `<path fill="${layout.ink}" d="${path}"/>` +
    (text
      ? `<g fill="${layout.ink}" font-family="${layout.font}" text-anchor="middle">${text}</g>`
      : "") +
    `</svg>\n`
  );
}
