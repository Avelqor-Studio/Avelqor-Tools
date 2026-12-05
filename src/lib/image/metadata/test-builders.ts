// Test-only builders for metadata variants. Everything is
// written byte by byte so each test states exactly what it parses. The image data comes from
// Pillow 12.2.0 (8×8 grey baseline JPEG, quality 50; 1×1 grey lossless WebP), so built files
// decode. Never imported by production code.
import { createHash } from "node:crypto";
import { crc32 } from "./crc32";

type Bytes = Uint8Array | readonly number[];

export function concat(...parts: readonly Bytes[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let p = 0;
  for (const part of parts) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

/** Latin-1 bytes (one byte per UTF-16 code unit). */
export const ascii = (text: string): Uint8Array =>
  Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

const hex = (text: string): Uint8Array =>
  Uint8Array.from(text.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));

const u16be = (n: number): number[] => [(n >>> 8) & 0xff, n & 0xff];
const u32be = (n: number): number[] => [n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u32le = (n: number): number[] => u32be(n).reverse();

// --- TIFF / EXIF ------------------------------------------------------------------------------

export const BYTE = 1;
export const ASCII = 2;
export const SHORT = 3;
export const LONG = 4;
const RATIONAL = 5;
export const UNDEFINED = 7;
export const UTF8 = 129;

export interface TiffEntry {
  readonly tag: number;
  readonly type: number;
  /** Numbers (RATIONAL: numerator, denominator pairs), a string (ASCII/UTF8) or raw bytes. */
  readonly value: readonly number[] | string | Uint8Array;
  /** Overrides the written count (for malformed variants). */
  readonly count?: number;
}

export interface TiffSpec {
  readonly byteOrder: "II" | "MM";
  readonly ifd0: readonly TiffEntry[];
  readonly exif?: readonly TiffEntry[];
  readonly gps?: readonly TiffEntry[];
  readonly ifd1?: readonly TiffEntry[];
  /** Added to IFD1 as JPEGInterchangeFormat / Length. */
  readonly thumbnail?: Uint8Array;
}

const SIZES: Readonly<Record<number, number>> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  9: 4,
  10: 8,
  129: 1,
};

function encodeValue(entry: TiffEntry, little: boolean): { bytes: Uint8Array; count: number } {
  const { type, value } = entry;
  if (typeof value === "string") {
    const bytes = concat(type === UTF8 ? utf8(value) : ascii(value), [0]);
    return { bytes, count: bytes.length };
  }
  if (value instanceof Uint8Array) return { bytes: value, count: value.length };
  const size = type === RATIONAL || type === 10 ? 4 : (SIZES[type] ?? 1);
  const bytes = new Uint8Array(value.length * size);
  const view = new DataView(bytes.buffer);
  value.forEach((n, i) => {
    if (size === 1) view.setUint8(i, n);
    else if (size === 2) view.setUint16(i * 2, n, little);
    else view.setUint32(i * 4, n >>> 0, little);
  });
  return {
    bytes,
    count: size === 4 && (type === RATIONAL || type === 10) ? value.length / 2 : value.length,
  };
}

const ifdSize = (entries: readonly TiffEntry[], little: boolean): number =>
  2 +
  entries.length * 12 +
  4 +
  entries.reduce((sum, entry) => {
    const { bytes } = encodeValue(entry, little);
    return sum + (bytes.length > 4 ? bytes.length + (bytes.length & 1) : 0);
  }, 0);

/** A TIFF block: IFD0, Exif IFD, GPS IFD, IFD1, thumbnail; pointers filled in. */
export function buildTiff(spec: TiffSpec): Uint8Array {
  const little = spec.byteOrder === "II";
  const sorted = (entries: readonly TiffEntry[]) => [...entries].sort((a, b) => a.tag - b.tag);
  const pointer = (tag: number): TiffEntry => ({ tag, type: LONG, value: [0] });
  let ifd0 = [...spec.ifd0];
  if (spec.exif) ifd0.push(pointer(0x8769));
  if (spec.gps) ifd0.push(pointer(0x8825));
  let ifd1 = spec.ifd1 || spec.thumbnail ? [...(spec.ifd1 ?? [])] : null;
  if (ifd1 && spec.thumbnail) {
    ifd1.push(pointer(0x0201), { tag: 0x0202, type: LONG, value: [spec.thumbnail.length] });
  }
  const o0 = 8;
  const oExif = o0 + ifdSize(ifd0, little);
  const oGps = oExif + (spec.exif ? ifdSize(spec.exif, little) : 0);
  const o1 = oGps + (spec.gps ? ifdSize(spec.gps, little) : 0);
  const oThumb = o1 + (ifd1 ? ifdSize(ifd1, little) : 0);
  const end = oThumb + (spec.thumbnail?.length ?? 0);
  const fix = (entry: TiffEntry): TiffEntry =>
    entry.tag === 0x8769
      ? { ...entry, value: [oExif] }
      : entry.tag === 0x8825
        ? { ...entry, value: [oGps] }
        : entry;
  ifd0 = sorted(ifd0.map(fix));
  ifd1 = ifd1 && sorted(ifd1.map((e) => (e.tag === 0x0201 ? { ...e, value: [oThumb] } : e)));

  const out = new Uint8Array(end);
  const view = new DataView(out.buffer);
  out.set(ascii(spec.byteOrder), 0);
  view.setUint16(2, 42, little);
  view.setUint32(4, o0, little);
  const writeIfd = (at: number, entries: readonly TiffEntry[], next: number) => {
    view.setUint16(at, entries.length, little);
    let values = at + 2 + entries.length * 12 + 4;
    entries.forEach((entry, i) => {
      const p = at + 2 + i * 12;
      const { bytes, count } = encodeValue(entry, little);
      view.setUint16(p, entry.tag, little);
      view.setUint16(p + 2, entry.type, little);
      view.setUint32(p + 4, entry.count ?? count, little);
      if (bytes.length <= 4) {
        out.set(bytes, p + 8);
      } else {
        view.setUint32(p + 8, values, little);
        out.set(bytes, values);
        values += bytes.length + (bytes.length & 1);
      }
    });
    view.setUint32(at + 2 + entries.length * 12, next, little);
  };
  writeIfd(o0, ifd0, ifd1 ? o1 : 0);
  if (spec.exif) writeIfd(oExif, sorted(spec.exif), 0);
  if (spec.gps) writeIfd(oGps, sorted(spec.gps), 0);
  if (ifd1) writeIfd(o1, ifd1, 0);
  if (spec.thumbnail) out.set(spec.thumbnail, oThumb);
  return out;
}

/** GPS IFD entries for a position in decimal degrees (seconds to 1/100). */
export function gpsEntries(latitude: number, longitude: number, altitude?: number): TiffEntry[] {
  const dms = (value: number): number[] => {
    const abs = Math.abs(value);
    const d = Math.floor(abs);
    const m = Math.floor((abs - d) * 60);
    const s = Math.round(((abs - d) * 60 - m) * 60 * 100);
    return [d, 1, m, 1, s, 100];
  };
  const entries: TiffEntry[] = [
    { tag: 0x0000, type: BYTE, value: [2, 3, 0, 0] },
    { tag: 0x0001, type: ASCII, value: latitude < 0 ? "S" : "N" },
    { tag: 0x0002, type: RATIONAL, value: dms(latitude) },
    { tag: 0x0003, type: ASCII, value: longitude < 0 ? "W" : "E" },
    { tag: 0x0004, type: RATIONAL, value: dms(longitude) },
  ];
  if (altitude !== undefined) {
    entries.push(
      { tag: 0x0005, type: BYTE, value: [altitude < 0 ? 1 : 0] },
      { tag: 0x0006, type: RATIONAL, value: [Math.abs(altitude), 1] },
    );
  }
  return entries;
}

// --- JPEG -------------------------------------------------------------------------------------

/** DQT, SOF0 8×8 grey, DHT ×2, SOS, entropy data, EOI. */
export const JPEG_BODY = hex(
  "ffdb004300100b0c0e0c0a100e0d0e1211101318281a181616183123251d283a333d3c3933383740485c4e404457453738506d51575f626768673e4d71797064785c656763ffc0000b080008000801011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f002bffd9",
);

/**
 * 24×16 grey, black with a white 8×8 block at the top left, so every Orientation 1–8 displays
 * differently (size and corner). Pillow 12.2.0: `Image.new("L", (24, 16), 0)`, white block
 * pasted at (0, 0, 8, 8), saved as JPEG quality 90 with `optimize=True` (baseline) or
 * `progressive=True, optimize=True`; SOI and APP0 removed. The progressive body has six scans,
 * with a DHT between most of them.
 */
export const JPEG_BODY_MARKER = hex(
  "ffdb0043000302020302020303030304030304050805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f171816141812141514ffc0000b080010001801011100ffc40016000101010000000000000000000000000000090affc40014100100000000000000000000000000000000ffda0008010100003f00aa6cab803fffd9",
);

export const JPEG_BODY_PROGRESSIVE = hex(
  "ffdb0043000302020302020303030304030304050805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f171816141812141514ffc2000b080010001801011100ffc400160001010100000000000000000000000000000809ffda0008010100000001aa72ac3fffc40014100100000000000000000000000000000020ffda00080101000105025fffc40014100100000000000000000000000000000020ffda0008010100063f025fffc40014100100000000000000000000000000000020ffda0008010100013f215fffda0008010100000010ff00ffc40014100100000000000000000000000000000020ffda0008010100013f105fffd9",
);

export const JFIF = concat([0xff, 0xe0, 0x00, 0x10], ascii("JFIF\0"), [1, 1, 0, 0, 1, 0, 1, 0, 0]);

export function segment(marker: number, payload: Bytes): Uint8Array {
  return concat([0xff, marker], u16be(payload.length + 2), payload);
}

/** SOI, the given segments, then the image (8×8 by default); `trailer` goes after EOI. */
export function jpeg(
  segments: readonly Uint8Array[],
  trailer?: Uint8Array,
  body: Uint8Array = JPEG_BODY,
): Uint8Array {
  return concat([0xff, 0xd8], ...segments, body, trailer ?? []);
}

/** `body` with `segments` inserted before the DHT that precedes its second scan. */
export function betweenScans(body: Uint8Array, segments: readonly Uint8Array[]): Uint8Array {
  const sos = body.findIndex((byte, i) => byte === 0xff && body[i + 1] === 0xda);
  let at = -1;
  for (let i = sos + 2; i + 1 < body.length; i++) {
    if (body[i] === 0xff && body[i + 1] === 0xc4) {
      at = i;
      break;
    }
  }
  if (at < 0) throw new Error("body has a single scan");
  return concat(body.subarray(0, at), ...segments, body.subarray(at));
}

export const exifSegment = (tiff: Uint8Array): Uint8Array =>
  segment(0xe1, concat(ascii("Exif\0\0"), tiff));

/** EXIF APP1 with Make, Model and an Orientation. */
export function orientationTiff(orientation: number, byteOrder: "II" | "MM"): Uint8Array {
  return buildTiff({
    byteOrder,
    ifd0: [
      { tag: 0x010f, type: ASCII, value: "Avelqor" },
      { tag: 0x0110, type: ASCII, value: "Synthetic Fixture" },
      { tag: 0x0112, type: SHORT, value: [orientation] },
    ],
  });
}

export function xmpPacket(body: string, extra = ""): string {
  return (
    '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>\n' +
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    `<rdf:Description rdf:about="" ${extra}>${body}</rdf:Description></rdf:RDF></x:xmpmeta>\n` +
    '<?xpacket end="w"?>'
  );
}

export const xmpSegment = (xml: string): Uint8Array =>
  segment(0xe1, concat(ascii("http://ns.adobe.com/xap/1.0/\0"), utf8(xml)));

/**
 * Main XMP pointing at an extended packet split into `parts` APP1 segments (XMP Part 3,
 * §1.1.3.1). The GUID is the MD5 of the extended packet, as the spec requires.
 */
export function extendedXmpSegments(extended: string, parts: number): Uint8Array[] {
  const data = utf8(extended);
  const guid = createHash("md5").update(data).digest("hex").toUpperCase();
  const main = xmpSegment(
    xmpPacket("", `xmlns:xmpNote="http://ns.adobe.com/xmp/note/" xmpNote:HasExtendedXMP="${guid}"`),
  );
  const size = Math.ceil(data.length / parts);
  const segments = [main];
  for (let offset = 0; offset < data.length; offset += size) {
    segments.push(
      segment(
        0xe1,
        concat(
          ascii("http://ns.adobe.com/xmp/extension/\0"),
          ascii(guid),
          u32be(data.length),
          u32be(offset),
          data.subarray(offset, offset + size),
        ),
      ),
    );
  }
  return segments;
}

/** APP13 Photoshop IRB; with `byline`, an IPTC-NAA resource holding 2:80 By-line. */
export function photoshopSegment(byline: string | null): Uint8Array {
  const resource = (id: number, data: Uint8Array) =>
    concat(ascii("8BIM"), u16be(id), [0, 0], u32be(data.length), data, data.length & 1 ? [0] : []);
  const iptc =
    byline === null
      ? null
      : concat([0x1c, 2, 0, 0, 2, 0, 4], [0x1c, 2, 80], u16be(utf8(byline).length), utf8(byline));
  return segment(
    0xed,
    concat(
      ascii("Photoshop 3.0\0"),
      resource(0x03ed, new Uint8Array(16)), // ResolutionInfo-sized placeholder resource
      iptc ? resource(0x0404, iptc) : [],
    ),
  );
}

/** APP11 JUMBF packets (ISO 19566-5, JPEG XT): `payload` is the box content after jumb. */
export function jumbfSegments(instance: number, box: Uint8Array, packetSize: number): Uint8Array[] {
  const header = box.subarray(0, 8); // LBox + TBox, repeated in every packet
  const segments: Uint8Array[] = [];
  let z = 1;
  for (let offset = 8; offset < box.length || z === 1; offset += packetSize, z++) {
    const chunk = box.subarray(offset, offset + packetSize);
    segments.push(segment(0xeb, concat(ascii("JP"), u16be(instance), u32be(z), header, chunk)));
  }
  return segments;
}

/** A JUMBF superbox; `c2pa` sets the C2PA Manifest Store type UUID and label. */
export function jumbfBox(c2pa: boolean, content: Uint8Array): Uint8Array {
  const uuid = c2pa
    ? hex("6332706100110010800000aa00389b71")
    : hex("785f34b7f2ff4d2a9e2e5e2a5b4c6d7e");
  const label = concat(ascii(c2pa ? "c2pa" : "other"), [0]);
  const description = concat(u32be(8 + 16 + 1 + label.length), ascii("jumd"), uuid, [0x03], label);
  const inner = concat(u32be(8 + content.length), ascii("json"), content);
  return concat(u32be(8 + description.length + inner.length), ascii("jumb"), description, inner);
}

/**
 * A primary JPEG with an MPF APP2 indexing `secondary`, which follows EOI (CIPA DC-007:
 * offsets relative to the MP header's byte-order field).
 */
export function mpfJpeg(primarySegments: readonly Uint8Array[], secondary: Uint8Array): Uint8Array {
  const build = (secondaryOffset: number, primarySize: number) => {
    const tiff = buildTiff({
      byteOrder: "MM",
      ifd0: [
        { tag: 0xb000, type: UNDEFINED, value: ascii("0100") },
        { tag: 0xb001, type: LONG, value: [2] },
        {
          tag: 0xb002,
          type: UNDEFINED,
          value: concat(
            u32be(0x20030000),
            u32be(primarySize),
            u32be(0),
            u16be(0),
            u16be(0),
            u32be(0x00010001),
            u32be(secondary.length),
            u32be(secondaryOffset),
            u16be(0),
            u16be(0),
          ),
        },
      ],
    });
    const mpf = segment(0xe2, concat(ascii("MPF\0"), tiff));
    return jpeg([JFIF, ...primarySegments, mpf]);
  };
  const draft = build(0, 0);
  // The MP header (TIFF byte-order field) sits 8 bytes into the MPF segment: FF E2, length, "MPF\0".
  const mpfStart = 2 + JFIF.length + primarySegments.reduce((sum, s) => sum + s.length, 0) + 8;
  const primary = build(draft.length - mpfStart, draft.length);
  return concat(primary, secondary);
}

// --- PNG --------------------------------------------------------------------------------------

export function pngChunk(type: string, data: Bytes): Uint8Array {
  const body = concat(ascii(type), data);
  return concat(u32be(data.length), body, u32be(crc32(body)));
}

/** IHDR 1×1 grey, IDAT (zlib stored block), IEND. */
export const PNG_IHDR = pngChunk("IHDR", [...u32be(1), ...u32be(1), 8, 0, 0, 0, 0]);
// zlib header, final stored block of 2 bytes (filter 0, grey 128), Adler-32.
export const PNG_IDAT = pngChunk(
  "IDAT",
  [0x78, 0x01, 0x01, 0x02, 0x00, 0xfd, 0xff, 0x00, 0x80, 0x00, 0x82, 0x00, 0x81],
);
export const PNG_IEND = pngChunk("IEND", []);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Signature, IHDR, `before`, IDAT, `after`, IEND. */
export function png(before: readonly Uint8Array[], after: readonly Uint8Array[] = []): Uint8Array {
  return concat(PNG_SIGNATURE, PNG_IHDR, ...before, PNG_IDAT, ...after, PNG_IEND);
}

/** iTXt: keyword, compression flag, method 0, empty language and translated keyword, text. */
export const itxt = (keyword: string, text: Bytes, compressed = false): Uint8Array =>
  pngChunk("iTXt", concat(ascii(keyword), [0, compressed ? 1 : 0, 0, 0, 0], text));

const adler32 = (data: Uint8Array): number => {
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
};

/** zlib stream of stored (uncompressed) deflate blocks: valid input for every inflater. */
export function zlibStored(data: Uint8Array): Uint8Array {
  const blocks: Bytes[] = [[0x78, 0x01]];
  for (let p = 0; p < data.length || p === 0; p += 0xffff) {
    const part = data.subarray(p, p + 0xffff);
    const final = p + 0xffff >= data.length ? 1 : 0;
    blocks.push(
      [
        final,
        part.length & 0xff,
        part.length >>> 8,
        ~part.length & 0xff,
        (~part.length >>> 8) & 0xff,
      ],
      part,
    );
  }
  blocks.push(u32be(adler32(data)));
  return concat(...blocks);
}

export const pngIhdr = (width: number, height: number, depth: number, colorType: number) =>
  pngChunk("IHDR", [...u32be(width), ...u32be(height), depth, colorType, 0, 0, 0]);

/** IDAT holding `rows` of samples, each with filter type 0. */
const pngIdat = (rows: readonly (readonly number[])[]): Uint8Array =>
  pngChunk("IDAT", zlibStored(concat(...rows.map((row) => [0, ...row]))));

/** The signature followed by `chunks` as given (no IEND added). */
export const pngOf = (chunks: readonly Uint8Array[]): Uint8Array =>
  concat(PNG_SIGNATURE, ...chunks);

const rows = (width: number, height: number, pixel: (x: number, y: number) => readonly number[]) =>
  Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => pixel(x, y)).flat(),
  );

