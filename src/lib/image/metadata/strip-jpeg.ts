// JPEG metadata stripper. An allowlist over scanJpeg's units:
// SOI, one JFIF APP0 (thumbnail removed), APP2 ICC_PROFILE and APP14 Adobe before the first
// SOS, and the structural segments the decoder needs. Everything else, including all bytes
// after EOI, is dropped. Kept units are copied byte for byte, so the entropy-coded data is
// identical to the input. Any doubt means an error result, never partial output.
import { hasAscii, isComplete, MAX_INPUT_BYTES } from "./common";
import { type JpegLayout, scanJpeg } from "./jpeg";
import { orientationSegment } from "./orientation-exif";
import {
  assemble,
  decideOrientation,
  type ExifBlock,
  type OrientationOutcome,
  type Piece,
  pushRange,
  Refusal,
  type RemovedSummary,
  RemovedTally,
  runStrip,
  type StripFailure,
} from "./strip-common";

type JpegUnit = JpegLayout["units"][number];

/** What a removed (or trimmed) part held; `photoshop` is APP13, which carries IPTC. */
type RemovedKind =
  | "exif"
  | "xmp"
  | "xmp-extended"
  | "photoshop"
  | "c2pa"
  | "jumbf"
  | "mpf"
  | "thumbnail"
  | "comment"
  | "other-app"
  | "trailer";

const REMOVED_ORDER: readonly RemovedKind[] = [
  "exif",
  "xmp",
  "xmp-extended",
  "photoshop",
  "c2pa",
  "jumbf",
  "mpf",
  "thumbnail",
  "comment",
  "other-app",
  "trailer",
];

export interface StripJpegSuccess {
  readonly ok: true;
  readonly bytes: Uint8Array;
  /** Kinds that occurred, in a fixed order. */
  readonly removed: readonly RemovedSummary<RemovedKind>[];
  readonly removedBytes: number;
  readonly orientation: OrientationOutcome;
}

type StripJpegErrorCode =
  | "too-large"
  | "unreadable"
  | "limit"
  | "unsupported-marker"
  | "orientation-conflict";

export type StripJpegResult = StripJpegSuccess | StripFailure<StripJpegErrorCode>;

/** Removes every metadata segment and the trailer from a JPEG. Never throws. */
export function stripJpeg(bytes: Uint8Array): StripJpegResult {
  return runStrip<StripJpegSuccess, StripJpegErrorCode>(() => strip(bytes));
}

const refuse = (code: StripJpegErrorCode, offset: number | null, detail: string) =>
  new Refusal(code, offset, detail);

