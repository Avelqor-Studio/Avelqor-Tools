// Metadata report shown before cleaning and after it. Sniffs the format by
// signature, walks the container once and reads the fields from its units. Synchronous, copies
// nothing, never throws: problems become warnings and `complete: false`.
import {
  BOX_JUMB,
  hasAscii,
  indexOfByte,
  isC2paStore,
  isComplete,
  jumbfBox,
  latin1,
  MAX_INPUT_BYTES,
  MAX_IRB_RESOURCES,
  MAX_TRAILER_IMAGES,
  MAX_XMP_SEARCH_BYTES,
  utf8,
  viewOf,
  type Warning,
  warn,
} from "./common";
import { type JpegLayout, scanJpeg, XMP_EXTENSION_NAMESPACE, XMP_NAMESPACE } from "./jpeg";
import { scanPng } from "./png";
import { type Density, type ExifInfo, type GpsPosition, readTiff, readTiffDetails } from "./tiff";
import { scanWebp, VP8X_EXIF, VP8X_ICC, VP8X_XMP } from "./webp";

export type ImageFormat = "jpeg" | "png" | "webp";

interface XmpInfo {
  /** Main XMP packets (JPEG APP1, PNG iTXt, WebP `XMP `). */
  readonly packets: number;
  /** JPEG extended-XMP segments. */
  readonly extendedParts: number;
  /** Every extended-XMP GUID's parts add up to its declared length. */
  readonly extendedComplete: boolean;
  /** A packet is zlib-compressed and was not searched. */
  readonly compressed: boolean;
  /** `exif:GPSLatitude` / `exif:GPSLongitude` from the first packet that has both. */
  readonly position: GpsPosition | null;
  /** `dcterms:provenance`: a C2PA manifest stored outside the file (C2PA 2.2). */
  readonly c2paRemote: boolean;
}

interface C2paInfo {
  /** APP11 segments, or `caBX` / `C2PA` chunks. */
  readonly units: number;
  /** JUMBF bytes, without APP11 packet headers. */
  readonly bytes: number;
  /** Packets in sequence and contiguous, and the JUMBF box length matches. */
  readonly complete: boolean;
}

interface CommentInfo {
  readonly source: "jpeg-com" | "png-text";
  /** PNG text keyword. */
  readonly keyword: string | null;
  readonly offset: number;
}

interface TrailerInfo {
  readonly bytes: number;
  /** JPEG images after EOI (MPF secondary images), read one level deep. */
  readonly images: number;
  readonly exif: boolean;
  readonly gps: boolean;
  readonly xmp: boolean;
}

