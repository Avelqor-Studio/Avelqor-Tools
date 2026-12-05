// WebP metadata stripper. An allowlist over scanWebp's units: the image
// chunks (VP8, VP8L, ALPH, ANIM, ANMF frames without their unknown subchunks) and an ICCP the
// engines apply, with VP8X flags, padding and the RIFF size rewritten; everything else is
// dropped (EXIF, XMP, C2PA, unknown chunks, data after the RIFF size). Any doubt means an error
// result, never partial output.
import { hasAscii, isComplete, MAX_INPUT_BYTES, viewOf } from "./common";
import { orientationTiff } from "./orientation-exif";
import {
  assemble,
  exifOrientation,
  type OrientationOutcome,
  orientationOutcome,
  type Piece,
  pieceLength,
  pushRange,
  Refusal,
  type RemovedSummary,
  RemovedTally,
  runStrip,
  type StripFailure,
} from "./strip-common";
import { scanWebp, VP8X_EXIF, VP8X_ICC, type WebpLayout } from "./webp";

type RiffUnit = WebpLayout["units"][number];

/** What a removed part held. `other-chunk` includes an ICCP that the VP8X flags disable. */
type RemovedKind = "exif" | "xmp" | "c2pa" | "other-chunk" | "trailer";

const REMOVED_ORDER: readonly RemovedKind[] = ["exif", "xmp", "c2pa", "other-chunk", "trailer"];

export interface StripWebpSuccess {
  readonly ok: true;
  readonly bytes: Uint8Array;
  /** Kinds that occurred, in a fixed order. */
  readonly removed: readonly RemovedSummary<RemovedKind>[];
  readonly removedBytes: number;
  readonly orientation: OrientationOutcome;
}

type StripWebpErrorCode = "too-large" | "unreadable" | "limit";

export type StripWebpResult = StripWebpSuccess | StripFailure<StripWebpErrorCode>;

/** VP8X flags kept from the input: alpha (L) and animation (A). Reserved bits become 0. */
const VP8X_KEPT_FLAGS = 0x10 | 0x02;
const VP8X_SIZE = 10;
/** ANMF frame header: X, Y, width, height, duration (3 bytes each), flags (RFC 9649, §2.7.1.1). */
const ANMF_HEADER = 16;
const IMAGE_CHUNKS = new Set(["VP8 ", "VP8L", "ALPH"]);

/** Removes every metadata chunk and the trailer from a WebP. Never throws. */
export function stripWebp(bytes: Uint8Array): StripWebpResult {
  return runStrip<StripWebpSuccess, StripWebpErrorCode>(() => strip(bytes));
}

const refuse = (code: StripWebpErrorCode, offset: number | null, detail: string) =>
  new Refusal(code, offset, detail);

function strip(bytes: Uint8Array): StripWebpSuccess {
  if (bytes.byteLength > MAX_INPUT_BYTES) {
    throw refuse("too-large", null, `input larger than ${MAX_INPUT_BYTES} bytes`);
  }
  const layout = scanWebp(bytes);
  if (!layout.complete) {
    const problem = layout.warnings.find((warning) => !isComplete([warning]));
    throw refuse(
      problem?.code === "limit" ? "limit" : "unreadable",
      problem?.offset ?? null,
      problem?.detail ?? "WebP structure incomplete",
    );
  }
  const tally = new RemovedTally<RemovedKind>();
  const chunks = layout.units.filter((unit) => unit.fourcc !== "RIFF");
  const first = chunks[0];
  if (!first || first.fourcc === "trailer") throw refuse("unreadable", 12, "WebP without chunks");

  const body: Piece[] = [];
  let orientation: OrientationOutcome = { input: null, written: null, source: "none" };
  let vp8x: Uint8Array | null = null;

  if (first.fourcc === "VP8 " || first.fourcc === "VP8L") {
    // Simple format: the one image chunk; decoders read nothing else.
    keepChunk(bytes, first, body);
    const exif = chunks.find((unit) => unit.fourcc === "EXIF") ?? null;
    // Without VP8X there is nowhere to flag an EXIF chunk, so none is written.
    orientation = { ...webpOrientation(bytes, exif), written: null };
    for (const unit of chunks.slice(1)) tally.add(removedKind(unit), unit.end - unit.offset);
  } else if (first.fourcc === "VP8X") {
    ({ vp8x, orientation } = extended(bytes, chunks, body, tally));
  } else {
    throw refuse("unreadable", first.offset, `first chunk is ${first.fourcc}`);
  }

  const head: Piece[] = [];
  if (vp8x) head.push(vp8x);
  const tiff = orientationTiff(orientation.written);
  if (tiff && vp8x) {
    vp8x[8] = (vp8x[8] ?? 0) | VP8X_EXIF;
    body.push(riffChunkHeader("EXIF", tiff.length), tiff);
  }
  let size = 4;
  for (const piece of [...head, ...body]) size += pieceLength(piece);
  const riff = new Uint8Array(12);
  riff.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]); // "RIFF" size "WEBP"
  viewOf(riff).setUint32(4, size, true);
  return {
    ok: true,
    bytes: assemble(bytes, [riff, ...head, ...body]),
    ...tally.summary(REMOVED_ORDER),
    orientation,
  };
}

