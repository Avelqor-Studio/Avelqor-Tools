// RIFF/WebP chunk walk (RFC 9649). Units tile the file: the 12-byte RIFF header, every chunk
// with its pad byte (runs of consecutive ANMF frames merged into one unit), then any bytes after
// the RIFF size. The stripper patches `riffSize` at offset 4 and the VP8X flags at `vp8xFlagsOffset`.
import { isComplete, latin1, MAX_CHUNK_UNITS, viewOf, type Warning, warn } from "./common";

interface RiffUnit {
  /** Chunk FourCC ("VP8X", "EXIF", "XMP ", "C2PA", …), or "RIFF" / "trailer". */
  readonly fourcc: string;
  readonly offset: number;
  /** End of the last chunk in the unit, pad byte included. */
  readonly end: number;
  /** Data of the unit's first chunk. */
  readonly dataOffset: number;
  readonly dataLength: number;
  /** Chunks in the unit: more than 1 only for a merged ANMF run. */
  readonly count: number;
}

export interface WebpLayout {
  readonly units: readonly RiffUnit[];
  readonly riffSize: number;
  readonly vp8xFlags: number | null;
  readonly vp8xFlagsOffset: number | null;
  /** True when every chunk inside the RIFF size was read and no limit was hit. */
  readonly complete: boolean;
  readonly warnings: readonly Warning[];
}

/** VP8X flag bits (RFC 9649, §2.7). */
export const VP8X_ICC = 0x20;
export const VP8X_EXIF = 0x08;
export const VP8X_XMP = 0x04;

const isFourccByte = (byte: number | undefined): boolean =>
  byte !== undefined && byte >= 0x20 && byte <= 0x7e;

/** Walks a RIFF/WebP file. Never throws. */
export function scanWebp(bytes: Uint8Array): WebpLayout {
  const view = viewOf(bytes);
  const length = bytes.byteLength;
  const units: RiffUnit[] = [];
  const warnings: Warning[] = [];
  let vp8xFlags: number | null = null;
  let vp8xFlagsOffset: number | null = null;

  if (length < 12 || latin1(bytes, 0, 4) !== "RIFF" || latin1(bytes, 8, 4) !== "WEBP") {
    warn(warnings, length < 12 ? "truncated" : "malformed", 0, "no RIFF/WEBP header");
    return { units, riffSize: 0, vp8xFlags, vp8xFlagsOffset, complete: false, warnings };
  }
  const riffSize = view.getUint32(4, true);
  if (riffSize < 4) {
    warn(warnings, "malformed", 4, `RIFF size ${riffSize}`);
    return { units, riffSize, vp8xFlags, vp8xFlagsOffset, complete: false, warnings };
  }
  const riffEnd = 8 + riffSize;
  const limit = Math.min(riffEnd, length);
  if (riffEnd > length) warn(warnings, "truncated", length, "file ends before the RIFF size");
  units.push({ fourcc: "RIFF", offset: 0, end: 12, dataOffset: 8, dataLength: 4, count: 1 });

  let p = 12;
  while (p < limit) {
    if (p + 8 > limit) {
      if (limit === riffEnd) warn(warnings, "malformed", p, "chunk header crosses the RIFF end");
      break;
    }
    if (![0, 1, 2, 3].every((i) => isFourccByte(bytes[p + i]))) {
      warn(warnings, "malformed", p, "invalid RIFF chunk FourCC");
      break;
    }
    const fourcc = latin1(bytes, p, 4);
    const size = view.getUint32(p + 4, true);
    const dataEnd = p + 8 + size;
    if (dataEnd > limit) {
      if (limit === riffEnd) warn(warnings, "malformed", p, `${fourcc} chunk crosses the RIFF end`);
      break;
    }
    let end = dataEnd + (size & 1);
    if (end > limit) {
      if (limit < riffEnd) break; // the input was cut, already reported
      warn(warnings, "nonstandard", p, `${fourcc} chunk has no pad byte`);
      end = dataEnd;
    }
    const last = units.at(-1);
    if (fourcc === "ANMF" && last?.fourcc === "ANMF" && last.end === p) {
      units[units.length - 1] = { ...last, end, count: last.count + 1 };
    } else if (units.length >= MAX_CHUNK_UNITS) {
      warn(warnings, "limit", p, `more than ${MAX_CHUNK_UNITS} RIFF units`);
      break;
    } else {
      units.push({ fourcc, offset: p, end, dataOffset: p + 8, dataLength: size, count: 1 });
    }
    if (fourcc === "VP8X" && vp8xFlagsOffset === null && size >= 1) {
      vp8xFlagsOffset = p + 8;
      vp8xFlags = bytes[p + 8] ?? 0;
    }
    p = end;
  }

  if (riffEnd < length) {
    warn(warnings, "trailing-data", riffEnd, `${length - riffEnd} bytes after the RIFF size`);
    units.push({
      fourcc: "trailer",
      offset: riffEnd,
      end: length,
      dataOffset: riffEnd,
      dataLength: length - riffEnd,
      count: 1,
    });
  }
  return { units, riffSize, vp8xFlags, vp8xFlagsOffset, complete: isComplete(warnings), warnings };
}
