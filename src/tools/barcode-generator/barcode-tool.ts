// The barcode generator's page state: the fields and their share-link keys, the sample data per
// type, the check of each input with its message, and what the island draws and downloads.
import "../../i18n/barcode";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  BARCODE_TYPES,
  type Barcode,
  type BarcodeIssue,
  type BarcodeType,
  encodeBarcode,
} from "../../lib/barcode";
import { type BarcodeLayout, barcodeSvg, layoutBarcode } from "../../lib/barcode/render";
import {
  booleanField,
  defineUrlState,
  enumField,
  numberField,
  stringField,
} from "../../lib/url-state";

export const STATE_KEYS = { type: "t", data: "d", text: "h", width: "w", height: "b" } as const;

/**
 * The data each type opens with: a stock label for Code 128, GS1's own worked check-digit
 * examples for EAN-13 and UPC-A, and an EAN-8 number. Switching the type replaces the data only
 * while it is still the previous type's sample, so nothing typed is lost.
 */
const SAMPLES: Readonly<Record<BarcodeType, string>> = {
  code128: "SKU-1042",
  ean13: "629104150021",
  upca: "61414121022",
  ean8: "9638507",
};

/** How each type is named on the page and in file names. */
const TYPE_NAMES: Readonly<Record<BarcodeType, string>> = {
  code128: "Code 128",
  ean13: "EAN-13",
  upca: "UPC-A",
  ean8: "EAN-8",
};

export const WIDTH = { min: 1, max: 10, default: 3 } as const;
export const HEIGHT = { min: 20, max: 500, default: 100 } as const;

const FIELDS = {
  type: enumField(BARCODE_TYPES, "code128"),
  // Room for a number typed with spaces or hyphens; the encoder limits Code 128 text itself.
  data: stringField({ default: SAMPLES.code128, maxLength: 200 }),
  text: booleanField(true),
  width: numberField({ default: WIDTH.default, min: WIDTH.min, max: WIDTH.max, step: 1 }),
  height: numberField({ default: HEIGHT.default, min: HEIGHT.min, max: HEIGHT.max, step: 1 }),
};

export const codec = defineUrlState(FIELDS, { stateKeys: STATE_KEYS, sensitiveKeys: [] });

/** What the form holds: a number field is `null` while it is empty or not a number. */
export interface BarcodeDraft {
  readonly type: BarcodeType;
  readonly data: string;
  readonly text: boolean;
  readonly width: number | null;
  readonly height: number | null;
}

export const defaultDraft = (): BarcodeDraft => ({ ...codec.defaults });

/** The data after a type change: the new type's sample while the old sample was untouched. */
export function dataForType(draft: BarcodeDraft, next: BarcodeType): string {
  return draft.data === SAMPLES[draft.type] ? SAMPLES[next] : draft.data;
}

export type BarcodeOutcome =
  | {
      readonly ok: true;
      readonly barcode: Barcode;
      readonly layout: BarcodeLayout;
      /** The barcode's accessible name and the SVG file's title. */
      readonly title: string;
      /** EAN and UPC: the check digit line; null for Code 128. */
      readonly note: string | null;
    }
  | { readonly ok: false; readonly errors: ReadonlyMap<keyof BarcodeDraft, string> };

/** A character as the message shows it: one that is blank or unseen by its code point. */
function shown(character: string): string {
  const visible = /^[^\p{White_Space}\p{Cc}\p{Cf}]$/u.test(character);
  const code = character.codePointAt(0) ?? 0;
  return visible ? character : `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
}

function dataMessage(type: BarcodeType, issue: BarcodeIssue, locale: Locale): string {
  switch (issue.code) {
    case "empty":
      return t(type === "code128" ? "bc.error.empty.text" : "bc.error.empty.number", {}, locale);
    case "length":
      return t("bc.error.length", { digits: issue.digits, total: issue.digits + 1 }, locale);
    case "digit":
      return t("bc.error.digit", {}, locale);
    case "check":
      return t("bc.error.check", { expected: issue.expected, typed: issue.typed }, locale);
    case "character":
      return t(
        "bc.error.character",
        { characters: [...issue.characters].map(shown).join(" ") },
        locale,
      );
    case "long":
      return t("bc.error.long", { max: issue.max }, locale);
  }
}

const whole = (value: number | null, range: { min: number; max: number }): value is number =>
  value !== null && Number.isInteger(value) && value >= range.min && value <= range.max;

export function evaluate(draft: BarcodeDraft, locale: Locale): BarcodeOutcome {
  const errors = new Map<keyof BarcodeDraft, string>();
  const encoded = encodeBarcode(draft.type, draft.data);
  if (!encoded.ok) errors.set("data", dataMessage(draft.type, encoded.issue, locale));
  if (!whole(draft.width, WIDTH)) errors.set("width", t("bc.error.width", {}, locale));
  if (!whole(draft.height, HEIGHT)) errors.set("height", t("bc.error.height", {}, locale));
  if (!encoded.ok || errors.size > 0) return { ok: false, errors };

  const { barcode } = encoded;
  const layout = layoutBarcode(barcode, {
    moduleWidth: draft.width as number,
    height: draft.height as number,
    text: draft.text,
  });
  const title = t("bc.preview", { type: TYPE_NAMES[draft.type], data: barcode.data }, locale);
  const note = barcode.check
    ? t(
        barcode.check.typed ? "bc.check.correct" : "bc.check.added",
        { digit: barcode.check.digit },
        locale,
      )
    : null;
  return { ok: true, barcode, layout, title, note };
}

/** The data field's label and hint for a type. */
export function dataLabels(type: BarcodeType): { label: UiKey; hint: UiKey } {
  return {
    label: type === "code128" ? "bc.data.text" : "bc.data.number",
    hint: `bc.data.hint.${type}` as UiKey,
  };
}

/** `barcode-ean-13.svg`: the type in the name, as the QR pages name theirs. */
export const fileName = (type: BarcodeType, kind: "svg" | "png"): string =>
  `barcode-${TYPE_NAMES[type].toLowerCase().replaceAll(" ", "-")}.${kind}`;

export const svgFile = (outcome: Extract<BarcodeOutcome, { ok: true }>): string =>
  barcodeSvg(outcome.layout, outcome.title);

/** A fragment read into the form, and whether any value in it was not valid. */
export function readFragment(hash: string): { draft: BarcodeDraft; invalid: boolean } {
  const { state, issues } = codec.decode(hash);
  return {
    draft: { ...state },
    invalid: issues.length > 0,
  };
}
