import { readMetadata } from "../../lib/image/metadata/read";
import { stripMetadata } from "../../lib/image/metadata/strip";
import { findResidue } from "../../lib/image/metadata/verify";
import type { ExampleInputs, ToolExample } from "../types";

// The worked example: the build writes a small JPEG that holds the frontmatter's
// camera, date and GPS position in EXIF, runs it through the same scanner, stripper and
// verification as the island, and reports what each step returned. Nothing on the page is typed
// by hand. Build time only: tool.ts is read by the routes and layouts, never by an island.

/**
 * Image data of a 24×16 grey baseline JPEG (DQT, SOF0, DHT, SOS, scan, EOI) without SOI or APP
 * segments: Pillow 12.2.0, quality 90, the `JPEG_BODY_MARKER` of the metadata tests.
 */
const IMAGE_DATA =
  "ffdb0043000302020302020303030304030304050805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f171816141812141514ffc0000b080010001801011100ffc40016000101010000000000000000000000000000090affc40014100100000000000000000000000000000000ffda0008010100003f00aa6cab803fffd9";

const ASCII = 2;
const SHORT = 3;
const LONG = 4;
const RATIONAL = 5;
const BYTE = 1;

interface Entry {
  readonly tag: number;
  readonly type: number;
  readonly count: number;
  readonly value: Uint8Array;
}

const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];

function ascii(tag: number, text: string): Entry {
  if (!/^[\x20-\x7e]*$/.test(text)) throw new Error(`example: "${text}" must be printable ASCII`);
  const value = Uint8Array.from([...text, "\0"].map((char) => char.charCodeAt(0)));
  return { tag, type: ASCII, count: value.length, value };
}

/** Degrees, minutes and seconds (1/100) of a decimal coordinate, as three RATIONALs. */
function dms(tag: number, decimal: number): Entry {
  const abs = Math.abs(decimal);
  const degrees = Math.floor(abs);
  const minutes = Math.floor((abs - degrees) * 60);
  const seconds = Math.round(((abs - degrees) * 60 - minutes) * 6000);
  const parts = [degrees, 1, minutes, 1, seconds, 100];
  return { tag, type: RATIONAL, count: 3, value: Uint8Array.from(parts.flatMap(be32)) };
}

const pointer = (tag: number, offset: number): Entry => ({
  tag,
  type: LONG,
  count: 1,
  value: Uint8Array.from(be32(offset)),
});

const ifdSize = (entries: readonly Entry[]) =>
  2 + entries.length * 12 + 4 + entries.reduce((sum, e) => sum + outOfLine(e), 0);
const outOfLine = (entry: Entry) =>
  entry.value.length > 4 ? entry.value.length + (entry.value.length & 1) : 0;

/** One big-endian IFD at `start`, values over 4 bytes after the entries, no next IFD. */
function writeIfd(entries: readonly Entry[], start: number): number[] {
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  const head: number[] = [...be16(sorted.length)];
  const data: number[] = [];
  let dataOffset = start + 2 + sorted.length * 12 + 4;
  for (const entry of sorted) {
    head.push(...be16(entry.tag), ...be16(entry.type), ...be32(entry.count));
    if (entry.value.length <= 4) {
      head.push(...entry.value, ...Array(4 - entry.value.length).fill(0));
    } else {
      head.push(...be32(dataOffset));
      data.push(...entry.value, ...(entry.value.length & 1 ? [0] : []));
      dataOffset += outOfLine(entry);
    }
  }
  return [...head, ...be32(0), ...data];
}

interface Capture {
  readonly make: string;
  readonly model: string;
  readonly dateTaken: string;
  readonly latitude: number;
  readonly longitude: number;
}