export interface MetadataReport {
  readonly format: ImageFormat | null;
  /** False when any data was left unread (truncated, malformed, a limit, unsupported). */
  readonly complete: boolean;
  readonly warnings: readonly Warning[];
  /** The first EXIF block; null when there is none. */
  readonly exif: ExifInfo | null;
  /** Tag numbers in the first EXIF block's IFD0, in file order (for verification). */
  readonly exifIfd0Tags: readonly number[];
  /** Tag numbers in the first EXIF block's IFD1 (thumbnail IFD); empty when there is none. */
  readonly exifIfd1Tags: readonly number[];
  /** The first EXIF block's resolution and pixel dimension tags (intrinsic size). */
  readonly exifDensity: Density | null;
  readonly xmp: XmpInfo | null;
  readonly iptc: boolean;
  readonly c2pa: C2paInfo | null;
  readonly comments: readonly CommentInfo[];
  readonly icc: boolean;
  /** PNG `sRGB` chunk. */
  readonly srgb: boolean;
  /** JPEG APP2 MPF (multi-picture). */
  readonly mpf: boolean;
  /** JPEG APP0 thumbnail: a JFIF APP0 declaring a thumbnail size, or a JFXX extension. */
  readonly jfifThumbnail: boolean;
  /** PNG `tIME` as "YYYY-MM-DD HH:MM:SS" (UTC). */
  readonly pngTime: string | null;
  /** JPEG bytes after EOI. */
  readonly trailer: TrailerInfo | null;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

interface Draft extends Mutable<Omit<MetadataReport, "xmp" | "c2pa" | "comments" | "warnings">> {
  warnings: Warning[];
  comments: CommentInfo[];
  xmp: Mutable<XmpInfo> | null;
  c2pa: Mutable<C2paInfo> | null;
  exifBlocks: number;
  extended: Map<string, { declared: number; received: number }>;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Format by signature, never by file name or MIME type. */
export function sniffFormat(bytes: Uint8Array): ImageFormat | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return "png";
  if (hasAscii(bytes, 0, "RIFF") && hasAscii(bytes, 8, "WEBP")) return "webp";
  return null;
}

/** Reads the metadata summary of a JPEG, PNG or WebP file. Never throws. */
export function readMetadata(bytes: Uint8Array): MetadataReport {
  const draft: Draft = {
    format: null,
    complete: false,
    warnings: [],
    exif: null,
    exifIfd0Tags: [],
    exifIfd1Tags: [],
    exifDensity: null,
    xmp: null,
    iptc: false,
    c2pa: null,
    comments: [],
    icc: false,
    srgb: false,
    mpf: false,
    jfifThumbnail: false,
    pngTime: null,
    trailer: null,
    exifBlocks: 0,
    extended: new Map(),
  };
  try {
    if (bytes.byteLength > MAX_INPUT_BYTES) {
      warn(draft.warnings, "limit", 0, `input larger than ${MAX_INPUT_BYTES} bytes`);
    } else {
      draft.format = sniffFormat(bytes);
      if (draft.format === "jpeg") readJpeg(draft, bytes);
      else if (draft.format === "png") readPng(draft, bytes);
      else if (draft.format === "webp") readWebp(draft, bytes);
      else warn(draft.warnings, "unsupported", 0, "not a JPEG, PNG or WebP file");
    }
  } catch (error) {
    // Defence in depth: the fuzz tests assert this never happens.
    warn(draft.warnings, "internal-error", 0, String(error));
  }
  if (draft.xmp && draft.extended.size > 0) {
    draft.xmp.extendedComplete = [...draft.extended.values()].every(
      (part) => part.received === part.declared,
    );
  }
  return {
    format: draft.format,
    complete: isComplete(draft.warnings),
    warnings: draft.warnings,
    exif: draft.exif,
    exifIfd0Tags: draft.exifIfd0Tags,
    exifIfd1Tags: draft.exifIfd1Tags,
    exifDensity: draft.exifDensity,
    xmp: draft.xmp,
    iptc: draft.iptc,
    c2pa: draft.c2pa,
    comments: draft.comments,
    icc: draft.icc,
    srgb: draft.srgb,
    mpf: draft.mpf,
    jfifThumbnail: draft.jfifThumbnail,
    pngTime: draft.pngTime,
    trailer: draft.trailer,
  };
}

function addExif(draft: Draft, bytes: Uint8Array, start: number, length: number): void {
  draft.exifBlocks++;
  if (draft.exifBlocks > 1) {
    warn(draft.warnings, "duplicate", start, "more than one EXIF block; only the first is read");
    return;
  }
  const details = readTiffDetails(bytes, start, length, draft.warnings);
  draft.exif = details.info;
  draft.exifIfd0Tags = details.ifd0Tags;
  draft.exifIfd1Tags = details.ifd1Tags;
  draft.exifDensity = details.density;
}

/** EXIF payload in PNG/WebP: TIFF directly, tolerating a stray `Exif\0\0` prefix. */
function addBareExif(draft: Draft, bytes: Uint8Array, start: number, length: number): void {
  if (length >= 6 && hasAscii(bytes, start, "Exif\0\0")) {
    warn(draft.warnings, "nonstandard", start, "EXIF chunk starts with an Exif\\0\\0 prefix");
    addExif(draft, bytes, start + 6, length - 6);
  } else {
    addExif(draft, bytes, start, length);
  }
}

function xmpDraft(draft: Draft): Mutable<XmpInfo> {
  draft.xmp ??= {
    packets: 0,
    extendedParts: 0,
    extendedComplete: true,
    compressed: false,
    position: null,
    c2paRemote: false,
  };
  return draft.xmp;
}

// XMP GPSCoordinate: "DDD,MM,SSk" or "DDD,MM.mmk" (XMP Specification Part 2, EXIF schema).
const XMP_LATITUDE =
  /exif:GPSLatitude\s*=\s*(?:"([^"]*)"|'([^']*)')|<exif:GPSLatitude(?:\s[^>]*)?>([^<]*)<\/exif:GPSLatitude>/;
