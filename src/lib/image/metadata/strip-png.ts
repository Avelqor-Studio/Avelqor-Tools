// PNG metadata stripper. An allowlist over scanPng's units:
// the chunks a decoder needs to show the image as the input shows it, copied byte for byte with
// their CRCs checked; everything else is dropped. The iCCP profile name is replaced, and an
// Orientation 2–8 that browsers apply is written back as a minimal eXIf. Any doubt means an error
// result, never partial output.
import { hasAscii, indexOfByte, isComplete, latin1, MAX_INPUT_BYTES, viewOf } from "./common";
import { crc32 } from "./crc32";
import { orientationTiff } from "./orientation-exif";
import { type PngLayout, scanPng } from "./png";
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

type PngUnit = PngLayout["units"][number];

/**
 * What a removed part held. `iptc` is a "Raw profile type iptc/8bim" text chunk; `animation` is
 * fcTL/fdAT without an acTL before the image; `profile-name` is the replaced iCCP keyword.
 */
type RemovedKind =
  | "exif"
  | "xmp"
  | "iptc"
  | "comment"
  | "time"
  | "c2pa"
  | "animation"
  | "profile-name"
  | "other-chunk"
  | "trailer";

const REMOVED_ORDER: readonly RemovedKind[] = [
  "exif",
  "xmp",
  "iptc",
  "comment",
  "time",
  "c2pa",
  "animation",
  "profile-name",
  "other-chunk",
  "trailer",
];

export interface StripPngSuccess {
  readonly ok: true;
  readonly bytes: Uint8Array;
  /** Kinds that occurred, in a fixed order. */
  readonly removed: readonly RemovedSummary<RemovedKind>[];
  readonly removedBytes: number;
  readonly orientation: OrientationOutcome;
}

type StripPngErrorCode =
  | "too-large"
  | "unreadable"
  | "limit"
  | "unsupported-chunk"
  | "crc-mismatch"
  | "orientation-conflict";

export type StripPngResult = StripPngSuccess | StripFailure<StripPngErrorCode>;

/** Keyword written for every kept iCCP: the input's name can identify a person or a device. */
export const ICC_PROFILE_NAME = "ICC Profile";

/** Fixed data lengths (PNG 3rd edition, §11.3). */
const FIXED_LENGTH: Readonly<Record<string, number>> = {
  IHDR: 13,
  IEND: 0,
  gAMA: 4,
  cHRM: 32,
  sRGB: 1,
  cICP: 4,
  mDCV: 24,
  cLLI: 8,
  pHYs: 9,
  acTL: 8,
  fcTL: 26,
};

/** Kept before the first IDAT; after it, every measured engine ignores them, so they go. */
const COLOUR_DROPPED_AFTER_IMAGE = new Set(["gAMA", "cHRM", "sRGB", "iCCP", "cICP", "pHYs"]);
/** Kept before the first IDAT; after it they are refused (not measurable, or not allowed). */
const REFUSED_AFTER_IMAGE = new Set(["IHDR", "PLTE", "tRNS", "mDCV", "cLLI", "acTL"]);
/** Chunks the spec allows once ("Multiple allowed: No"); a second one is refused. */
const SINGLE = new Set([
  "IHDR",
  "PLTE",
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
  "iCCP",
  "cICP",
  "mDCV",
  "cLLI",
  "pHYs",
  "acTL",
]);

const XMP_KEYWORD = "XML:com.adobe.xmp";

/** Removes every metadata chunk and the trailer from a PNG. Never throws. */
export function stripPng(bytes: Uint8Array): StripPngResult {
  return runStrip<StripPngSuccess, StripPngErrorCode>(() => strip(bytes));
}

const refuse = (code: StripPngErrorCode, offset: number | null, detail: string) =>
  new Refusal(code, offset, detail);

