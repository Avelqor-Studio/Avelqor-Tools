// One entry point over the three metadata strippers: the format is sniffed by signature,
// never by name or MIME type, and the matching stripper runs. HEIF/HEIC input gets its own code
// so the UI can point to HEIC to JPG.
import { hasAscii } from "./common";
import { sniffFormat } from "./read";
import type { StripFailure } from "./strip-common";
import { type StripJpegResult, stripJpeg } from "./strip-jpeg";
import { type StripPngResult, stripPng } from "./strip-png";
import { type StripWebpResult, stripWebp } from "./strip-webp";

type StripResult = StripJpegResult | StripPngResult | StripWebpResult;

type StripperCode = Extract<StripResult, { ok: false }>["code"];

/** Every failure code of stripMetadata. */
export type StripCode = StripperCode | "unsupported-format" | "heic";

export type StripMetadataResult = Exclude<StripResult, { ok: false }> | StripFailure<StripCode>;

// MP4RA brand registry (the ISO/IEC 14496-12 registration authority), "HEIF" rows: HEVC and
// L-HEVC image, image collection and image sequence brands.
const HEVC_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "hevm", "hevs"]);
// Structural HEIF brands that any codec uses (AVIF files list them too).
const STRUCTURAL_BRANDS = new Set(["mif1", "mif2", "msf1"]);
const MAX_BRANDS = 64;

/**
 * True for an HEVC-coded HEIF file (iPhone HEIC): an ISO-BMFF `ftyp` box first, whose major brand
 * is an HEVC brand, or a structural brand with an HEVC brand among the compatible brands and no
 * AVIF brand.
 */
export function isHeic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 16 || !hasAscii(bytes, 4, "ftyp")) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = view.getUint32(0);
  if (size < 16 || size > bytes.byteLength) return false;
  const brand = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  const major = brand(8);
  if (HEVC_BRANDS.has(major)) return true;
  if (!STRUCTURAL_BRANDS.has(major)) return false;
  const compatible: string[] = [];
  for (let at = 16; at + 4 <= size && compatible.length < MAX_BRANDS; at += 4) {
    compatible.push(brand(at));
  }
  return (
    compatible.some((name) => HEVC_BRANDS.has(name)) &&
    !compatible.some((name) => name === "avif" || name === "avis")
  );
}

/** Removes the metadata of a JPEG, PNG or WebP. Never throws, never returns partial output. */
export function stripMetadata(bytes: Uint8Array): StripMetadataResult {
  switch (sniffFormat(bytes)) {
    case "jpeg":
      return stripJpeg(bytes);
    case "png":
      return stripPng(bytes);
    case "webp":
      return stripWebp(bytes);
    default:
      return isHeic(bytes)
        ? { ok: false, code: "heic", offset: null, detail: "HEIF/HEIC file" }
        : { ok: false, code: "unsupported-format", offset: null, detail: "not JPEG, PNG or WebP" };
  }
}
