// JPEG marker walk (ISO 10918-1, Annex B). Splits the file into units that tile it from SOI to
// the end: marker segments, the entropy-coded data after each SOS, EOI and any trailer. The
// stripper concatenates the units it keeps; read.ts reads metadata from the same units.
import {
  hasAscii,
  isC2paStore,
  isComplete,
  MAX_JPEG_UNITS,
  viewOf,
  type Warning,
  warn,
} from "./common";

type JpegKind =
  | "soi"
  | "eoi"
  | "jfif"
  | "exif"
  | "xmp"
  | "xmp-extended"
  | "icc"
  | "mpf"
  | "photoshop"
  | "c2pa"
  | "jumbf"
  | "adobe"
  | "app-other"
  | "comment"
  | "frame"
  | "table"
  | "scan"
  | "entropy"
  | "restart"
  | "other"
  | "trailer";

interface JpegUnit {
  readonly kind: JpegKind;
  /** Marker code (0xE1 for APP1); 0 for entropy-coded data and the trailer. */
  readonly marker: number;
  /** First byte, including fill bytes (0xFF) before the marker. */
  readonly offset: number;
  readonly end: number;
  /** Segment payload after the 2-byte length field; equals `end` for units without one. */
  readonly dataOffset: number;
  readonly dataLength: number;
  /** True for units after the first SOS (progressive scans, their tables, the trailer). */
  readonly afterScan: boolean;
}

export interface JpegLayout {
  readonly units: readonly JpegUnit[];
  /** Offset of the first SOS unit. */
  readonly scanOffset: number | null;
  readonly eoiOffset: number | null;
  /** Bytes after EOI (MPF secondary images, Ultra HDR gain maps, junk). */
  readonly trailerOffset: number | null;
  /** True when the walk reached EOI and hit no limit or malformed structure. */
  readonly complete: boolean;
  readonly warnings: readonly Warning[];
}

export const XMP_NAMESPACE = "http://ns.adobe.com/xap/1.0/\0";
export const XMP_EXTENSION_NAMESPACE = "http://ns.adobe.com/xmp/extension/\0";