function strip(bytes: Uint8Array): StripPngSuccess {
  if (bytes.byteLength > MAX_INPUT_BYTES) {
    throw refuse("too-large", null, `input larger than ${MAX_INPUT_BYTES} bytes`);
  }
  const layout = scanPng(bytes);
  if (!layout.complete) {
    const problem = layout.warnings.find((warning) => !isComplete([warning]));
    throw refuse(
      problem?.code === "limit" ? "limit" : "unreadable",
      problem?.offset ?? null,
      problem?.detail ?? "PNG structure incomplete",
    );
  }

  const tally = new RemovedTally<RemovedKind>();
  const body: Piece[] = [];
  const seen = new Set<string>();
  const exifBlocks: ExifBlock[] = [];
  const firstIdat = layout.units.find((unit) => unit.type === "IDAT");
  if (!firstIdat) throw refuse("unreadable", null, "PNG without IDAT");
  // acTL is only valid before the first IDAT; without it, fcTL and fdAT are not shown.
  const animated = layout.units.some(
    (unit) => unit.type === "acTL" && unit.offset < firstIdat.offset,
  );
  let ihdr: PngUnit | null = null;
  let signature: PngUnit | null = null;
  let colorType = -1;
  let paletteEntries = 0;
  let afterImage = false;
  let idatRunEnded = false;

  for (const unit of layout.units) {
    const { type, offset, end, dataOffset: data, dataLength: size } = unit;
    if (type === "signature") {
      signature = unit;
      continue;
    }
    if (type === "trailer") {
      tally.add("trailer", end - offset);
      continue;
    }
    const keep = () => {
      checkCrc(bytes, unit);
      pushRange(body, offset, end);
    };
    const expectLength = () => {
      const fixed = FIXED_LENGTH[type];
      if (fixed !== undefined && size !== fixed) {
        throw refuse("unreadable", offset, `${type} data is ${size} bytes, not ${fixed}`);
      }
    };
    if (SINGLE.has(type)) {
      if (seen.has(type)) throw refuse("unreadable", offset, `second ${type} chunk`);
      seen.add(type);
    }
    if (type === "IDAT") {
      if (idatRunEnded) throw refuse("unreadable", offset, "IDAT chunks are not consecutive");
      afterImage = true;
      keep();
      continue;
    }
    if (afterImage) idatRunEnded = true;

    if (afterImage && REFUSED_AFTER_IMAGE.has(type)) {
      throw refuse("unreadable", offset, `${type} after the image data`);
    }
    if (afterImage && COLOUR_DROPPED_AFTER_IMAGE.has(type)) {
      tally.add("other-chunk", end - offset);
      continue;
    }

    switch (type) {
      case "IHDR":
        expectLength();
        colorType = bytes[data + 9] ?? -1;
        checkCrc(bytes, unit);
        ihdr = unit;
        break;
      case "PLTE":
        if (colorType === 0 || colorType === 4) {
          throw refuse("unreadable", offset, `PLTE in a colour type ${colorType} image`);
        }
        if (size === 0 || size > 768 || size % 3 !== 0) {
          throw refuse("unreadable", offset, `PLTE data is ${size} bytes`);
        }
        if (colorType === 3) {
          paletteEntries = size / 3;
          keep();
        } else {
          // A suggested palette for truecolour images; browsers do not use it (measured).
          tally.add("other-chunk", end - offset);
        }
        break;
      case "tRNS":
        checkTrns(colorType, paletteEntries, size, offset);
        keep();
        break;
      case "gAMA":
      case "cHRM":
      case "sRGB":
      case "cICP":
      case "mDCV":
      case "cLLI":
      case "pHYs":
      case "acTL":
      case "IEND":
        expectLength();
        keep();
        break;
      case "iCCP": {
        checkCrc(bytes, unit);
        const piece = iccpPiece(bytes, unit);
        if (piece instanceof Uint8Array) {
          body.push(piece);
          tally.add("profile-name", indexOfByte(bytes, 0, data, data + 80) - data);
        } else {
          pushRange(body, piece.start, piece.end);
        }
        break;
      }
      case "fcTL":
      case "fdAT":
        if (!animated) {
          tally.add("animation", end - offset);
        } else if (type === "fdAT" && !afterImage) {
          throw refuse("unreadable", offset, "fdAT before the image data");
        } else {
          if (type === "fcTL") expectLength();
          else if (size < 4) throw refuse("unreadable", offset, "fdAT without a sequence number");
          keep();
        }
        break;
      case "eXIf":
        if (!afterImage) {
          // Engines skip an eXIf whose CRC fails and apply a later one (measured), so the
          // Orientation decision needs valid CRCs too.
          checkCrc(bytes, unit);
          exifBlocks.push({ offset, tiffStart: data, tiffLength: size });
        }
        tally.add("exif", end - offset);
        break;
      case "tEXt":
      case "zTXt":
      case "iTXt":
        tally.add(textKind(bytes, data, size), end - offset);
        break;
      case "tIME":
        tally.add("time", end - offset);
        break;
      case "caBX":
        tally.add("c2pa", end - offset);
        break;
      default:
        if (isCritical(type)) {
          throw refuse("unsupported-chunk", offset, `unknown critical chunk ${type}`);
        }
        tally.add("other-chunk", end - offset);
    }
  }
  if (signature === null || ihdr === null) throw refuse("unreadable", 0, "no PNG header");
  if (colorType === 3 && paletteEntries === 0) {
    throw refuse("unreadable", ihdr.offset, "palette image without PLTE");
  }

  const orientation = decideOrientation(bytes, exifBlocks);
  const head: Piece[] = [
    { start: signature.offset, end: signature.end },
    { start: ihdr.offset, end: ihdr.end },
  ];
  const tiff = orientationTiff(orientation.written);
  if (tiff) head.push(pngChunk("eXIf", tiff));
  return {
    ok: true,
    bytes: assemble(bytes, [...head, ...body]),
    ...tally.summary(REMOVED_ORDER),
    orientation,
  };
}