/** A JPEG whose EXIF holds the capture: IFD0 Make, Model, Orientation 1; DateTimeOriginal; GPS. */
function captureJpeg(capture: Capture): Uint8Array {
  const exifIfd = [ascii(0x9003, capture.dateTaken)];
  const gpsIfd: Entry[] = [
    { tag: 0x0000, type: BYTE, count: 4, value: Uint8Array.of(2, 3, 0, 0) },
    ascii(0x0001, capture.latitude < 0 ? "S" : "N"),
    dms(0x0002, capture.latitude),
    ascii(0x0003, capture.longitude < 0 ? "W" : "E"),
    dms(0x0004, capture.longitude),
  ];
  const ifd0Base: Entry[] = [
    ascii(0x010f, capture.make),
    ascii(0x0110, capture.model),
    { tag: 0x0112, type: SHORT, count: 1, value: Uint8Array.of(0, 1) },
  ];
  // IFD0 gains two pointers; its size is known before their values are.
  const ifd0Size = ifdSize([...ifd0Base, pointer(0x8769, 0), pointer(0x8825, 0)]);
  const exifStart = 8 + ifd0Size;
  const gpsStart = exifStart + ifdSize(exifIfd);
  const ifd0 = [...ifd0Base, pointer(0x8769, exifStart), pointer(0x8825, gpsStart)];
  const tiff = [
    ...[0x4d, 0x4d, 0x00, 0x2a],
    ...be32(8),
    ...writeIfd(ifd0, 8),
    ...writeIfd(exifIfd, exifStart),
    ...writeIfd(gpsIfd, gpsStart),
  ];
  const app1 = [..."Exif\0\0"].map((char) => char.charCodeAt(0)).concat(tiff);
  const image = Uint8Array.from(IMAGE_DATA.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
  return Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, ...be16(app1.length + 2), ...app1, ...image]);
}

function stringInput(inputs: ExampleInputs, key: keyof Capture): string {
  const value = inputs[key];
  if (typeof value !== "string" || value === "") {
    throw new Error(`example input "${key}" must be a non-empty string`);
  }
  return value;
}

function coordinateInput(inputs: ExampleInputs, key: "latitude" | "longitude"): number {
  const value = inputs[key];
  const limit = key === "latitude" ? 90 : 180;
  if (typeof value !== "number" || !(Math.abs(value) <= limit)) {
    throw new Error(`example input "${key}" must be a number from -${limit} to ${limit}`);
  }
  return value;
}

/** Bytes from the first SOS marker to the end: the image data a lossless strip keeps as is. */
function scanData(bytes: Uint8Array): Uint8Array {
  for (let i = 2; i + 1 < bytes.length; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xda) return bytes.subarray(i);
  }
  throw new Error("example: no SOS marker");
}

function differingBytes(a: Uint8Array, b: Uint8Array): number {
  let count = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) count++;
  return count;
}

const coordinate = (value: number, positive: string, negative: string) =>
  `${Math.abs(value).toFixed(4)}° ${value < 0 ? negative : positive}`;

/** Runs the example capture through scan, strip and verification. */
export function computeExample(inputs: ExampleInputs) {
  const capture: Capture = {
    make: stringInput(inputs, "make"),
    model: stringInput(inputs, "model"),
    dateTaken: stringInput(inputs, "dateTaken"),
    latitude: coordinateInput(inputs, "latitude"),
    longitude: coordinateInput(inputs, "longitude"),
  };
  const input = captureJpeg(capture);
  const before = readMetadata(input);
  const position = before.exif?.gps?.position;
  if (!before.complete || !before.exif || !position) {
    throw new Error("example: the scanner did not read the example EXIF");
  }
  const stripped = stripMetadata(input);
  if (!stripped.ok) throw new Error(`example: strip failed (${stripped.code})`);
  const after = readMetadata(stripped.bytes);
  return {
    found: {
      location: `${coordinate(position.latitude, "N", "S")}, ${coordinate(position.longitude, "E", "W")}`,
      camera: [before.exif.make, before.exif.model].filter(Boolean).join(" "),
      date: before.exif.dateTimeOriginal ?? "",
    },
    bytesBefore: input.length,
    bytesAfter: stripped.bytes.length,
    removedBytes: stripped.removedBytes,
    imageBytesChanged: differingBytes(scanData(input), scanData(stripped.bytes)),
    leftAfterCleaning: findResidue(after).length,
  };
}

export const example: ToolExample = {
  compute: computeExample,
  formats: {
    "result.bytesBefore": { style: "unit", unit: "byte", unitDisplay: "long" },
    "result.bytesAfter": { style: "unit", unit: "byte", unitDisplay: "long" },
    "result.removedBytes": { style: "unit", unit: "byte", unitDisplay: "long" },
  },
};
