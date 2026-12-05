// TIFF/EXIF IFD reader (TIFF 6.0 §2, CIPA DC-008 EXIF 3.0). Reads IFD0, the Exif IFD, the GPS
// IFD and IFD1 (thumbnail) and nothing deeper: no SubIFDs, Interop or MakerNote parsing. Every
// offset is checked against the TIFF block, never the whole file, so a bad pointer cannot read a
// neighbouring segment.
import {
  MAX_IFD_ENTRIES,
  MAX_STRING_BYTES,
  utf8,
  viewOf,
  type Warning,
  type WarningCode,
  warn,
} from "./common";

export interface GpsPosition {
  /** Decimal degrees, negative south. */
  readonly latitude: number;
  /** Decimal degrees, negative west. */
  readonly longitude: number;
}

interface GpsInfo {
  /** Entries in the GPS IFD (GPSVersionID alone counts). */
  readonly tags: number;
  readonly position: GpsPosition | null;
  /** Metres, negative below sea level. */
  readonly altitude: number | null;
}

export interface ExifInfo {
  readonly byteOrder: "II" | "MM" | null;
  readonly make: string | null;
  readonly model: string | null;
  readonly software: string | null;
  readonly artist: string | null;
  /** Photographer and editor parts joined with "; ". */
  readonly copyright: string | null;
  /** Windows XPAuthor (UCS-2). */
  readonly xpAuthor: string | null;
  readonly ownerName: string | null;
  readonly bodySerialNumber: string | null;
  readonly lensSerialNumber: string | null;
  readonly imageDescription: string | null;
  /** EXIF strings as written ("YYYY:MM:DD HH:MM:SS"); the time zone is OffsetTimeOriginal. */
  readonly dateTimeOriginal: string | null;
  readonly offsetTimeOriginal: string | null;
  readonly dateTimeDigitized: string | null;
  readonly dateTime: string | null;
  /** Raw value; 1–8 are valid. */
  readonly orientation: number | null;
  /**
   * How IFD0 stores Orientation. Browsers apply it only as one SHORT with count 1, so a
   * writer needs the type, the count and whether the tag appears more than once.
   */
  readonly orientationEntry: OrientationEntry | null;
  readonly gps: GpsInfo | null;
  /** IFD1 thumbnail, absolute offsets in the input. */
  readonly thumbnail: { readonly offset: number; readonly length: number } | null;
  readonly makerNote: boolean;
  /** UserComment holds something other than NULs and spaces. */
  readonly userComment: boolean;
}

/**
 * IFD0 ResolutionUnit / XResolution / YResolution and Exif IFD PixelX/YDimension. Chromium and
 * Firefox size some images from them ("Intrinsic size").
 */
export interface Density {
  /** Raw ResolutionUnit: 2 inch (the TIFF default when missing), 3 centimetre. */
  readonly unit: number | null;
  readonly x: number | null;
  readonly y: number | null;
  readonly pixelWidth: number | null;
  readonly pixelHeight: number | null;
}

interface OrientationEntry {
  /** TIFF type of the first entry with a known type; 0 when every entry has an unknown type. */
  readonly type: number;
  readonly count: number;
  /** IFD0 holds more than one Orientation entry (of any type). */
  readonly repeated: boolean;
}

interface Entry {
  readonly type: number;
  readonly count: number;
  /** Offset of the value bytes in the TIFF block. */
  readonly offset: number;
  readonly size: number;
  readonly valid: boolean;
}

type Ifd = ReadonlyMap<number, Entry>;

// Bytes per value by TIFF type; 129 is EXIF 3.0 UTF-8.
const TYPE_SIZES: Readonly<Record<number, number>> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
  13: 4,
  129: 1,
};

