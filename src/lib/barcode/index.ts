import { encodeCode128 } from "./code128";
import { encodeEan } from "./ean";
import type { BarcodeType, EncodeResult } from "./types";

export type { Barcode, BarcodeIssue, BarcodeLabel, BarcodeType, EncodeResult } from "./types";
export { BARCODE_TYPES } from "./types";

/** The barcode of `data` in the given symbology, or why the data does not fit it. */
export function encodeBarcode(type: BarcodeType, data: string): EncodeResult {
  return type === "code128" ? encodeCode128(data) : encodeEan(type, data);
}