const XMP_LONGITUDE =
  /exif:GPSLongitude\s*=\s*(?:"([^"]*)"|'([^']*)')|<exif:GPSLongitude(?:\s[^>]*)?>([^<]*)<\/exif:GPSLongitude>/;
const XMP_COORDINATE = /^\s*(\d{1,3}),(\d{1,2}(?:\.\d+)?)(?:,(\d{1,2}(?:\.\d+)?))?([NSEW])\s*$/;

function xmpValue(text: string, pattern: RegExp): string | null {
  const match = pattern.exec(text);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
}

function xmpDegrees(value: string, max: number, positive: string, negative: string): number | null {
  const match = XMP_COORDINATE.exec(value);
  if (!match) return null;
  const [, d = "", m = "", s = "0", ref] = match;
  const result = Number(d) + Number(m) / 60 + Number(s) / 3600;
  if (result > max || (ref !== positive && ref !== negative)) return null;
  return ref === negative ? -result : result;
}

function addXmp(draft: Draft, bytes: Uint8Array, start: number, length: number): void {
  const xmp = xmpDraft(draft);
  let packet = bytes.subarray(start, start + length);
  if (packet.byteLength > MAX_XMP_SEARCH_BYTES) {
    warn(draft.warnings, "limit", start, `XMP longer than ${MAX_XMP_SEARCH_BYTES} bytes`);
    packet = packet.subarray(0, MAX_XMP_SEARCH_BYTES);
  }
  const text = utf8(packet);
  if (text.includes("dcterms:provenance")) xmp.c2paRemote = true;
  if (xmp.position) return;
  const lat = xmpValue(text, XMP_LATITUDE);
  const lon = xmpValue(text, XMP_LONGITUDE);
  if (lat === null && lon === null) return;
  const latitude = lat === null ? null : xmpDegrees(lat, 90, "N", "S");
  const longitude = lon === null ? null : xmpDegrees(lon, 180, "E", "W");
  if (latitude === null || longitude === null) {
    warn(draft.warnings, "malformed", start, "XMP GPS position present but unreadable");
  } else {
    xmp.position = { latitude, longitude };
  }
}

function addCompressedXmp(draft: Draft, offset: number): void {
  xmpDraft(draft).compressed = true;
  warn(draft.warnings, "unsupported", offset, "compressed XMP is not searched");
}

/** A whole C2PA store in one PNG `caBX` or RIFF `C2PA` chunk. */
function addC2paChunk(draft: Draft, bytes: Uint8Array, start: number, length: number): void {
  const view = viewOf(bytes);
  const box = jumbfBox(view, start, start + length);
  const valid = box?.length === length && isC2paStore(bytes, view, start, start + length);
  if (!valid) warn(draft.warnings, "nonstandard", start, "C2PA chunk is not a whole C2PA store");
  draft.c2pa ??= { units: 0, bytes: 0, complete: true };
  draft.c2pa.units++;
  draft.c2pa.bytes += length;
  draft.c2pa.complete &&= valid;
}

// --- JPEG -------------------------------------------------------------------------------------

function readJpeg(draft: Draft, bytes: Uint8Array): void {
  const layout = scanJpeg(bytes);
  draft.warnings.push(...layout.warnings);
  readJpegUnits(draft, bytes, layout);
  readC2paSegments(draft, bytes, layout);
  if (layout.trailerOffset !== null) readTrailer(draft, bytes, layout.trailerOffset);
}