const TAG = {
  imageDescription: 0x010e,
  make: 0x010f,
  model: 0x0110,
  stripOffsets: 0x0111,
  orientation: 0x0112,
  stripByteCounts: 0x0117,
  xResolution: 0x011a,
  yResolution: 0x011b,
  resolutionUnit: 0x0128,
  software: 0x0131,
  dateTime: 0x0132,
  artist: 0x013b,
  thumbnailOffset: 0x0201,
  thumbnailLength: 0x0202,
  copyright: 0x8298,
  exifIfd: 0x8769,
  gpsIfd: 0x8825,
  dateTimeOriginal: 0x9003,
  dateTimeDigitized: 0x9004,
  offsetTimeOriginal: 0x9011,
  makerNote: 0x927c,
  userComment: 0x9286,
  xpAuthor: 0x9c9d,
  pixelXDimension: 0xa002,
  pixelYDimension: 0xa003,
  ownerName: 0xa430,
  bodySerialNumber: 0xa431,
  lensSerialNumber: 0xa435,
  gpsLatitudeRef: 0x0001,
  gpsLatitude: 0x0002,
  gpsLongitudeRef: 0x0003,
  gpsLongitude: 0x0004,
  gpsAltitudeRef: 0x0005,
  gpsAltitude: 0x0006,
} as const;

const EMPTY: ReadonlyMap<number, Entry> = new Map();
const utf16Decoder = new TextDecoder("utf-16le");

const emptyInfo = (byteOrder: ExifInfo["byteOrder"]): ExifInfo => ({
  byteOrder,
  make: null,
  model: null,
  software: null,
  artist: null,
  copyright: null,
  xpAuthor: null,
  ownerName: null,
  bodySerialNumber: null,
  lensSerialNumber: null,
  imageDescription: null,
  dateTimeOriginal: null,
  offsetTimeOriginal: null,
  dateTimeDigitized: null,
  dateTime: null,
  orientation: null,
  orientationEntry: null,
  gps: null,
  thumbnail: null,
  makerNote: false,
  userComment: false,
});

/**
 * Reads the TIFF block at `bytes[start, start + length)` (an EXIF payload without the
 * `Exif\0\0` prefix). Problems go to `warnings` with absolute offsets. Never throws.
 */
export function readTiff(
  bytes: Uint8Array,
  start: number,
  length: number,
  warnings: Warning[],
): ExifInfo {
  return readTiffDetails(bytes, start, length, warnings).info;
}

/** What readTiff reads, plus what only the metadata report needs. */
export interface TiffDetails {
  readonly info: ExifInfo;
  /** Every tag number in IFD0, in file order, each once (unknown types included). */
  readonly ifd0Tags: readonly number[];
  /** Every tag number in IFD1 (the thumbnail IFD); empty when there is none. */
  readonly ifd1Tags: readonly number[];
  /** Resolution and pixel dimension tags; null when none of them is present. */
  readonly density: Density | null;
}

