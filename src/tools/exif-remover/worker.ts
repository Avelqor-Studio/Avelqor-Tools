// The EXIF remover's Worker: reads each File here, so its bytes, the scanner and
// the strippers never touch the main thread. Started by the island on the first file.
// `readInput` refuses HEIC and other formats from the first bytes, without reading the rest.
import { cancelled, serve } from "../../lib/worker/protocol";
import { cleanBytes, type ExifOps, readInput, scanBytes } from "./pipeline";

serve<ExifOps>({
  scan: async ({ file }, { signal }) => {
    const input = await readInput(file);
    if (signal.aborted) return { outcome: cancelled() };
    return { outcome: input.ok ? scanBytes(input.value) : input };
  },
  clean: async ({ file }, { signal }) => {
    const input = await readInput(file);
    if (signal.aborted) return { outcome: cancelled() };
    if (!input.ok) return { outcome: input };
    const result = cleanBytes(input.value);
    if (!result.ok) return { outcome: result };
    const { bytes: out, type, removedBytes, after } = result.value;
    return {
      outcome: { ok: true, value: { blob: new Blob([out], { type }), removedBytes, after } },
    };
  },
});