/** The extended format: VP8X first, then the chunks in file order. */
function extended(
  bytes: Uint8Array,
  chunks: readonly RiffUnit[],
  body: Piece[],
  tally: RemovedTally<RemovedKind>,
): { vp8x: Uint8Array; orientation: OrientationOutcome } {
  const [header, ...rest] = chunks;
  if (!header || header.dataLength !== VP8X_SIZE) {
    throw refuse("unreadable", header?.offset ?? 12, `VP8X data is not ${VP8X_SIZE} bytes`);
  }
  const flags = bytes[header.dataOffset] ?? 0;
  let iccKept = false;
  let imageSeen = false;
  let firstExif: RiffUnit | null = null;
  const singles = new Set<string>();

  for (const unit of rest) {
    const { fourcc, offset, end } = unit;
    if (fourcc === "VP8X" || fourcc === "ICCP" || fourcc === "ANIM") {
      if (singles.has(fourcc)) throw refuse("unreadable", offset, `second ${fourcc} chunk`);
      singles.add(fourcc);
    }
    switch (fourcc) {
      case "ICCP":
        if ((flags & VP8X_ICC) === 0) {
          // Not applied by any measured engine while the ICC flag is clear.
          tally.add("other-chunk", end - offset);
        } else if (imageSeen) {
          // Applied there by Chromium and Firefox although the RFC orders it first: refused.
          throw refuse("unreadable", offset, "ICCP after the image data");
        } else {
          keepChunk(bytes, unit, body);
          iccKept = true;
        }
        break;
      case "ANIM":
        if (unit.dataLength !== 6) throw refuse("unreadable", offset, "ANIM is not 6 bytes");
        imageSeen = true;
        keepChunk(bytes, unit, body);
        break;
      case "ANMF":
        imageSeen = true;
        keepFrames(bytes, unit, body, tally);
        break;
      case "VP8 ":
      case "VP8L":
      case "ALPH":
        imageSeen = true;
        keepChunk(bytes, unit, body);
        break;
      case "VP8X":
        throw refuse("unreadable", offset, "second VP8X chunk");
      case "EXIF":
        firstExif ??= unit;
        tally.add("exif", end - offset);
        break;
      default:
        tally.add(removedKind(unit), end - offset);
    }
  }
  if (!imageSeen) throw refuse("unreadable", header.offset, "WebP without image data");

  const vp8x = new Uint8Array(8 + VP8X_SIZE);
  vp8x.set(bytes.subarray(header.offset, header.offset + 8)); // "VP8X", size 10
  vp8x[8] = (flags & VP8X_KEPT_FLAGS) | (iccKept ? VP8X_ICC : 0);
  vp8x.set(bytes.subarray(header.dataOffset + 4, header.dataOffset + VP8X_SIZE), 12); // canvas
  return { vp8x, orientation: webpOrientation(bytes, firstExif) };
}

