// PNG chunk walk (PNG 3rd edition, §5). Units tile the file: the signature, every chunk (runs of
// consecutive IDAT merged into one unit), then any bytes after IEND. CRCs are not checked:
// the stripper copies kept chunks verbatim, and decoders check them.
import { isComplete, latin1, MAX_CHUNK_UNITS, viewOf, type Warning, warn } from "./common";

interface PngUnit {
  /** Chunk type, or "signature" / "trailer". */
  readonly type: string;
  readonly offset: number;
  /** End of the last chunk in the unit, CRC included. */
  readonly end: number;
  /** Data of the unit's first chunk. */
  readonly dataOffset: number;
  readonly dataLength: number;
  /** Chunks in the unit: more than 1 only for a merged IDAT run. */
  readonly count: number;
}

export interface PngLayout {
  readonly units: readonly PngUnit[];
  readonly iendOffset: number | null;
  /** True when the walk reached IEND and hit no limit or malformed structure. */
  readonly complete: boolean;
  readonly warnings: readonly Warning[];
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isLetter = (byte: number | undefined): boolean =>
  byte !== undefined && ((byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a));

/** Walks a PNG file. Never throws. */
export function scanPng(bytes: Uint8Array): PngLayout {
  const view = viewOf(bytes);
  const length = bytes.byteLength;
  const units: PngUnit[] = [];
  const warnings: Warning[] = [];
  let iendOffset: number | null = null;

  if (!SIGNATURE.every((byte, i) => bytes[i] === byte)) {
    const code = length < SIGNATURE.length ? "truncated" : "malformed";
    warn(warnings, code, 0, "no PNG signature");
    return { units, iendOffset, complete: false, warnings };
  }
  units.push({ type: "signature", offset: 0, end: 8, dataOffset: 0, dataLength: 8, count: 1 });

  let p = 8;
  while (true) {
    if (p + 8 > length) {
      warn(warnings, "truncated", p, "PNG ends before IEND");
      break;
    }
    const size = view.getUint32(p);
    if (![4, 5, 6, 7].every((i) => isLetter(bytes[p + i]))) {
      warn(warnings, "malformed", p + 4, "invalid PNG chunk type");
      break;
    }
    if (size > 0x7fffffff) {
      warn(warnings, "malformed", p, `PNG chunk length ${size}`);
      break;
    }
    const end = p + 12 + size;
    if (end > length) {
      warn(warnings, "truncated", p, "PNG ends inside a chunk");
      break;
    }
    const type = latin1(bytes, p + 4, 4);
    if (units.length === 1 && type !== "IHDR") {
      warn(warnings, "malformed", p, "first PNG chunk is not IHDR");
    }
    const last = units.at(-1);
    if (type === "IDAT" && last?.type === "IDAT" && last.end === p) {
      units[units.length - 1] = { ...last, end, count: last.count + 1 };
    } else if (units.length >= MAX_CHUNK_UNITS) {
      warn(warnings, "limit", p, `more than ${MAX_CHUNK_UNITS} PNG units`);
      break;
    } else {
      units.push({ type, offset: p, end, dataOffset: p + 8, dataLength: size, count: 1 });
    }
    if (type === "IEND") {
      iendOffset = p;
      p = end;
      break;
    }
    p = end;
  }

  if (iendOffset !== null && p < length) {
    warn(warnings, "trailing-data", p, `${length - p} bytes after IEND`);
    units.push({
      type: "trailer",
      offset: p,
      end: length,
      dataOffset: p,
      dataLength: length - p,
      count: 1,
    });
  }
  return { units, iendOffset, complete: iendOffset !== null && isComplete(warnings), warnings };
}