function readJpegUnits(draft: Draft, bytes: Uint8Array, layout: JpegLayout): void {
  const view = viewOf(bytes);
  for (const unit of layout.units) {
    const { dataOffset: data, dataLength: size } = unit;
    switch (unit.kind) {
      case "exif":
        addExif(draft, bytes, data + 6, size - 6);
        break;
      case "xmp":
        xmpDraft(draft).packets++;
        addXmp(draft, bytes, data + XMP_NAMESPACE.length, size - XMP_NAMESPACE.length);
        break;
      case "xmp-extended": {
        // GUID (32 ASCII), full length, offset of this part, then the part (XMP Part 3, §1.1.3.1).
        const header = XMP_EXTENSION_NAMESPACE.length;
        const xmp = xmpDraft(draft);
        xmp.extendedParts++;
        if (size < header + 40) {
          warn(draft.warnings, "malformed", data, "extended XMP segment too short");
          xmp.extendedComplete = false;
          break;
        }
        const guid = latin1(bytes, data + header, 32);
        const part = draft.extended.get(guid) ?? { declared: 0, received: 0 };
        part.declared = view.getUint32(data + header + 32);
        part.received += size - header - 40;
        draft.extended.set(guid, part);
        addXmp(draft, bytes, data + header + 40, size - header - 40);
        break;
      }
      case "jfif":
        // JFIF 1.02: Xthumbnail and Ythumbnail at bytes 12 and 13 (the rule strip-jpeg uses);
        // every JFXX extension (codes 0x10, 0x11, 0x13) is a thumbnail.
        if (
          hasAscii(bytes, data, "JFXX\0") ||
          (size >= 14 && (bytes[data + 12] !== 0 || bytes[data + 13] !== 0))
        ) {
          draft.jfifThumbnail = true;
        }
        break;
      case "icc":
        draft.icc = true;
        break;
      case "mpf":
        draft.mpf = true;
        break;
      case "photoshop":
        if (readIrb(draft, bytes, data + 14, data + size)) draft.iptc = true;
        break;
      case "comment":
        draft.comments.push({ source: "jpeg-com", keyword: null, offset: unit.offset });
        break;
      default:
        break;
    }
  }
}

/** Photoshop image resources; true when one is IPTC-NAA (0x0404) with data. */
function readIrb(draft: Draft, bytes: Uint8Array, start: number, end: number): boolean {
  const view = viewOf(bytes);
  let found = false;
  let p = start;
  for (let n = 0; p < end; n++) {
    if (n >= MAX_IRB_RESOURCES) {
      warn(draft.warnings, "limit", p, `more than ${MAX_IRB_RESOURCES} Photoshop resources`);
      break;
    }
    if (p + 8 > end || !hasAscii(bytes, p, "8BIM")) {
      if (bytes.subarray(p, end).some((byte) => byte !== 0)) {
        warn(draft.warnings, "malformed", p, "Photoshop resource without 8BIM signature");
      }
      break;
    }
    const nameLength = bytes[p + 6] ?? 0;
    const sizeAt = p + 6 + ((nameLength + 2) & ~1); // Pascal string padded to even length
    if (sizeAt + 4 > end) {
      warn(draft.warnings, "malformed", p, "Photoshop resource header past the segment");
      break;
    }
    const size = view.getUint32(sizeAt);
    const dataEnd = sizeAt + 4 + size;
    if (dataEnd > end) {
      warn(draft.warnings, "malformed", p, "Photoshop resource data past the segment");
      break;
    }
    if (view.getUint16(p + 4) === 0x0404 && size > 0) found = true;
    p = dataEnd + (size & 1);
  }
  return found;
}