/**
 * No measured engine applies WebP EXIF Orientation in any form, so the output displays like the
 * input either way. A clear value (one SHORT 2–8, not repeated, in the first EXIF chunk) is
 * written back for software that does apply it; anything else is dropped without refusal.
 */
function webpOrientation(bytes: Uint8Array, unit: RiffUnit | null): OrientationOutcome {
  if (!unit) return { input: null, written: null, source: "none" };
  const info = exifOrientation(bytes, {
    offset: unit.offset,
    tiffStart: unit.dataOffset,
    tiffLength: unit.dataLength,
  });
  if (info.repeated) return { input: info.raw, written: null, source: "invalid" };
  return orientationOutcome(info);
}

/** Copies a chunk, writing a zero pad byte where the input's pad is missing or not zero. */
function keepChunk(bytes: Uint8Array, unit: RiffUnit, body: Piece[]): void {
  const dataEnd = unit.dataOffset + unit.dataLength;
  if (unit.dataLength % 2 === 0 || (unit.end === dataEnd + 1 && bytes[dataEnd] === 0)) {
    pushRange(body, unit.offset, unit.end);
  } else {
    pushRange(body, unit.offset, dataEnd);
    body.push(new Uint8Array(1));
  }
}

/** Each ANMF frame with only its ALPH / VP8 / VP8L subchunks; the frame size is rewritten. */
function keepFrames(
  bytes: Uint8Array,
  unit: RiffUnit,
  body: Piece[],
  tally: RemovedTally<RemovedKind>,
): void {
  const view = viewOf(bytes);
  for (let p = unit.offset; p < unit.end; ) {
    const size = view.getUint32(p + 4, true);
    const dataEnd = p + 8 + size;
    // The scanner accepts a missing pad byte only at the RIFF end.
    const frameEnd = Math.min(dataEnd + (size & 1), unit.end);
    if (!hasAscii(bytes, p, "ANMF") || size < ANMF_HEADER || dataEnd > unit.end) {
      throw refuse("unreadable", p, "malformed ANMF frame");
    }
    const parts: Piece[] = [];
    let image = false;
    let q = p + 8 + ANMF_HEADER;
    while (q < dataEnd) {
      if (q + 8 > dataEnd) throw refuse("unreadable", q, "ANMF subchunk header crosses the frame");
      const subSize = view.getUint32(q + 4, true);
      const subDataEnd = q + 8 + subSize;
      if (subDataEnd > dataEnd) throw refuse("unreadable", q, "ANMF subchunk crosses the frame");
      const subEnd = Math.min(subDataEnd + (subSize & 1), dataEnd);
      const fourcc = String.fromCharCode(...bytes.subarray(q, q + 4));
      if (IMAGE_CHUNKS.has(fourcc)) {
        if (fourcc !== "ALPH") image = true;
        keepChunk(
          bytes,
          { fourcc, offset: q, end: subEnd, dataOffset: q + 8, dataLength: subSize, count: 1 },
          parts,
        );
      } else {
        tally.add(
          fourcc === "EXIF" ? "exif" : fourcc === "XMP " ? "xmp" : "other-chunk",
          subEnd - q,
        );
      }
      q = subEnd;
    }
    if (!image) throw refuse("unreadable", p, "ANMF frame without image data");
    let frameSize = ANMF_HEADER;
    for (const part of parts) frameSize += pieceLength(part);
    const frameHeader = riffChunkHeader("ANMF", frameSize);
    body.push(frameHeader);
    pushRange(body, p + 8, p + 8 + ANMF_HEADER);
    body.push(...parts);
    p = frameEnd;
  }
}

function riffChunkHeader(fourcc: string, size: number): Uint8Array {
  const header = new Uint8Array(8);
  for (let i = 0; i < 4; i++) header[i] = fourcc.charCodeAt(i);
  viewOf(header).setUint32(4, size, true);
  return header;
}

function removedKind(unit: RiffUnit): RemovedKind {
  switch (unit.fourcc) {
    case "EXIF":
      return "exif";
    case "XMP ":
      return "xmp";
    case "C2PA":
      return "c2pa";
    case "trailer":
      return "trailer";
    default:
      return "other-chunk";
  }
}