const isCritical = (type: string): boolean => {
  const first = type.charCodeAt(0);
  return first >= 0x41 && first <= 0x5a;
};

/** Checks the CRC of every chunk in the unit (a merged IDAT run holds several). */
function checkCrc(bytes: Uint8Array, unit: PngUnit): void {
  const view = viewOf(bytes);
  for (let p = unit.offset; p < unit.end; ) {
    const size = view.getUint32(p);
    const crcOffset = p + 8 + size;
    if (crc32(bytes, p + 4, crcOffset) !== view.getUint32(crcOffset)) {
      throw refuse("crc-mismatch", p, `${latin1(bytes, p + 4, 4)} CRC does not match`);
    }
    p = crcOffset + 4;
  }
}

/** tRNS lengths per colour type (PNG 3rd edition, §11.3.2.1). */
function checkTrns(colorType: number, paletteEntries: number, size: number, offset: number): void {
  const valid =
    (colorType === 0 && size === 2) ||
    (colorType === 2 && size === 6) ||
    (colorType === 3 && paletteEntries > 0 && size >= 1 && size <= paletteEntries);
  if (!valid) {
    throw refuse("unreadable", offset, `tRNS of ${size} bytes for colour type ${colorType}`);
  }
}

/** The iCCP as is when its keyword is already ICC_PROFILE_NAME; otherwise with that keyword. */
function iccpPiece(bytes: Uint8Array, unit: PngUnit): Piece {
  const { offset, end, dataOffset: data, dataLength: size } = unit;
  const nul = indexOfByte(bytes, 0, data, Math.min(data + 80, data + size));
  if (nul <= data || nul + 1 >= data + size || bytes[nul + 1] !== 0) {
    throw refuse("unreadable", offset, "iCCP without a keyword or with an unknown compression");
  }
  if (nul - data === ICC_PROFILE_NAME.length && hasAscii(bytes, data, ICC_PROFILE_NAME)) {
    return { start: offset, end };
  }
  const name = Uint8Array.from(ICC_PROFILE_NAME, (char) => char.charCodeAt(0));
  const rest = bytes.subarray(nul, data + size); // NUL, method, compressed profile
  const payload = new Uint8Array(name.length + rest.length);
  payload.set(name);
  payload.set(rest, name.length);
  return pngChunk("iCCP", payload);
}

/** What a text chunk holds, from its keyword (as read.ts reports it). */
function textKind(bytes: Uint8Array, data: number, size: number): RemovedKind {
  const nul = indexOfByte(bytes, 0, data, Math.min(data + 80, data + size));
  if (nul === -1) return "comment";
  const keyword = latin1(bytes, data, nul - data);
  if (keyword === XMP_KEYWORD) return "xmp";
  const raw = /^Raw profile type (\w+)$/i.exec(keyword)?.[1]?.toLowerCase();
  if (raw === "iptc" || raw === "8bim") return "iptc";
  if (raw === "exif" || raw === "app1") return "exif";
  if (raw === "xmp") return "xmp";
  return "comment";
}

/** A chunk with length, type, data and CRC. */
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(data.length + 12);
  const view = viewOf(chunk);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  view.setUint32(8 + data.length, crc32(chunk, 4, 8 + data.length));
  return chunk;
}