/** readTiff with the IFD0 and IFD1 tag lists and the density tags. Never throws. */
export function readTiffDetails(
  bytes: Uint8Array,
  start: number,
  length: number,
  warnings: Warning[],
): TiffDetails {
  const bare = (info: ExifInfo): TiffDetails => ({
    info,
    ifd0Tags: [],
    ifd1Tags: [],
    density: null,
  });
  const tiff = bytes.subarray(start, Math.min(start + length, bytes.byteLength));
  const view = viewOf(tiff);
  const size = tiff.byteLength;
  const note = (code: WarningCode, at: number, detail: string) =>
    warn(warnings, code, start + at, detail);

  if (size < 8) {
    note("truncated", 0, "TIFF header");
    return bare(emptyInfo(null));
  }
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) {
    note("malformed", 0, "TIFF byte order is neither II nor MM");
    return bare(emptyInfo(null));
  }
  const little = order === 0x4949;
  const byteOrder = little ? "II" : "MM";
  const magic = view.getUint16(2, little);
  if (magic !== 42) {
    note(magic === 43 ? "unsupported" : "malformed", 2, `TIFF magic ${magic}`);
    return bare(emptyInfo(byteOrder));
  }

  const visited = new Set<number>();
  const readIfd = (
    offset: number,
    name: string,
  ): {
    entries: Ifd;
    next: number;
    repeated: ReadonlySet<number>;
    tags: readonly number[];
  } | null => {
    if (visited.has(offset)) {
      note("malformed", offset, `${name} points to an IFD already read`);
      return null;
    }
    visited.add(offset);
    if (offset < 8 || offset + 2 > size) {
      note("malformed", offset, `${name} offset outside the TIFF block`);
      return null;
    }
    let count = view.getUint16(offset, little);
    let hasNext = true;
    if (count > MAX_IFD_ENTRIES) {
      note("limit", offset, `${name} has ${count} entries; read ${MAX_IFD_ENTRIES}`);
      count = MAX_IFD_ENTRIES;
      hasNext = false;
    }
    const fit = Math.floor((size - offset - 2) / 12);
    if (count > fit) {
      note("truncated", offset, `${name} entries run past the TIFF block`);
      count = fit;
      hasNext = false;
    }
    const entries = new Map<number, Entry>();
    const seen = new Set<number>();
    const repeated = new Set<number>();
    for (let i = 0; i < count; i++) {
      const p = offset + 2 + i * 12;
      const tag = view.getUint16(p, little);
      if (seen.has(tag)) repeated.add(tag);
      seen.add(tag);
      const type = view.getUint16(p + 2, little);
      const valueCount = view.getUint32(p + 4, little);
      const typeSize = TYPE_SIZES[type];
      if (typeSize === undefined || entries.has(tag)) continue;
      const total = typeSize * valueCount;
      const valueOffset = total <= 4 ? p + 8 : view.getUint32(p + 8, little);
      entries.set(tag, {
        type,
        count: valueCount,
        offset: valueOffset,
        size: total,
        valid: valueOffset + total <= size,
      });
    }
    const nextAt = offset + 2 + count * 12;
    const next = hasNext && nextAt + 4 <= size ? view.getUint32(nextAt, little) : 0;
    return { entries, next, repeated, tags: [...seen] };
  };

  const value = (entry: Entry, name: string): Uint8Array | null => {
    if (entry.valid) return tiff.subarray(entry.offset, entry.offset + entry.size);
    note("malformed", entry.offset, `${name} value outside the TIFF block`);
    return null;
  };

  const capped = (raw: Uint8Array, name: string, offset: number): Uint8Array => {
    if (raw.byteLength <= MAX_STRING_BYTES) return raw;
    note("limit", offset, `${name} longer than ${MAX_STRING_BYTES} bytes`);
    return raw.subarray(0, MAX_STRING_BYTES);
  };

  const parts = (ifd: Ifd, tag: number, name: string): string[] => {
    const entry = ifd.get(tag);
    if (!entry || ![1, 2, 7, 129].includes(entry.type)) return [];
    const raw = value(entry, name);
    if (!raw) return [];
    return utf8(capped(raw, name, entry.offset))
      .split("\0")
      .map((part) => part.trim())
      .filter((part) => part !== "");
  };
  const text = (ifd: Ifd, tag: number, name: string): string | null => {
    const entry = ifd.get(tag);
    if (!entry || ![1, 2, 7, 129].includes(entry.type)) return null;
    const raw = value(entry, name);
    if (!raw) return null;
    const first =
      utf8(capped(raw, name, entry.offset))
        .split("\0")[0]
        ?.trim() ?? "";
    return first === "" ? null : first;
  };

  const integer = (ifd: Ifd, tag: number, name: string): number | null => {
    const entry = ifd.get(tag);
    if (!entry || entry.count < 1) return null;
    if (!entry.valid) {
      value(entry, name); // records the warning
      return null;
    }
    switch (entry.type) {
      case 1:
      case 7:
        return view.getUint8(entry.offset);
      case 3:
        return view.getUint16(entry.offset, little);
      case 4:
      case 13:
        return view.getUint32(entry.offset, little);
      default:
        return null;
    }
  };

  const rationals = (ifd: Ifd, tag: number, name: string): number[] | null => {
    const entry = ifd.get(tag);
    if (!entry || (entry.type !== 5 && entry.type !== 10)) return null;
    if (!value(entry, name)) return null;
    const signed = entry.type === 10;
    const result: number[] = [];
    for (let i = 0; i < Math.min(entry.count, 4); i++) {
      const at = entry.offset + i * 8;
      const num = signed ? view.getInt32(at, little) : view.getUint32(at, little);
      const den = signed ? view.getInt32(at + 4, little) : view.getUint32(at + 4, little);
      result.push(den === 0 ? Number.NaN : num / den);
    }
    return result;
  };

  const ifd0 = readIfd(view.getUint32(4, little), "IFD0");
  const main = ifd0?.entries ?? EMPTY;
  const pointer = (tag: number, name: string): Ifd | null => {
    const offset = integer(main, tag, name);
    return offset === null ? null : (readIfd(offset, name)?.entries ?? EMPTY);
  };
  const exif = pointer(TAG.exifIfd, "Exif IFD") ?? EMPTY;
  const gpsIfd = pointer(TAG.gpsIfd, "GPS IFD");
  const ifd1 = ifd0 && ifd0.next !== 0 ? readIfd(ifd0.next, "IFD1") : null;
  if (ifd1 && ifd1.next !== 0) note("nonstandard", ifd1.next, "IFDs after IFD1 are not read");

  // Degrees from 1–3 rationals (d, m, s) and a reference letter.
  const degrees = (
    values: number[] | null,
    ref: string | null,
    max: number,
    positive: string,
    negative: string,
  ): number | null => {
    if (!values || values.length < 1 || values.length > 3) return null;
    const [d = 0, m = 0, s = 0] = values;
    const result = d + m / 60 + s / 3600;
    if (!Number.isFinite(result) || d < 0 || m < 0 || s < 0 || result > max) return null;
    if (ref === negative) return -result;
    if (ref === positive) return result;
    if (ref === null) {
      note("nonstandard", 0, `GPS reference missing; ${positive} assumed`);
      return result;
    }
    return null;
  };

  let gps: GpsInfo | null = null;
  if (gpsIfd) {
    const lat = rationals(gpsIfd, TAG.gpsLatitude, "GPSLatitude");
    const lon = rationals(gpsIfd, TAG.gpsLongitude, "GPSLongitude");
    let position: GpsPosition | null = null;
    if (lat || lon) {
      const latitude = degrees(
        lat,
        text(gpsIfd, TAG.gpsLatitudeRef, "GPSLatitudeRef"),
        90,
        "N",
        "S",
      );
      const longitude = degrees(
        lon,
        text(gpsIfd, TAG.gpsLongitudeRef, "GPSLongitudeRef"),
        180,
        "E",
        "W",
      );
      if (latitude === null || longitude === null) {
        note("malformed", 0, "GPS position present but unreadable");
      } else {
        position = { latitude, longitude };
      }
    }
    const altitude = rationals(gpsIfd, TAG.gpsAltitude, "GPSAltitude")?.[0];
    const below = integer(gpsIfd, TAG.gpsAltitudeRef, "GPSAltitudeRef") === 1;
    gps = {
      tags: gpsIfd.size,
      position,
      altitude:
        altitude === undefined || !Number.isFinite(altitude) ? null : below ? -altitude : altitude,
    };
  }

  const orientation = integer(main, TAG.orientation, "Orientation");
  if (orientation !== null && (orientation < 1 || orientation > 8)) {
    note("nonstandard", 0, `Orientation ${orientation} is outside 1–8`);
  }

  const stored = main.get(TAG.orientation);
  const repeated = ifd0?.repeated.has(TAG.orientation) ?? false;
  const orientationEntry: OrientationEntry | null =
    stored || repeated ? { type: stored?.type ?? 0, count: stored?.count ?? 0, repeated } : null;

  let thumbnail: ExifInfo["thumbnail"] = null;
  if (ifd1) {
    const jpegOffset = integer(ifd1.entries, TAG.thumbnailOffset, "JPEGInterchangeFormat");
    const offset = jpegOffset ?? integer(ifd1.entries, TAG.stripOffsets, "StripOffsets");
    const length =
      jpegOffset === null
        ? integer(ifd1.entries, TAG.stripByteCounts, "StripByteCounts")
        : integer(ifd1.entries, TAG.thumbnailLength, "JPEGInterchangeFormatLength");
    if (offset !== null && length !== null && length > 0) {
      if (offset >= 8 && offset + length <= size) {
        thumbnail = { offset: start + offset, length };
      } else {
        note("malformed", offset, "IFD1 thumbnail outside the TIFF block");
      }
    }
  }

  // Read only when the value lies inside the block, so these informational tags never add a
  // warning (and never change `complete` or an Orientation outcome).
  const inside = (ifd: Ifd, tag: number) => ifd.get(tag)?.valid === true;
  const resolution = (tag: number, name: string): number | null => {
    const result = inside(main, tag) ? rationals(main, tag, name)?.[0] : undefined;
    return result === undefined || !Number.isFinite(result) ? null : result;
  };
  const count = (ifd: Ifd, tag: number, name: string): number | null =>
    inside(ifd, tag) ? integer(ifd, tag, name) : null;
  const densityValues: Density = {
    unit: count(main, TAG.resolutionUnit, "ResolutionUnit"),
    x: resolution(TAG.xResolution, "XResolution"),
    y: resolution(TAG.yResolution, "YResolution"),
    pixelWidth: count(exif, TAG.pixelXDimension, "PixelXDimension"),
    pixelHeight: count(exif, TAG.pixelYDimension, "PixelYDimension"),
  };
  const density = Object.values(densityValues).some((part) => part !== null) ? densityValues : null;

  const xpAuthor = main.get(TAG.xpAuthor);
  const xpRaw = xpAuthor?.type === 1 ? value(xpAuthor, "XPAuthor") : null;
  const xpText = xpRaw
    ? utf16Decoder
        .decode(capped(xpRaw, "XPAuthor", xpAuthor?.offset ?? 0))
        .split("\0")[0]
        ?.trim()
    : "";

  const comment = exif.get(TAG.userComment);
  const commentRaw = comment ? value(comment, "UserComment") : null;
  // The first 8 bytes name the character code; the comment follows.
  const userComment = commentRaw?.subarray(8).some((byte) => byte !== 0 && byte !== 0x20) ?? false;

  const info: ExifInfo = {
    byteOrder,
    make: text(main, TAG.make, "Make"),
    model: text(main, TAG.model, "Model"),
    software: text(main, TAG.software, "Software"),
    artist: text(main, TAG.artist, "Artist"),
    copyright: parts(main, TAG.copyright, "Copyright").join("; ") || null,
    xpAuthor: xpText || null,
    ownerName: text(exif, TAG.ownerName, "CameraOwnerName"),
    bodySerialNumber: text(exif, TAG.bodySerialNumber, "BodySerialNumber"),
    lensSerialNumber: text(exif, TAG.lensSerialNumber, "LensSerialNumber"),
    imageDescription: text(main, TAG.imageDescription, "ImageDescription"),
    dateTimeOriginal: text(exif, TAG.dateTimeOriginal, "DateTimeOriginal"),
    offsetTimeOriginal: text(exif, TAG.offsetTimeOriginal, "OffsetTimeOriginal"),
    dateTimeDigitized: text(exif, TAG.dateTimeDigitized, "DateTimeDigitized"),
    dateTime: text(main, TAG.dateTime, "DateTime"),
    orientation,
    orientationEntry,
    gps,
    thumbnail,
    makerNote: exif.has(TAG.makerNote),
    userComment,
  };
  return { info, ifd0Tags: ifd0?.tags ?? [], ifd1Tags: ifd1?.tags ?? [], density };
}
