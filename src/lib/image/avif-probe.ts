// AVIF decode support: a feature test, never a browser name. Its own module, loaded
// with import() only by pages that take AVIF, so other pages don't ship the probe image.
import { FORMATS } from "./formats";

/**
 * A 1 × 1 white AVIF (307 bytes, written by Pillow 12.2 with libavif; the same generator as
 * tests/fixtures/images/converters), decoded to test AVIF support.
 */
const AVIF_PROBE =
  "AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAIAAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAQAAAAEAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAKG1kYXQSAAoIGAAGiAhoNCAyEh7Hh4VZ3///4sAAAJA1jjx9Nw==";

let avif: Promise<boolean> | undefined;

/**
 * True when this browser decodes AVIF: the probe goes through `createImageBitmap`, the
 * call the pipeline decodes with. Run once, on first use.
 */
export function decodesAvif(): Promise<boolean> {
  avif ??= (async () => {
    try {
      const bytes = Uint8Array.from(atob(AVIF_PROBE), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: FORMATS.avif.mime }));
      const ok = bitmap.width === 1 && bitmap.height === 1;
      bitmap.close();
      return ok;
    } catch {
      return false;
    }
  })();
  return avif;
}