/** 24×16 grey, black with a white 8×8 block at the stored top left (as JPEG_BODY_MARKER). */
export const PNG_ORIENT_IHDR = pngIhdr(24, 16, 8, 0);
const ORIENT_ROWS = rows(24, 16, (x, y) => [x < 8 && y < 8 ? 255 : 0]);
export const PNG_ORIENT_IDAT = pngIdat(ORIENT_ROWS);

/** Signature, the orientation IHDR, `before`, IDAT, `after`, IEND. */
export const orientPng = (before: readonly Uint8Array[], after: readonly Uint8Array[] = []) =>
  pngOf([PNG_ORIENT_IHDR, ...before, PNG_ORIENT_IDAT, ...after, PNG_IEND]);

/** APNG acTL: `frames` frames, endless loop. */
export const actl = (frames: number) => pngChunk("acTL", [...u32be(frames), ...u32be(0)]);

/** APNG fcTL for a full 24×16 frame, 1/10 s, no dispose, source blend. */
export const fctl = (sequence: number) =>
  pngChunk("fcTL", [
    ...u32be(sequence),
    ...u32be(24),
    ...u32be(16),
    ...u32be(0),
    ...u32be(0),
    ...u16be(1),
    ...u16be(10),
    0,
    0,
  ]);

/** APNG fdAT holding the inverted orientation image. */
export const fdat = (sequence: number) =>
  pngChunk(
    "fdAT",
    concat(
      u32be(sequence),
      zlibStored(concat(...ORIENT_ROWS.map((row) => [0, ...row.map((value) => 255 - value)]))),
    ),
  );

