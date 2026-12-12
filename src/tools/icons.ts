import {
  ArrowRightLeft,
  Barcode,
  Cake,
  CalendarPlus,
  CalendarRange,
  Clock,
  Diff,
  FileImage,
  LetterText,
  Scaling,
  Timer,
  WholeWord,
  Wrench,
} from "lucide";
import type { AnyIcon } from "../components/core/icon";
import { calculator, exifRemove, qr } from "../icons";

/**
 * The 24 px glyphs tools may use: an Avelqor icon where the
 * supplied set has one, else a Lucide icon keyed by its Lucide name.
 * Add a tool's icon here in the same change as its tool.ts. Render tool icons from .astro
 * (no client JS): an island that imports this map bundles every icon in it.
 */
export const TOOL_ICONS = {
  wrench: Wrench,
  calculator,
  qr,
  "exif-remove": exifRemove,
  // Reserved for HEIC to JPG: the image resizer must use a different icon.
  "file-image": FileImage,
  // The image resizer: no supplied tile has a resize glyph yet, so the glyph sits on
  // the image plate.
  scaling: Scaling,
  // The image format converters: one glyph for the hub and every pair page, on the
  // supplied convert tile.
  "arrow-right-left": ArrowRightLeft,
  // The time card calculator.
  clock: Clock,
  // The overtime calculator.
  timer: Timer,
  // The barcode generator.
  barcode: Barcode,
  // The age calculator.
  cake: Cake,
  // The days between dates calculator.
  "calendar-range": CalendarRange,
  // The days from today calculator.
  "calendar-plus": CalendarPlus,
  // The word counter.
  "whole-word": WholeWord,
  // Text compare.
  diff: Diff,
  // Number to words.
  "letter-text": LetterText,
} as const satisfies Readonly<Record<string, AnyIcon>>;

export type ToolIconName = keyof typeof TOOL_ICONS;
