// The image converter's pages as presets of one engine: what
// each page takes and writes. The first output is the page's default. Wrong input on a pair page
// is refused with a link to the page for that file's format and this page's output, else the hub.
import type { FormatId, OutputFormat } from "../../lib/image/formats";

export const HUB = "image-converter";

const PRESET_IDS = [
  HUB,
  "png-to-jpg",
  "jpg-to-png",
  "webp-to-jpg",
  "webp-to-png",
  "png-to-webp",
  "avif-to-jpg",
  "avif-to-png",
  "tiff-to-jpg",
  "svg-to-png",
  "png-to-ico",
] as const;

export type PresetId = (typeof PRESET_IDS)[number];

export interface ConverterPreset {
  readonly id: PresetId;
  /** Input formats, by content. */
  readonly accept: readonly FormatId[];
  /** Output formats; the first is the default. More than one shows the format choice. */
  readonly outputs: readonly OutputFormat[];
}

const preset = (
  id: PresetId,
  accept: readonly FormatId[],
  outputs: readonly OutputFormat[],
): ConverterPreset => ({ id, accept, outputs });

export const PRESETS: Readonly<Record<PresetId, ConverterPreset>> = {
  [HUB]: preset(
    HUB,
    ["jpeg", "png", "webp", "gif", "bmp", "avif", "tiff", "svg"],
    ["jpeg", "png", "webp", "ico"],
  ),
  "png-to-jpg": preset("png-to-jpg", ["png"], ["jpeg"]),
  "jpg-to-png": preset("jpg-to-png", ["jpeg"], ["png"]),
  "webp-to-jpg": preset("webp-to-jpg", ["webp"], ["jpeg"]),
  "webp-to-png": preset("webp-to-png", ["webp"], ["png"]),
  "png-to-webp": preset("png-to-webp", ["png", "jpeg"], ["webp"]),
  "avif-to-jpg": preset("avif-to-jpg", ["avif"], ["jpeg"]),
  "avif-to-png": preset("avif-to-png", ["avif"], ["png"]),
  "tiff-to-jpg": preset("tiff-to-jpg", ["tiff"], ["jpeg"]),
  "svg-to-png": preset("svg-to-png", ["svg"], ["png"]),
  "png-to-ico": preset("png-to-ico", ["png"], ["ico"]),
};

/** Extensions and MIME types for the Dropzone's `accept`, per input format. */
const PICKER: Readonly<Partial<Record<FormatId, readonly string[]>>> = {
  jpeg: [".jpg", ".jpeg", "image/jpeg"],
  png: [".png", "image/png"],
  webp: [".webp", "image/webp"],
  gif: [".gif", "image/gif"],
  bmp: [".bmp", "image/bmp"],
  avif: [".avif", "image/avif"],
  tiff: [".tif", ".tiff", "image/tiff"],
  svg: [".svg", "image/svg+xml"],
};

/**
 * The picker's and drop area's `accept`, the same on every converter page: every format a
 * converter page takes, so a file meant for another page still reaches the island and gets its
 * link instead of the drop area's generic refusal. HEIC is never listed: iOS then hands
 * the page a JPG copy of a library photo. Every file is sorted by content, never by name.
 */
export const PICKER_ACCEPT: readonly string[] = Object.values(PICKER).flat();

/**
 * The page for a file of `input` on `preset`'s page, when the page doesn't take it: the
 * pair page that takes it and writes this page's output, else the hub when the hub takes it, else
 * null.
 */
export function matchingPage(input: FormatId, preset: ConverterPreset): PresetId | null {
  const [output] = preset.outputs;
  const pair = PRESET_IDS.find(
    (id) =>
      id !== HUB &&
      id !== preset.id &&
      PRESETS[id].accept.includes(input) &&
      PRESETS[id].outputs[0] === output,
  );
  if (pair) return pair;
  return preset.id !== HUB && PRESETS[HUB].accept.includes(input) ? HUB : null;
}
