// Shared types, hard limits and byte helpers for the metadata scanner. The container
// parsers (jpeg.ts, png.ts, webp.ts) return layouts that the strippers reuse;
// read.ts turns a layout into the report shown before cleaning.

/** Larger inputs are not scanned. The UI's own cap (`limits.ts`) is lower. */
export const MAX_INPUT_BYTES = 256 * 1024 * 1024;
/** JPEG units (segments and entropy runs). A 30 MB C2PA store needs about 470 APP11 segments. */
export const MAX_JPEG_UNITS = 8192;
/** PNG and RIFF units after merging runs of IDAT / ANMF. Only hostile input gets near it. */
export const MAX_CHUNK_UNITS = 10_000;
/** Entries read per IFD. Real EXIF IFDs have fewer than 100. */
export const MAX_IFD_ENTRIES = 1024;
/** Bytes decoded per text value (Make, Artist, …). */
export const MAX_STRING_BYTES = 1024;
/** Bytes of an XMP packet searched for GPS and provenance keys. */
export const MAX_XMP_SEARCH_BYTES = 1024 * 1024;
/** Image resources read per Photoshop APP13 segment. */
export const MAX_IRB_RESOURCES = 1000;
/** Images read after a JPEG's EOI (MPF secondary images), one level deep. */
export const MAX_TRAILER_IMAGES = 8;

/**
 * `truncated`, `malformed`, `limit`, `unsupported`, `duplicate` and `internal-error` mean some
 * data was not read, so `complete` is false. `nonstandard` and `trailing-data` are informational.
 */
export type WarningCode =
  | "truncated"
  | "malformed"
  | "limit"
  | "unsupported"
  | "duplicate"
  | "internal-error"
  | "nonstandard"
  | "trailing-data";

export interface Warning {
  readonly code: WarningCode;
  /** Absolute byte offset in the input. */
  readonly offset: number;
  readonly detail: string;
}

const INFORMATIONAL: ReadonlySet<WarningCode> = new Set(["nonstandard", "trailing-data"]);

/** True when no warning says that some data was left unread. */
export function isComplete(warnings: readonly Warning[]): boolean {
  return warnings.every((warning) => INFORMATIONAL.has(warning.code));
}

export function warn(warnings: Warning[], code: WarningCode, offset: number, detail: string): void {
  warnings.push({ code, offset, detail });
}

/** A view over exactly `bytes`, honouring its byteOffset. */
export function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** True when `bytes` holds the ASCII string `text` at `offset` (bounds-checked). */
export function hasAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset < 0 || offset + text.length > bytes.byteLength) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/** Latin-1 decode of a short, bounds-checked range (chunk types, keywords). */
export function latin1(bytes: Uint8Array, offset: number, length: number): string {
  let text = "";
  const end = Math.min(offset + length, bytes.byteLength);
  for (let i = Math.max(offset, 0); i < end; i++) text += String.fromCharCode(bytes[i] ?? 0);
  return text;
}

const utf8Decoder = new TextDecoder("utf-8");

/** UTF-8 decode without throwing on invalid sequences. */
export function utf8(bytes: Uint8Array): string {
  return utf8Decoder.decode(bytes);
}

/** First index of `value` in `bytes[from, to)`, or -1. */
export function indexOfByte(bytes: Uint8Array, value: number, from: number, to: number): number {
  const index = bytes.indexOf(value, from);
  return index === -1 || index >= to ? -1 : index;
}

/** JUMBF superbox header at `offset`: total box length and header size (8, or 16 with XLBox). */
export function jumbfBox(
  view: DataView,
  offset: number,
  end: number,
): { length: number; header: number; type: number } | null {
  if (offset + 8 > end) return null;
  const lbox = view.getUint32(offset);
  const type = view.getUint32(offset + 4);
  if (lbox !== 1) return { length: lbox, header: 8, type };
  if (offset + 16 > end) return null;
  return {
    length: view.getUint32(offset + 8) * 2 ** 32 + view.getUint32(offset + 12),
    header: 16,
    type,
  };
}

export const BOX_JUMB = 0x6a756d62; // "jumb"
const BOX_JUMD = 0x6a756d64; // "jumd"
// C2PA Manifest Store type UUID 63327061-0011-0010-8000-00AA00389B71 (C2PA 2.2, §11.1.4.2).
const C2PA_UUID = [
  0x63, 0x32, 0x70, 0x61, 0x00, 0x11, 0x00, 0x10, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71,
];

/** True when a JUMBF superbox starting at `offset` is a C2PA Manifest Store. */
export function isC2paStore(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  end: number,
): boolean {
  const outer = jumbfBox(view, offset, end);
  if (!outer || outer.type !== BOX_JUMB) return false;
  const descOffset = offset + outer.header;
  if (descOffset + 24 > end || view.getUint32(descOffset + 4) !== BOX_JUMD) return false;
  return C2PA_UUID.every((byte, i) => bytes[descOffset + 8 + i] === byte);
}
