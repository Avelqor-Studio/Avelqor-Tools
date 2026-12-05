/// <reference types="node" />
// A minimal WOFF2 reader for the font tests: the code points of a file's `cmap` and the
// strings of its `name` table. WOFF2 stores every table in one Brotli stream; `cmap` and `name` are
// never transformed (only glyf, loca and hmtx can be), so they are read straight from the stream.
import { brotliDecompressSync } from "node:zlib";

// The WOFF2 known-table tags, by flag index (WOFF2 spec, table 5.1).
const KNOWN_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca",
  "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea",
  "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL",
  "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar",
  "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat",
  "Gloc", "Feat", "Sill",
]; // biome-ignore format: one row per spec line

/** The decompressed, untransformed tables of a WOFF2 file, by tag. */
function tables(file: Buffer): Map<string, Buffer> {
  if (file.toString("latin1", 0, 4) !== "wOF2") throw new Error("Not a WOFF2 file");
  const count = file.readUInt16BE(12);
  let offset = 48;
  const base128 = (): number => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = file[offset++] ?? 0;
      value = value * 128 + (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error("Bad UIntBase128");
  };
  const entries: { tag: string; length: number }[] = [];
  for (let i = 0; i < count; i++) {
    const flags = file[offset++] ?? 0;
    let tag = KNOWN_TAGS[flags & 0x3f] ?? "????";
    if ((flags & 0x3f) === 0x3f) {
      tag = file.toString("latin1", offset, offset + 4);
      offset += 4;
    }
    const version = flags >> 6;
    const origLength = base128();
    const transformed = tag === "glyf" || tag === "loca" ? version !== 3 : version !== 0;
    entries.push({ tag, length: transformed ? base128() : origLength });
  }
  const stream = brotliDecompressSync(file.subarray(offset, offset + file.readUInt32BE(20)));
  const out = new Map<string, Buffer>();
  let at = 0;
  for (const { tag, length } of entries) {
    out.set(tag, stream.subarray(at, at + length));
    at += length;
  }
  return out;
}

/** Every code point the file maps (format 12 subtable when present, else format 4). */
export function codePointsOf(file: Buffer): Set<number> {
  const cmap = tables(file).get("cmap");
  if (!cmap) throw new Error("No cmap");
  const subtables = Array.from({ length: cmap.readUInt16BE(2) }, (_, i) => ({
    platform: cmap.readUInt16BE(4 + i * 8),
    encoding: cmap.readUInt16BE(6 + i * 8),
    offset: cmap.readUInt32BE(8 + i * 8),
  }));
  const points = new Set<number>();
  const f12 = subtables.find((s) => cmap.readUInt16BE(s.offset) === 12);
  if (f12) {
    const groups = cmap.readUInt32BE(f12.offset + 12);
    for (let g = 0; g < groups; g++) {
      const at = f12.offset + 16 + g * 12;
      for (let cp = cmap.readUInt32BE(at); cp <= cmap.readUInt32BE(at + 4); cp++) points.add(cp);
    }
    return points;
  }
  const f4 = subtables.find((s) => s.platform === 3 && cmap.readUInt16BE(s.offset) === 4);
  if (!f4) throw new Error("No format 12 or Windows format 4 cmap");
  const segments = cmap.readUInt16BE(f4.offset + 6) / 2;
  const ends = f4.offset + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const rangeOffsets = deltas + segments * 2;
  for (let i = 0; i < segments; i++) {
    const end = cmap.readUInt16BE(ends + i * 2);
    const start = cmap.readUInt16BE(starts + i * 2);
    const delta = cmap.readInt16BE(deltas + i * 2);
    const rangeOffset = cmap.readUInt16BE(rangeOffsets + i * 2);
    for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
      const glyph =
        rangeOffset === 0
          ? (cp + delta) & 0xffff
          : cmap.readUInt16BE(rangeOffsets + i * 2 + rangeOffset + (cp - start) * 2);
      if (glyph !== 0) points.add(cp);
    }
  }
  return points;
}

/** The `name` table's records as [nameID, text] (Windows UTF-16 and Mac Roman decoded). */
export function namesOf(file: Buffer): [number, string][] {
  const name = tables(file).get("name");
  if (!name) throw new Error("No name table");
  const count = name.readUInt16BE(2);
  const strings = name.readUInt16BE(4);
  return Array.from({ length: count }, (_, i) => {
    const at = 6 + i * 12;
    const platform = name.readUInt16BE(at);
    const id = name.readUInt16BE(at + 6);
    const bytes = name.subarray(
      strings + name.readUInt16BE(at + 10),
      strings + name.readUInt16BE(at + 10) + name.readUInt16BE(at + 8),
    );
    const text =
      platform === 1 ? bytes.toString("latin1") : Buffer.from(bytes).swap16().toString("utf16le");
    return [id, text] as [number, string];
  });
}
