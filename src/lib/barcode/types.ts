// The barcode model shared by the encoders and the renderers: a row of modules (the narrowest bar
// or space), the quiet zones included, plus what the human-readable line under the bars shows.

export const BARCODE_TYPES = ["code128", "ean13", "upca", "ean8"] as const;
export type BarcodeType = (typeof BARCODE_TYPES)[number];

/** A label under the bars, centred on `center` (in modules from the left edge, quiet zone included). */
export interface BarcodeLabel {
  readonly text: string;
  readonly center: number;
}

export interface Barcode {
  readonly type: BarcodeType;
  /** 1 for a bar module, 0 for a space, the quiet zones included. */
  readonly modules: Uint8Array;
  /** The data the bars hold: the digits with their check digit, or the Code 128 text. */
  readonly data: string;
  /** Module ranges [from, to) drawn longer than the other bars when the text is shown (EAN and UPC guards). */
  readonly long: readonly (readonly [number, number])[];
  /** The text under the bars, in groups for EAN and UPC, the whole text for Code 128. */
  readonly labels: readonly BarcodeLabel[];
  /** EAN and UPC: the check digit, and whether the user typed it (checked) or the encoder added it. */
  readonly check: { readonly digit: number; readonly typed: boolean } | null;
}

/**
 * Why data cannot be encoded. `empty`: nothing typed. `length`: an EAN/UPC number of another length
 * (`digits` is the length without the check digit). `digit`: an EAN/UPC character that is not a
 * digit. `check`: a typed check digit that is wrong. `character`: Code 128 characters outside
 * printable ASCII (each listed once). `long`: Code 128 text longer than MAX_TEXT.
 */
export type BarcodeIssue =
  | { readonly code: "empty" }
  | { readonly code: "length"; readonly digits: number }
  | { readonly code: "digit" }
  | { readonly code: "check"; readonly expected: number; readonly typed: number }
  | { readonly code: "character"; readonly characters: string }
  | { readonly code: "long"; readonly max: number };

export type EncodeResult =
  | { readonly ok: true; readonly barcode: Barcode }
  | { readonly ok: false; readonly issue: BarcodeIssue };
