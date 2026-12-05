// Feature detection on the page: what an island may offer before any file is added.
// Each check is a feature test, never a browser name, and cheap enough to run on the first
// interaction. The Worker checks again when it encodes (canvas.ts), so a wrong guess here
// becomes a specific error, never a mislabelled file.
import { FORMATS, type FormatId } from "./formats";

const cache = new Map<FormatId, boolean>();

/**
 * True when this browser's canvas writes `format` (WebP only where detected). A 1 × 1
 * `toDataURL`: a canvas that can't write the type returns a PNG data URL instead.
 */
export function canvasEncodes(format: FormatId): boolean {
  let result = cache.get(format);
  if (result === undefined) {
    const { mime } = FORMATS[format];
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      result = canvas.toDataURL(mime).startsWith(`data:${mime}`);
    } catch {
      result = false;
    }
    cache.set(format, result);
  }
  return result;
}