/** APP11 C2PA packets: per box instance, Z runs 1, 2, 3 … over contiguous segments. */
function readC2paSegments(draft: Draft, bytes: Uint8Array, layout: JpegLayout): void {
  const view = viewOf(bytes);
  const stores = new Map<
    number,
    { next: number; end: number; total: number; bytes: number; ok: boolean }
  >();
  let units = 0;
  let first = 0;
  for (const unit of layout.units) {
    if (unit.kind !== "c2pa") continue;
    if (units++ === 0) first = unit.offset;
    const data = unit.dataOffset;
    const instance = view.getUint16(data + 2);
    const sequence = view.getUint32(data + 4);
    const box = jumbfBox(view, data + 8, data + unit.dataLength);
    const payload = unit.dataLength - 8;
    const store = stores.get(instance);
    if (sequence === 1 || !store) {
      // classify() marks a segment c2pa only after its instance's packet 1, so store exists
      // here unless that packet repeats.
      stores.set(instance, {
        next: 2,
        end: unit.end,
        total: box?.length ?? -1,
        bytes: payload,
        ok: sequence === 1 && box?.type === BOX_JUMB && !store,
      });
      continue;
    }
    store.ok &&= sequence === store.next && unit.offset === store.end && box?.type === BOX_JUMB;
    store.bytes += payload - (box?.header ?? 8);
    store.next++;
    store.end = unit.end;
  }
  if (units === 0) return;
  const all = [...stores.values()];
  draft.c2pa = {
    units,
    bytes: all.reduce((sum, store) => sum + store.bytes, 0),
    complete: all.every((store) => store.ok && store.bytes === store.total),
  };
  if (!draft.c2pa.complete) {
    warn(draft.warnings, "nonstandard", first, "C2PA APP11 packets incomplete");
  }
}

/** JPEG images after EOI (MPF secondary images), each read once; no deeper. */
function readTrailer(draft: Draft, bytes: Uint8Array, start: number): void {
  const trailer: Mutable<TrailerInfo> = {
    bytes: bytes.byteLength - start,
    images: 0,
    exif: false,
    gps: false,
    xmp: false,
  };
  draft.trailer = trailer;
  let p: number | null = start;
  while (p !== null && bytes[p] === 0xff && bytes[p + 1] === 0xd8) {
    if (trailer.images >= MAX_TRAILER_IMAGES) {
      warn(draft.warnings, "limit", p, `more than ${MAX_TRAILER_IMAGES} images after EOI`);
      break;
    }
    trailer.images++;
    const layout = scanJpeg(bytes, p);
    draft.warnings.push(...layout.warnings.filter((w) => w.code !== "trailing-data"));
    for (const unit of layout.units) {
      if (unit.kind === "exif") {
        trailer.exif = true;
        const info = readTiff(bytes, unit.dataOffset + 6, unit.dataLength - 6, draft.warnings);
        if (info.gps && (info.gps.tags > 0 || info.gps.position)) trailer.gps = true;
      } else if (unit.kind === "xmp" || unit.kind === "xmp-extended") {
        trailer.xmp = true;
      }
    }
    p = layout.complete ? layout.trailerOffset : null;
  }
}

// --- PNG --------------------------------------------------------------------------------------

const XMP_KEYWORD = "XML:com.adobe.xmp";

function readPng(draft: Draft, bytes: Uint8Array): void {
  const layout = scanPng(bytes);
  draft.warnings.push(...layout.warnings);
  for (const unit of layout.units) {
    const { dataOffset: data, dataLength: size } = unit;
    switch (unit.type) {
      case "eXIf":
        addBareExif(draft, bytes, data, size);
        break;
      case "iCCP":
        draft.icc = true;
        break;
      case "sRGB":
        draft.srgb = true;
        break;
      case "caBX":
        addC2paChunk(draft, bytes, data, size);
        break;
      case "tIME":
        draft.pngTime = pngTime(draft, bytes, data, size);
        break;
      case "tEXt":
      case "zTXt":
      case "iTXt":
        readPngText(draft, bytes, unit.type, unit.offset, data, data + size);
        break;
      default:
        break;
    }
  }
}

