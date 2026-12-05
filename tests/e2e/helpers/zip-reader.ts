/// <reference types="node" />
// A minimal ZIP reader for tests, independent of fflate: end of central directory,
// central directory, local headers, stored (0) and deflated (8) entries via node:zlib, CRC-32
// checked. Throws on anything it doesn't understand, so a malformed ZIP fails the test.
import { crc32, inflateRawSync } from "node:zlib";

export interface ZipEntryRecord {
  readonly name: string;
  /** General purpose bit flags from the central directory; bit 11 (0x800) = UTF-8 name. */
  readonly flags: number;
  /** Same flags from the local header. */
  readonly localFlags: number;
  /** 0 stored, 8 deflate. */
  readonly method: number;
  /** DOS date and time fields, local time as written. */
  readonly modified: {
    readonly year: number;
    readonly month: number;
    readonly day: number;
    readonly hour: number;
    readonly minute: number;
    readonly second: number;
  };
  readonly data: Buffer;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const UTF8_FLAG = 0x800;

export function readZip(zip: Buffer): ZipEntryRecord[] {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) {
    if (zip.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("readZip: no end of central directory record");
  const count = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  const entries: ZipEntryRecord[] = [];
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(offset) !== CENTRAL) throw new Error(`readZip: bad central header ${n}`);
    const flags = zip.readUInt16LE(offset + 8);
    const method = zip.readUInt16LE(offset + 10);
    const time = zip.readUInt16LE(offset + 12);
    const date = zip.readUInt16LE(offset + 14);
    const crc = zip.readUInt32LE(offset + 16);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const size = zip.readUInt32LE(offset + 24);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const rawName = zip.subarray(offset + 46, offset + 46 + nameLength);
    const name = rawName.toString(flags & UTF8_FLAG ? "utf8" : "latin1");
    offset += 46 + nameLength + extraLength + commentLength;

    if (zip.readUInt32LE(localOffset) !== LOCAL)
      throw new Error(`readZip: bad local header ${name}`);
    const localFlags = zip.readUInt16LE(localOffset + 6);
    const localName = zip.subarray(
      localOffset + 30,
      localOffset + 30 + zip.readUInt16LE(localOffset + 26),
    );
    if (!localName.equals(rawName)) throw new Error(`readZip: local name differs for ${name}`);
    const start = localOffset + 30 + localName.length + zip.readUInt16LE(localOffset + 28);
    const stored = zip.subarray(start, start + compressedSize);
    let data: Buffer;
    if (method === 0) data = Buffer.from(stored);
    else if (method === 8) data = inflateRawSync(stored);
    else throw new Error(`readZip: method ${method} for ${name}`);
    if (data.length !== size) throw new Error(`readZip: size mismatch for ${name}`);
    if (crc32(data) !== crc) throw new Error(`readZip: CRC mismatch for ${name}`);
    entries.push({
      name,
      flags,
      localFlags,
      method,
      modified: {
        year: 1980 + (date >> 9),
        month: (date >> 5) & 15,
        day: date & 31,
        hour: time >> 11,
        minute: (time >> 5) & 63,
        second: (time & 31) * 2,
      },
      data,
    });
  }
  return entries;
}
