/// <reference types="node" />
// The embedded ICC profile of a JPEG (APP2 ICC_PROFILE segments), PNG (iCCP, inflated) or WebP
// (ICCP chunk), or null. Test-only: the resizer's e2e checks that a source's profile never reaches
// the output; the browser's encoder may write its own standard sRGB profile instead.
import { inflateSync } from "node:zlib";

const ascii = (bytes: Uint8Array, offset: number, text: string) =>
  [...text].every((char, i) => bytes[offset + i] === char.charCodeAt(0));

function jpegProfile(bytes: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [];
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1] ?? 0;
    if (marker === 0xda || marker === 0xd9) break;
    const length = ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    if (marker === 0xe2 && ascii(bytes, i + 4, "ICC_PROFILE\0")) {
      parts.push(bytes.subarray(i + 4 + 14, i + 2 + length));
    }
    i += 2 + length;
  }
  return parts.length > 0 ? Buffer.concat(parts) : null;
}

function pngProfile(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 8; i + 8 <= bytes.length; ) {
    const length = view.getUint32(i);
    if (ascii(bytes, i + 4, "iCCP")) {
      const data = bytes.subarray(i + 8, i + 8 + length);
      const nul = data.indexOf(0);
      return inflateSync(data.subarray(nul + 2));
    }
    if (ascii(bytes, i + 4, "IDAT")) return null;
    i += 12 + length;
  }
  return null;
}

function webpProfile(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 12; i + 8 <= bytes.length; ) {
    const length = view.getUint32(i + 4, true);
    if (ascii(bytes, i, "ICCP")) return bytes.subarray(i + 8, i + 8 + length);
    i += 8 + length + (length % 2);
  }
  return null;
}

export function iccProfile(bytes: Uint8Array, format: "jpeg" | "png" | "webp"): Uint8Array | null {
  if (format === "jpeg") return jpegProfile(bytes);
  return format === "png" ? pngProfile(bytes) : webpProfile(bytes);
}