function pngTime(draft: Draft, bytes: Uint8Array, data: number, size: number): string | null {
  if (size !== 7) {
    warn(draft.warnings, "malformed", data, `tIME chunk of ${size} bytes, not 7`);
    return null;
  }
  const view = viewOf(bytes);
  const two = (i: number) => String(bytes[data + i] ?? 0).padStart(2, "0");
  return `${String(view.getUint16(data)).padStart(4, "0")}-${two(2)}-${two(3)} ${two(4)}:${two(5)}:${two(6)}`;
}

function readPngText(
  draft: Draft,
  bytes: Uint8Array,
  type: string,
  offset: number,
  data: number,
  end: number,
): void {
  const keywordEnd = indexOfByte(bytes, 0, data, Math.min(end, data + 80));
  if (keywordEnd === -1) {
    warn(draft.warnings, "malformed", offset, `${type} chunk without a keyword`);
    return;
  }
  const keyword = latin1(bytes, data, keywordEnd - data);
  let compressed = type === "zTXt";
  let text = keywordEnd + 1;
  if (type === "iTXt") {
    // Compression flag, method, language tag\0, translated keyword\0, text.
    compressed = bytes[keywordEnd + 1] === 1;
    const languageEnd = indexOfByte(bytes, 0, keywordEnd + 3, end);
    const translatedEnd = languageEnd === -1 ? -1 : indexOfByte(bytes, 0, languageEnd + 1, end);
    if (translatedEnd === -1) {
      warn(draft.warnings, "malformed", offset, "iTXt chunk header incomplete");
      return;
    }
    text = translatedEnd + 1;
  }

  if (keyword === XMP_KEYWORD) {
    xmpDraft(draft).packets++;
    if (compressed) addCompressedXmp(draft, offset);
    else addXmp(draft, bytes, text, end - text);
    return;
  }
  // ImageMagick "raw profiles": hex-encoded, usually zlib-compressed; not decoded here.
  const raw = /^Raw profile type (\w+)$/i.exec(keyword)?.[1]?.toLowerCase();
  if (raw === "iptc" || raw === "8bim") {
    draft.iptc = true;
  } else if (raw === "exif" || raw === "app1") {
    warn(draft.warnings, "unsupported", offset, `EXIF in a PNG ${type} chunk is not read`);
  } else if (raw === "xmp") {
    xmpDraft(draft).packets++;
    addCompressedXmp(draft, offset);
  } else {
    draft.comments.push({ source: "png-text", keyword, offset });
  }
}

// --- WebP -------------------------------------------------------------------------------------

function readWebp(draft: Draft, bytes: Uint8Array): void {
  const layout = scanWebp(bytes);
  draft.warnings.push(...layout.warnings);
  let exif = false;
  let xmp = false;
  for (const unit of layout.units) {
    const { dataOffset: data, dataLength: size } = unit;
    switch (unit.fourcc) {
      case "EXIF":
        exif = true;
        addBareExif(draft, bytes, data, size);
        break;
      case "XMP ":
        xmp = true;
        xmpDraft(draft).packets++;
        addXmp(draft, bytes, data, size);
        break;
      case "ICCP":
        draft.icc = true;
        break;
      case "C2PA":
        addC2paChunk(draft, bytes, data, size);
        break;
      default:
        break;
    }
  }
  const flags = layout.vp8xFlags;
  if (flags !== null && layout.complete) {
    const checks: [string, boolean, boolean][] = [
      ["ICC", (flags & VP8X_ICC) !== 0, draft.icc],
      ["EXIF", (flags & VP8X_EXIF) !== 0, exif],
      ["XMP", (flags & VP8X_XMP) !== 0, xmp],
    ];
    for (const [name, flag, chunk] of checks) {
      if (flag === chunk) continue;
      warn(
        draft.warnings,
        "nonstandard",
        layout.vp8xFlagsOffset ?? 0,
        `VP8X ${name} flag does not match the chunks`,
      );
    }
  }
}
