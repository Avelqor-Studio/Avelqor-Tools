// Avelqor tool and category icons: the supplied 32×32 two-plate set
// (RULES.md, icons.json), copied byte for byte into ./svg/ after the conformance check. Colors come
// from the `.ti` rules in src/styles/tool-icons.css and the category tokens: the
// files hold classes, never colors. No tool or category icon mirrors in right-to-left layouts.
// Tiles for registered tools and for the hubs in use; a tool adds its tile in the same change as
// its tool.ts. Categories without a tile (developer, pdf) keep the fallback: no category plate (a
// category color never appears without its icon). The pdf tile waits in ./prepared/ until that hub
// gets its first tool. The school hub's tile is the supplied `education.svg`, kept as supplied, so
// its class is `ti-education`.
import type { CategoryId } from "../tools/types";
import ageCalculator from "./svg/age-calculator.svg?raw";
import averageCalculator from "./svg/average-calculator.svg?raw";
import barcodeGenerator from "./svg/barcode-generator.svg?raw";
import breakEvenCalculator from "./svg/break-even-calculator.svg?raw";
import business from "./svg/business.svg?raw";
import compoundInterest from "./svg/compound-interest.svg?raw";
import daysBetweenDates from "./svg/days-between-dates.svg?raw";
import daysFromToday from "./svg/days-from-today.svg?raw";
import dividendCalculator from "./svg/dividend-calculator.svg?raw";
import education from "./svg/education.svg?raw";
import exifRemove from "./svg/exif-remove.svg?raw";
import finance from "./svg/finance.svg?raw";
import gpaCalculator from "./svg/gpa-calculator.svg?raw";
import gradeCalculator from "./svg/grade-calculator.svg?raw";
import image from "./svg/image.svg?raw";
import imageConvert from "./svg/image-convert.svg?raw";
import imageResize from "./svg/image-resize.svg?raw";
import inflationCalculator from "./svg/inflation-calculator.svg?raw";
import investmentCalculator from "./svg/investment-calculator.svg?raw";
import loanCalculator from "./svg/loan-calculator.svg?raw";
import markupCalculator from "./svg/markup-calculator.svg?raw";
import numberToWords from "./svg/number-to-words.svg?raw";
import overtimeCalculator from "./svg/overtime-calculator.svg?raw";
import profitMarginCalculator from "./svg/profit-margin-calculator.svg?raw";
import qr from "./svg/qr.svg?raw";
import qrGenerator from "./svg/qr-generator.svg?raw";
import qrVcard from "./svg/qr-vcard.svg?raw";
import qrWifi from "./svg/qr-wifi.svg?raw";
import retirementCalculator from "./svg/retirement-calculator.svg?raw";
import roiCalculator from "./svg/roi-calculator.svg?raw";
import savingsGoalCalculator from "./svg/savings-goal-calculator.svg?raw";
import text from "./svg/text.svg?raw";
import textCompare from "./svg/text-compare.svg?raw";
import time from "./svg/time.svg?raw";
import timeCardCalculator from "./svg/time-card-calculator.svg?raw";
import vatCalculator from "./svg/vat-calculator.svg?raw";
import wordCounter from "./svg/word-counter.svg?raw";

/** Tool tiles by key; `ToolMeta.tile` names one. */
export const TOOL_TILES = {
  "age-calculator": ageCalculator,
  "days-between-dates": daysBetweenDates,
  "days-from-today": daysFromToday,
  "word-counter": wordCounter,
  "text-compare": textCompare,
  "number-to-words": numberToWords,
  "grade-calculator": gradeCalculator,
  "gpa-calculator": gpaCalculator,
  "average-calculator": averageCalculator,
  "barcode-generator": barcodeGenerator,
  "break-even-calculator": breakEvenCalculator,
  "compound-interest": compoundInterest,
  "exif-remove": exifRemove,
  "image-convert": imageConvert,
  "image-resize": imageResize,
  "inflation-calculator": inflationCalculator,
  "investment-calculator": investmentCalculator,
  "dividend-calculator": dividendCalculator,
  "loan-calculator": loanCalculator,
  "markup-calculator": markupCalculator,
  "overtime-calculator": overtimeCalculator,
  "profit-margin-calculator": profitMarginCalculator,
  "qr-generator": qrGenerator,
  "qr-vcard": qrVcard,
  "qr-wifi": qrWifi,
  "retirement-calculator": retirementCalculator,
  "roi-calculator": roiCalculator,
  "savings-goal-calculator": savingsGoalCalculator,
  "time-card-calculator": timeCardCalculator,
  "vat-calculator": vatCalculator,
} as const satisfies Readonly<Record<string, string>>;

export type ToolTileName = keyof typeof TOOL_TILES;

/** Category tiles; a category missing here has no supplied tile. */
export const CATEGORY_TILES: Readonly<Partial<Record<CategoryId, string>>> = {
  finance,
  business,
  image,
  qr,
  text,
  time,
  school: education,
};

/**
 * The tile as inline SVG at `size` px, decorative: `aria-hidden` and `focusable="false"` added to
 * the supplied root (the tool's or category's name is always shown as text beside it).
 */
export function tileMarkup(svg: string, size: number): string {
  return svg.replace(
    /^<svg /,
    `<svg width="${size}" height="${size}" aria-hidden="true" focusable="false" `,
  );
}