/** Two-frame APNG whose first frame is the orientation image (shown by every decoder). */
export const orientApng = (before: readonly Uint8Array[] = []) =>
  pngOf([
    PNG_ORIENT_IHDR,
    actl(2),
    fctl(0),
    ...before,
    PNG_ORIENT_IDAT,
    fctl(1),
    fdat(2),
    PNG_IEND,
  ]);

/** 24×16 RGB: left half (200, 40, 40), right half grey 128; colour chunks visibly change it. */
const PNG_COLOUR_IHDR = pngIhdr(24, 16, 8, 2);
const PNG_COLOUR_IDAT = pngIdat(rows(24, 16, (x) => (x < 12 ? [200, 40, 40] : [128, 128, 128])));

export const colourPng = (before: readonly Uint8Array[], after: readonly Uint8Array[] = []) =>
  pngOf([PNG_COLOUR_IHDR, ...before, PNG_COLOUR_IDAT, ...after, PNG_IEND]);

/** iCCP: keyword, compression method 0, zlib-compressed profile. */
export const iccpChunk = (profile: Uint8Array, keyword = "ICC Profile"): Uint8Array =>
  pngChunk("iCCP", concat(ascii(keyword), [0, 0], zlibStored(profile)));

// --- ICC --------------------------------------------------------------------------------------

