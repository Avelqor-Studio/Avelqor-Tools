// Minimal EXIF holding only IFD0 Orientation (PNG eXIf and WebP EXIF).
// Big-endian TIFF, one IFD entry, no next IFD. Other tags EXIF lists as required for
// JPEG (XResolution, YResolution, ResolutionUnit, YCbCrPositioning) are left out on purpose: they
// would add values the source never stated, and decoders only need Orientation.

/** Total bytes of the segment, marker included. */
export const ORIENTATION_SEGMENT_BYTES = 36;

/** True for the Orientation values that need an APP1 in the output: 2–8. */
export function needsOrientationSegment(orientation: number | null): orientation is number {
  return (
    orientation !== null && Number.isInteger(orientation) && orientation >= 2 && orientation <= 8
  );
}

/** Bytes of the TIFF block alone: the PNG eXIf and WebP EXIF payload. */
export const ORIENTATION_TIFF_BYTES = 26;

/**
 * `"MM" 002A 00000008 | 0001 | 0112 0003 00000001 000N 0000 | 00000000`. Null when
 * `orientation` is not 2–8 (1, missing, 0 and 9+ need no EXIF).
 */
export function orientationTiff(orientation: number | null): Uint8Array | null {
  if (!needsOrientationSegment(orientation)) return null;
  return Uint8Array.of(
    ...[0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08], // "MM", 42, IFD0 at offset 8
    ...[0x00, 0x01], // one entry
    ...[0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00], // SHORT ×1
    ...[0x00, 0x00, 0x00, 0x00], // no next IFD
  );
}

/** `FFE1 0022 "Exif\0\0"` followed by `orientationTiff`; null when that is null. */
export function orientationSegment(orientation: number | null): Uint8Array | null {
  const tiff = orientationTiff(orientation);
  if (!tiff) return null;
  const segment = new Uint8Array(ORIENTATION_SEGMENT_BYTES);
  segment.set([0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00]); // APP1, 34, "Exif\0\0"
  segment.set(tiff, 10);
  return segment;
}