function strip(bytes: Uint8Array): StripJpegSuccess {
  if (bytes.byteLength > MAX_INPUT_BYTES) {
    throw refuse("too-large", null, `input larger than ${MAX_INPUT_BYTES} bytes`);
  }
  const layout = scanJpeg(bytes);
  if (!layout.complete) {
    const problem = layout.warnings.find((warning) => !isComplete([warning]));
    throw refuse(
      problem?.code === "limit" ? "limit" : "unreadable",
      problem?.offset ?? null,
      problem?.detail ?? "JPEG structure incomplete",
    );
  }

  const tally = new RemovedTally<RemovedKind>();
  const remove = (kind: RemovedKind, size: number) => tally.add(kind, size);
  const body: Piece[] = [];
  const keep = (unit: JpegUnit) => pushRange(body, unit.offset, unit.end);
  let soi: JpegUnit | null = null;
  let jfif: Piece | null = null;
  const exifBlocks: ExifBlock[] = [];

  for (const unit of layout.units) {
    const size = unit.end - unit.offset;
    const { marker, dataOffset: data, dataLength } = unit;
    if (unit.kind === "soi") {
      soi = unit;
    } else if (unit.kind === "entropy" || unit.kind === "eoi" || isStructural(marker)) {
      keep(unit);
    } else if (unit.kind === "trailer") {
      remove("trailer", size);
    } else if (marker === 0xdc) {
      // DNL: the number of lines, nothing else (ISO 10918-1, B.2.5).
      if (dataLength !== 2) throw refuse("unsupported-marker", unit.offset, "DNL length");
      keep(unit);
    } else if (marker === 0xfe) {
      remove("comment", size);
    } else if (marker < 0xe0 || marker > 0xef) {
      throw refuse("unsupported-marker", unit.offset, `marker 0xFF${hex(marker)}`);
    } else if (unit.afterScan) {
      remove(removedKind(bytes, unit), size);
    } else if (marker === 0xe0 && jfif === null && isJfif(bytes, unit)) {
      jfif = jfifPiece(bytes, unit);
      if (jfif instanceof Uint8Array) {
        remove(bytes[data + 12] || bytes[data + 13] ? "thumbnail" : "other-app", size - 18);
      }
    } else if (unit.kind === "icc") {
      keep(unit);
    } else if (unit.kind === "adobe" && dataLength >= 12) {
      if (dataLength === 12) {
        keep(unit);
      } else {
        // Only the first 12 bytes mean anything to a decoder; nothing may hide behind them.
        body.push(segmentOf(0xee, bytes.subarray(data, data + 12)));
        remove("other-app", size - 16);
      }
    } else {
      if (marker === 0xe1 && dataLength >= 6 && hasAscii(bytes, data, "Exif\0")) {
        exifBlocks.push({ offset: unit.offset, tiffStart: data + 6, tiffLength: dataLength - 6 });
      }
      remove(removedKind(bytes, unit), size);
    }
  }
  if (soi === null) throw refuse("unreadable", 0, "no SOI unit");

  const orientation = decideOrientation(bytes, exifBlocks);
  const head: Piece[] = [{ start: soi.offset, end: soi.end }];
  if (jfif) head.push(jfif);
  const app1 = orientationSegment(orientation.written);
  if (app1) head.push(app1);
  return {
    ok: true,
    bytes: assemble(bytes, [...head, ...body]),
    ...tally.summary(REMOVED_ORDER),
    orientation,
  };
}

const hex = (marker: number) => marker.toString(16).toUpperCase().padStart(2, "0");

/** SOFn, DHT, DAC, DQT, DRI, SOS, RSTn, TEM: kept wherever they appear. */
function isStructural(marker: number): boolean {
  if (marker >= 0xc0 && marker <= 0xcf) return marker !== 0xc8; // JPG is reserved
  return (
    marker === 0xdb ||
    marker === 0xdd ||
    marker === 0xda ||
    marker === 0x01 ||
    (marker >= 0xd0 && marker <= 0xd7)
  );
}

function isJfif(bytes: Uint8Array, unit: JpegUnit): boolean {
  return unit.dataLength >= 14 && hasAscii(bytes, unit.dataOffset, "JFIF\0");
}

/** The JFIF APP0 as is when it has no thumbnail and no extra bytes; otherwise rewritten. */
function jfifPiece(bytes: Uint8Array, unit: JpegUnit): Piece {
  const data = unit.dataOffset;
  if (unit.dataLength === 14 && bytes[data + 12] === 0 && bytes[data + 13] === 0) {
    return { start: unit.offset, end: unit.end };
  }
  // Identifier, version, units and density kept; thumbnail size 0×0 (JFIF 1.02).
  const payload = new Uint8Array(14);
  payload.set(bytes.subarray(data, data + 12));
  return segmentOf(0xe0, payload);
}

function segmentOf(marker: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(payload.length + 4);
  out.set([0xff, marker, (payload.length + 2) >>> 8, (payload.length + 2) & 0xff]);
  out.set(payload, 4);
  return out;
}

function removedKind(bytes: Uint8Array, unit: JpegUnit): RemovedKind {
  switch (unit.kind) {
    case "exif":
    case "xmp":
    case "xmp-extended":
    case "photoshop":
    case "c2pa":
    case "jumbf":
    case "mpf":
      return unit.kind;
    case "jfif": {
      // A JFXX extension APP0 or another JFIF APP0, either of which can hold a thumbnail.
      const data = unit.dataOffset;
      const thumbnail =
        hasAscii(bytes, data, "JFXX\0") ||
        (unit.dataLength >= 14 && (bytes[data + 12] !== 0 || bytes[data + 13] !== 0));
      return thumbnail ? "thumbnail" : "other-app";
    }
    default:
      return "other-app";
  }
}