const s15 = (value: number): number[] => u32be(Math.round(value * 65536) >>> 0);
type Xyz = readonly [number, number, number];
const xyzTag = ([x, y, z]: Xyz) => concat(ascii("XYZ "), [0, 0, 0, 0], s15(x), s15(y), s15(z));

/**
 * Minimal ICC v2.1 RGB display profile: matrix/TRC (gamma 2.2), D50 white, sRGB primaries
 * adapted to D50 (IEC 61966-2-1, as LittleCMS writes them). `swap` exchanges the red and blue
 * columns, so an engine that applies the profile shows (200, 40, 40) as blue: a visible test.
 * Header fields chosen to look like a real profile (date, maker, model, creator).
 */
export function rgbProfile(swap: boolean): Uint8Array {
  const red: Xyz = [0.4361, 0.2225, 0.0139];
  const blue: Xyz = [0.1431, 0.0606, 0.7141];
  const [r, b] = swap ? [blue, red] : [red, blue];
  const description = "Test RGB";
  const desc = concat(
    ascii("desc"),
    [0, 0, 0, 0],
    u32be(description.length + 1),
    ascii(`${description}\0`),
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    new Uint8Array(67),
  );
  const curve = concat(ascii("curv"), [0, 0, 0, 0], u32be(1), [0x02, 0x33]);
  const tags: [string, Uint8Array][] = [
    ["desc", desc],
    ["wtpt", xyzTag([0.9642, 1, 0.8249])],
    ["rXYZ", xyzTag(r)],
    ["gXYZ", xyzTag([0.3851, 0.7169, 0.0971])],
    ["bXYZ", xyzTag(b)],
    ["rTRC", curve],
  ];
  const tableEnd = 128 + 4 + 12 * (tags.length + 2);
  const entries: Bytes[] = [];
  const data: Bytes[] = [];
  let offset = tableEnd;
  let curveOffset = 0;
  for (const [signature, tag] of tags) {
    if (signature === "rTRC") curveOffset = offset;
    entries.push(ascii(signature), u32be(offset), u32be(tag.length));
    const padded = concat(tag, new Uint8Array((4 - (tag.length % 4)) % 4));
    data.push(padded);
    offset += padded.length;
  }
  for (const signature of ["gTRC", "bTRC"])
    entries.push(ascii(signature), u32be(curveOffset), u32be(curve.length));
  const header = concat(
    u32be(offset),
    ascii("lcms"),
    [0x02, 0x10, 0, 0],
    ascii("mntrRGB XYZ "),
    [0x07, 0xea, 0, 11, 0, 1, 0, 12, 0, 0, 0, 0],
    ascii("acspMSFT"),
    [0, 0, 0, 0],
    ascii("TEST"),
    ascii("DEV1"),
    new Uint8Array(8),
    [0, 0, 0, 0],
    s15(0.9642),
    s15(1),
    s15(0.8249),
    ascii("AVQR"),
    new Uint8Array(16),
    new Uint8Array(28),
  );
  return concat(header, u32be(tags.length + 2), ...entries, ...data);
}

