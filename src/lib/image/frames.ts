// Animated input: the browser decodes the first frame of an animated GIF, WebP or AVIF,
// and the island says so. Read from the header only; a GIF whose second frame lies past the bytes
// given and that has no loop extension is taken as still.
import { type FormatId, ftypBrands } from "./formats";

const ascii = (b: Uint8Array, at: number, text: string) =>
  [...text].every((char, i) => b[at + i] === char.charCodeAt(0));

/** The index after a chain of GIF data sub-blocks starting at `i`, or −1 past the end. */
function skipSubBlocks(b: Uint8Array, i: number): number {
  let at = i;
  while (at < b.length) {
    const length = b[at] ?? 0;
    if (length === 0) return at + 1;
    at += 1 + length;
  }
  return -1;
}

/** A NETSCAPE2.0 (or ANIMEXTS1.0) loop extension, or a second image, in the GIF's first bytes. */
function gifAnimated(b: Uint8Array): boolean {
  if (b.length < 13) return false;
  const screen = b[10] ?? 0;
  let i = 13 + (screen & 0x80 ? 3 * 2 ** ((screen & 7) + 1) : 0);
  let images = 0;
  while (i >= 0 && i < b.length) {
    const block = b[i];
    if (block === 0x21) {
      const label = b[i + 1];
      if (label === 0xff && (ascii(b, i + 3, "NETSCAPE2.0") || ascii(b, i + 3, "ANIMEXTS1.0"))) {
        return true;
      }
      i = skipSubBlocks(b, i + 2);
    } else if (block === 0x2c) {
      if (++images > 1) return true;
      const packed = b[i + 9] ?? 0;
      i += 10 + (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);
      i = skipSubBlocks(b, i + 1); // after the LZW minimum code size
    } else {
      return false; // trailer (0x3b) or not a block
    }
  }
  return false;
}

/** True when the file holds more than one frame and only the first will be converted. */
export function isAnimated(format: FormatId, head: Uint8Array): boolean {
  switch (format) {
    case "gif":
      return gifAnimated(head);
    case "webp":
      // VP8X flags: bit 1 is the animation flag (RFC 9649 §2.7).
      return ascii(head, 12, "VP8X") && ((head[20] ?? 0) & 0x02) !== 0;
    case "avif":
      // An AVIF image sequence carries the `avis` brand.
      return ftypBrands(head)?.includes("avis") ?? false;
    default:
      return false;
  }
}
