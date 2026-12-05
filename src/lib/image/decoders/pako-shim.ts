// The one pako function utif2 calls (`pako.inflateRaw`, for Deflate-compressed TIFF strips), over
// fflate, which ships already. astro.config.mjs aliases the bare `pako` import to
// this file, so pako itself never ships. pako-shim.test.ts compares it with pako on the fixtures.
import { inflateSync } from "fflate";

/** Inflates a raw DEFLATE stream (RFC 1951, no zlib header), as pako's inflateRaw does. */
export function inflateRaw(data: Uint8Array): Uint8Array {
  return inflateSync(data);
}