// --- WebP -------------------------------------------------------------------------------------

/** VP8L data of a 1×1 grey lossless image (17 bytes, odd: needs a pad byte). */
export const VP8L = hex("2f000000000750c00216b0ff8188e87f00");

export function riffChunk(fourcc: string, data: Bytes): Uint8Array {
  return concat(ascii(fourcc), u32le(data.length), data, data.length & 1 ? [0] : []);
}

/** VP8X with `flags` and a 1×1 canvas. */
export const vp8x = (flags: number): Uint8Array =>
  riffChunk("VP8X", [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

/** RIFF header (size computed unless given) and chunks. */
export function webp(chunks: readonly Uint8Array[], riffSize?: number): Uint8Array {
  const body = concat(ascii("WEBP"), ...chunks);
  return concat(ascii("RIFF"), u32le(riffSize ?? body.length), body);
}

/** VP8X with `flags` and a `width`×`height` canvas. */
export const vp8xCanvas = (flags: number, width: number, height: number): Uint8Array =>
  riffChunk("VP8X", [
    flags,
    0,
    0,
    0,
    ...u32le(width - 1).slice(0, 3),
    ...u32le(height - 1).slice(0, 3),
  ]);

// The 24×16 orientation image (as PNG_ORIENT_IDAT) and a (200, 40, 40) 24×16 fill, encoded by
// Pillow 12.2.0 with libwebp 1.6.0:
// lossless (`lossless=True, exact=True, method=6`), lossy (`quality=90, method=6`), lossy with
// one transparent pixel at (23, 15) (`alpha_quality=100`), and a two-frame lossless animation
// (the orientation image, then white; 100 ms, loop 0).
export const VP8L_ORIENT = hex("2f17c003000f30fff33ffff31f78100b26f397ee0d21a2ff1310d30f");
export const VP8_ORIENT = hex(
  "b002009d012a180010003e31148842a22121180400200304b480003d900000fefa15ffffdbfafffdbdeffffeddb00000",
);
export const ALPH_ORIENT = hex("01100b26f3974ea13322b2fb00");
export const VP8L_RED = hex("2f17c003000750942217a5ff8188e87f00");
export const ANIM_ORIENT = hex("000000000000");
export const ANMF_ORIENT = [
  hex(
    "0000000000001700000f0000640000025650384c1c0000002f17c003000f30fff33ffff31f78100b26f397ee0d21a2ff1310d30f",
  ),
  hex(
    "0000000000001700000f0000640000005650384c1c0000002f17c003100f30fff33ffff31ff0100b26f94bef0d21a2ff1310d30f",
  ),
] as const;