/** Walks the JPEG that starts at `start` (an SOI marker). Never throws. */
export function scanJpeg(bytes: Uint8Array, start = 0): JpegLayout {
  const view = viewOf(bytes);
  const length = bytes.byteLength;
  const units: JpegUnit[] = [];
  const warnings: Warning[] = [];
  // APP11 box instance number (En) → whether its first packet is a C2PA Manifest Store.
  const jumbfStores = new Map<number, boolean>();
  let scanOffset: number | null = null;
  let eoiOffset: number | null = null;
  let afterScan = false;

  const push = (unit: Omit<JpegUnit, "afterScan">): boolean => {
    if (units.length >= MAX_JPEG_UNITS) {
      warn(warnings, "limit", unit.offset, `more than ${MAX_JPEG_UNITS} JPEG units`);
      return false;
    }
    units.push({ ...unit, afterScan });
    return true;
  };

  const classify = (marker: number, data: number, size: number): JpegKind => {
    const has = (text: string) => size >= text.length && hasAscii(bytes, data, text);
    switch (marker) {
      case 0xe0:
        return has("JFIF\0") || has("JFXX\0") ? "jfif" : "app-other";
      case 0xe1:
        if (has("Exif\0\0")) return "exif";
        if (has(XMP_NAMESPACE)) return "xmp";
        return has(XMP_EXTENSION_NAMESPACE) ? "xmp-extended" : "app-other";
      case 0xe2:
        if (has("ICC_PROFILE\0")) return "icc";
        return has("MPF\0") ? "mpf" : "app-other";
      case 0xeb: {
        // JPEG XT box: CI "JP", En (box instance), Z (packet sequence), then JUMBF (ISO 19566-5).
        if (!has("JP") || size < 8) return "app-other";
        const instance = view.getUint16(data + 2);
        if (view.getUint32(data + 4) === 1) {
          jumbfStores.set(instance, isC2paStore(bytes, view, data + 8, data + size));
        }
        return jumbfStores.get(instance) === true ? "c2pa" : "jumbf";
      }
      case 0xed:
        return has("Photoshop 3.0\0") ? "photoshop" : "app-other";
      case 0xee:
        return has("Adobe") ? "adobe" : "app-other";
      case 0xfe:
        return "comment";
      case 0xc4:
      case 0xcc:
      case 0xdb:
      case 0xdd:
        return "table";
      case 0xda:
        return "scan";
      default:
        if (marker >= 0xe0 && marker <= 0xef) return "app-other";
        return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8 ? "frame" : "other";
    }
  };

  let p = start;
  if (start + 2 > length || bytes[start] !== 0xff || bytes[start + 1] !== 0xd8) {
    warn(warnings, start + 2 > length ? "truncated" : "malformed", start, "no JPEG SOI marker");
    return { units, scanOffset, eoiOffset, trailerOffset: null, complete: false, warnings };
  }
  push({ kind: "soi", marker: 0xd8, offset: p, end: p + 2, dataOffset: p + 2, dataLength: 0 });
  p += 2;

  walk: while (true) {
    if (p >= length) {
      warn(warnings, "truncated", p, "JPEG ends before EOI");
      break;
    }
    if (bytes[p] !== 0xff) {
      warn(warnings, "malformed", p, "expected a JPEG marker");
      break;
    }
    let m = p; // last 0xFF of a fill run
    while (m + 1 < length && bytes[m + 1] === 0xff) m++;
    if (m + 1 >= length) {
      warn(warnings, "truncated", p, "JPEG ends inside a marker");
      break;
    }
    const marker = bytes[m + 1] ?? 0;
    if (marker === 0xd9) {
      eoiOffset = p;
      push({ kind: "eoi", marker, offset: p, end: m + 2, dataOffset: m + 2, dataLength: 0 });
      p = m + 2;
      break;
    }
    if (marker === 0x00 || marker === 0xd8) {
      warn(
        warnings,
        "malformed",
        m,
        `unexpected marker 0xFF${marker.toString(16).padStart(2, "0")}`,
      );
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      const kind = marker === 0x01 ? "other" : "restart";
      if (!push({ kind, marker, offset: p, end: m + 2, dataOffset: m + 2, dataLength: 0 })) break;
      p = m + 2;
      continue;
    }
    if (m + 4 > length) {
      warn(warnings, "truncated", p, "JPEG ends inside a segment length");
      break;
    }
    const size = view.getUint16(m + 2);
    const end = m + 2 + size;
    if (size < 2) {
      warn(warnings, "malformed", m, `segment length ${size}`);
      break;
    }
    if (end > length) {
      warn(warnings, "truncated", p, "JPEG ends inside a segment");
      break;
    }
    const data = m + 4;
    const kind = classify(marker, data, size - 2);
    if (!push({ kind, marker, offset: p, end, dataOffset: data, dataLength: size - 2 })) break;
    p = end;
    if (marker !== 0xda) continue;

    scanOffset ??= units.at(-1)?.offset ?? null;
    afterScan = true;
    // Entropy-coded data runs to the next marker other than a stuffed 0xFF00 or RSTn.
    let q = p;
    while (true) {
      const f = bytes.indexOf(0xff, q);
      if (f === -1 || f + 1 >= length) {
        warn(warnings, "truncated", p, "JPEG ends inside entropy-coded data");
        break walk;
      }
      const next = bytes[f + 1] ?? 0;
      if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
        q = f + 2;
        continue;
      }
      if (
        f > p &&
        !push({ kind: "entropy", marker: 0, offset: p, end: f, dataOffset: p, dataLength: f - p })
      ) {
        break walk;
      }
      p = f;
      break;
    }
  }

  let trailerOffset: number | null = null;
  if (eoiOffset !== null && p < length) {
    trailerOffset = p;
    warn(warnings, "trailing-data", p, `${length - p} bytes after EOI`);
    push({
      kind: "trailer",
      marker: 0,
      offset: p,
      end: length,
      dataOffset: p,
      dataLength: length - p,
    });
  }
  const complete = eoiOffset !== null && isComplete(warnings);
  return { units, scanOffset, eoiOffset, trailerOffset, complete, warnings };
}
