// Rows and messages of the image converter island. Pure: the island holds the
// state and runs the batch; everything here is unit-tested without a DOM. File limits as in the
// other image tools; the pixel limit is in src/lib/image/limits.ts.
import { formatBytes } from "../../components/core/dropzone";
import { i18nConfig, type Locale, listLocale, t, type UiKey } from "../../i18n";
import type { BatchProgress } from "../../lib/batch";
import { outputNames } from "../../lib/files/names";
import { FORMATS, type FormatId, HEAD_BYTES, sniffImage } from "../../lib/image/formats";
import { MAX_DECODE_PIXELS, MAX_PAGES, SVG_MAX_SIDE } from "../../lib/image/limits";
import type { ImageNote, OutputOptions, ProcessCode, Processed } from "../../lib/image/pipeline";
import type { Size } from "../../lib/image/pixels";
import type { SvgChoice, SvgSizeCode } from "../../lib/image/svg-size";
import type { CommonCode } from "../../lib/worker/protocol";
import { ZIP_MAX_BYTES, type ZipFile } from "../../lib/zip/limits";
import { type ConverterPreset, HUB, matchingPage, type PresetId } from "./presets";

/** Largest file accepted (Dropzone `maxBytes`), as in the other image tools. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
/** Most files in the list at once. */
export const MAX_FILES = 100;
/** One file at a time: a large image holds hundreds of MB while it is converted. */
export const CONCURRENCY = 1;

/** Refusals decided when a file is added, before any decoding. */
type AddCode =
  /** Not a format this page takes; the detail is the FormatId or "other". */
  | "wrong-input"
  /** Already in this page's only output format; the detail is the FormatId. */
  | "already-output"
  /** AVIF in a browser that can't decode it. */
  | "avif-unsupported";

/** Failures of drawing an SVG on the page. */
type SvgCode = SvgSizeCode | "svg-tainted";

export type FailCode = AddCode | SvgCode | ProcessCode | CommonCode;

/** What a run depends on: the output options, the ICO sizes, and for SVG files the size choice. */
export interface RunKey {
  readonly output: OutputOptions;
  readonly svg: SvgChoice;
  /** Sizes of ICO output, smallest first. */
  readonly icoSizes: readonly number[];
}

export const DEFAULT_SVG: SvgChoice = { mode: "scale", scale: 1 };

export type Phase =
  | { readonly kind: "ready" }
  | { readonly kind: "queued" }
  | { readonly kind: "converting" }
  | {
      readonly kind: "converted";
      /** One output per image (one, or one per page of a multi-page file). */
      readonly results: readonly Processed[];
      readonly key: RunKey;
    }
  | {
      readonly kind: "failed";
      readonly code: FailCode;
      readonly detail: string;
      /** The options of the run that failed; null for refusals at add time. */
      readonly key: RunKey | null;
    }
  | { readonly kind: "cancelled" };

export interface Row {
  readonly id: number;
  readonly file: File;
  readonly phase: Phase;
  /** SVG files only: the SVG's own size, or null when it gives none. */
  readonly svg?: Size | null;
}

/** A file as added: its first phase and, for an SVG, its own size. */
export interface Added {
  readonly phase: Phase;
  readonly svg?: Size | null;
}

const failed = (code: AddCode | "read-failed" | "heic-unsupported", detail = ""): Phase => ({
  kind: "failed",
  code,
  detail,
  key: null,
});

/**
 * A file as added, from its first bytes: ready, or refused at once; an SVG also gets its
 * own size. `avif` resolves whether the browser decodes AVIF; it is asked only for an AVIF file.
 */
export async function initialPhase(
  file: Blob,
  preset: ConverterPreset,
  avif: () => Promise<boolean>,
): Promise<Added> {
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  } catch {
    return { phase: failed("read-failed") };
  }
  const kind = sniffImage(head);
  if (kind === "heic") return { phase: failed("heic-unsupported") };
  if (kind === null) return { phase: failed("wrong-input", "other") };
  if (!preset.accept.includes(kind)) {
    const only = preset.outputs.length === 1 ? preset.outputs[0] : undefined;
    return { phase: failed(kind === only ? "already-output" : "wrong-input", kind) };
  }
  if (kind === "avif" && !(await avif())) return { phase: failed("avif-unsupported", kind) };
  if (kind === "svg") {
    try {
      const { SVG_HEAD_BYTES, svgSize } = await import("../../lib/image/svg-size");
      const text = await file.slice(0, SVG_HEAD_BYTES).text();
      return { phase: { kind: "ready" }, svg: svgSize(text) };
    } catch {
      return { phase: failed("read-failed") };
    }
  }
  return { phase: { kind: "ready" } };
}

/** Appends files with their first phases, up to MAX_FILES in total. */
export function addRows(
  rows: readonly Row[],
  files: readonly (Added & { readonly file: File })[],
  firstId: number,
): { rows: Row[]; added: Row[]; skipped: number } {
  const room = Math.max(0, MAX_FILES - rows.length);
  const added = files
    .slice(0, room)
    .map(
      ({ file, phase, svg }, i): Row =>
        svg === undefined
          ? { id: firstId + i, file, phase }
          : { id: firstId + i, file, phase, svg },
    );
  return { rows: [...rows, ...added], added, skipped: files.length - added.length };
}

export function updateRow(rows: readonly Row[], id: number, phase: Phase): Row[] {
  return rows.map((row) => (row.id === id ? { ...row, phase } : row));
}

const sameSvg = (a: SvgChoice, b: SvgChoice) =>
  a.mode === "scale"
    ? b.mode === "scale" && a.scale === b.scale
    : b.mode === "width" && a.width === b.width;

/** Same result for this row: the output options, and the SVG size for an SVG row. */
const sameKey = (row: Row, a: RunKey, b: RunKey) =>
  a.output.format === b.output.format &&
  a.output.quality === b.output.quality &&
  (a.output.format !== "ico" || a.icoSizes.join() === b.icoSizes.join()) &&
  (row.svg === undefined || sameSvg(a.svg, b.svg));

/** Failures worth another try with the same options: the file itself may be fine. */
const RETRYABLE: ReadonlySet<FailCode> = new Set<FailCode>([
  "cancelled",
  "internal-error",
  "out-of-memory",
  "worker-crashed",
  "worker-unavailable",
  "encode-failed",
]);

/** Rows "Convert" runs with `key`: not converted with it yet, and not refused for good. */
export function runnable(rows: readonly Row[], key: RunKey): Row[] {
  return rows.filter((row) => {
    const { phase } = row;
    switch (phase.kind) {
      case "ready":
      case "cancelled":
        return true;
      case "converted":
        return !sameKey(row, phase.key, key);
      case "failed":
        return phase.key !== null && (RETRYABLE.has(phase.code) || !sameKey(row, phase.key, key));
      default:
        return false;
    }
  });
}

/** The phase after a batch item ended without a value (failed or cancelled). */
export function settledPhase(
  item:
    | { readonly status: "queued" | "running" | "cancelled" }
    | { readonly status: "failed"; readonly code: FailCode; readonly detail: string },
  key: RunKey,
): Phase {
  if (item.status !== "failed" || item.code === "cancelled") return { kind: "cancelled" };
  return { kind: "failed", code: item.code, detail: item.detail, key };
}

/** A converted file whose options differ from the current ones: its download is the old file. */
export function isStale(row: Row, key: RunKey): boolean {
  return row.phase.kind === "converted" && !sameKey(row, row.phase.key, key);
}

const baseName = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
};

/** One download: the row, which output of it, and its file name. */
export interface Output {
  readonly id: number;
  readonly index: number;
  readonly name: string;
  readonly result: Processed;
}

/**
 * Every output in list order, named after the original with the new extension, `photo.jpg`; a page
 * of a multi-page file adds `-page-2`; ` (2)` on collisions. The ZIP uses the same names.
 */
export function outputs(rows: readonly Row[]): Output[] {
  const items = rows.flatMap((row) =>
    row.phase.kind === "converted"
      ? row.phase.results.map((result, index, all) => ({ row, index, result, pages: all.length }))
      : [],
  );
  const names = outputNames(
    items.map(({ row, index, result, pages }) => {
      const page = pages > 1 ? `-page-${index + 1}` : "";
      return `${baseName(row.file.name)}${page}.${FORMATS[result.format].extension}`;
    }),
  );
  return items.map(({ row, index, result }, i) => ({
    id: row.id,
    index,
    result,
    name: names[i] ?? row.file.name,
  }));
}

export const zipFiles = (rows: readonly Row[]): ZipFile[] =>
  outputs(rows).map(({ name, result }) => ({ name, data: result.blob }));

/** The ZIP's name: the page's pair, `png-to-jpg.zip`, or `converted-images.zip` on the hub. */
export const zipName = (preset: PresetId): string =>
  preset === HUB ? "converted-images.zip" : `${preset}.zip`;

/** "Download all" needs 2+ outputs within the ZIP limit. */
export function zipOffer(rows: readonly Row[]): "none" | "ready" | "too-large" {
  const files = zipFiles(rows);
  if (files.length < 2) return "none";
  const total = files.reduce((sum, file) => sum + file.data.size, 0);
  return total > ZIP_MAX_BYTES ? "too-large" : "ready";
}

const plural = (count: number, locale: Locale): "one" | "other" =>
  new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other";

/** "JPG", "WebP", "TIFF": a format's name as the UI writes it. */
export const formatName = (format: FormatId, locale: Locale = i18nConfig.defaultLocale): string =>
  t(`image.format.${format}`, {}, locale);

/** "PNG, JPG or WebP": the formats a page takes. */
export function formatList(
  formats: readonly FormatId[],
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const names = formats.map((format) => formatName(format, locale));
  return new Intl.ListFormat(listLocale(locale), { type: "disjunction" }).format(names);
}

/** "WebP to JPG": the name of a pair page, used as its link text. */
export function pairName(id: PresetId, locale: Locale = i18nConfig.defaultLocale): string {
  if (id === HUB) return t("convert.hubName", {}, locale);
  const [from = "", to = ""] = id.split("-to-");
  const name = (part: string) => formatName(part === "jpg" ? "jpeg" : (part as FormatId), locale);
  return t("convert.pairName", { from: name(from), to: name(to) }, locale);
}

/** "Convert 3 images", "Convert 1 image again" when each is a converted one. */
export function runLabel(rows: readonly Row[], locale: Locale = i18nConfig.defaultLocale): string {
  const count = rows.length;
  if (count === 0) return t("convert.run", {}, locale);
  const form = plural(count, locale);
  if (rows.every((row) => row.phase.kind === "converted"))
    return t(`convert.again.${form}`, { count }, locale);
  return t(`convert.run.${form}`, { count }, locale);
}

type Failed = Extract<Phase, { kind: "failed" }>;

/**
 * A wrong-input refusal that links to another page: the page and the format named, or
 * null for every other failure, or when that page isn't live (`links` has live pages only).
 */
export function wrongInputLink(
  phase: Failed,
  preset: ConverterPreset,
  links: Readonly<Partial<Record<PresetId, string>>>,
): { readonly page: PresetId; readonly href: string } | null {
  if (phase.code !== "wrong-input" || phase.detail === "other") return null;
  const page = matchingPage(phase.detail as FormatId, preset);
  const href = page ? links[page] : undefined;
  return page && href ? { page, href } : null;
}

/** Every failure code's message; a new code fails the type check until it has one. */
const MESSAGES: Readonly<Record<FailCode, (format: string, locale: Locale) => string>> = {
  "wrong-input": (format, locale) =>
    format === "other"
      ? t("convert.error.not-image", {}, locale)
      : t("convert.error.wrong-input", { format }, locale),
  "already-output": (format, locale) => t("convert.error.already-output", { format }, locale),
  "avif-unsupported": (_, locale) => t("convert.avifUnsupported", {}, locale),
  "unsupported-format": (format, locale) =>
    format === "other"
      ? t("convert.error.not-image", {}, locale)
      : t("convert.error.wrong-input", { format }, locale),
  "heic-unsupported": (_, locale) => t("image.error.heic-unsupported", {}, locale),
  "read-failed": (_, locale) => t("image.error.read-failed", {}, locale),
  damaged: (_, locale) => t("convert.error.damaged", {}, locale),
  "unsupported-variant": (_, locale) => t("convert.error.unsupported-variant", {}, locale),
  "too-many-pages": (_, locale) => t("convert.error.too-many-pages", { max: MAX_PAGES }, locale),
  "svg-no-size": (_, locale) => t("convert.error.svg-no-size", {}, locale),
  "svg-too-large": (_, locale) =>
    t(
      "convert.error.svg-too-large",
      {
        max: MAX_DECODE_PIXELS / 1_000_000,
        side: new Intl.NumberFormat(locale).format(SVG_MAX_SIDE),
      },
      locale,
    ),
  "svg-tainted": (_, locale) => t("convert.error.svg-tainted", {}, locale),
  "too-many-pixels": (_, locale) =>
    t("convert.error.too-many-pixels", { max: MAX_DECODE_PIXELS / 1_000_000 }, locale),
  "too-large-for-browser": (_, locale) => t("convert.error.too-large-for-browser", {}, locale),
  "canvas-unavailable": (_, locale) => t("convert.error.canvas-unavailable", {}, locale),
  "encode-unavailable": (format, locale) =>
    t("convert.error.encode-unavailable", { format }, locale),
  "encode-failed": (format, locale) => t("convert.error.encode-failed", { format }, locale),
  cancelled: (_, locale) => t("image.error.cancelled", {}, locale),
  "internal-error": (_, locale) => t("image.error.internal-error", {}, locale),
  "out-of-memory": (_, locale) => t("image.error.out-of-memory", {}, locale),
  "worker-crashed": (_, locale) => t("convert.error.worker-crashed", {}, locale),
  "worker-unavailable": (_, locale) => t("convert.error.worker-unavailable", {}, locale),
};

const FORMAT_DETAIL: ReadonlySet<FailCode> = new Set<FailCode>([
  "wrong-input",
  "already-output",
  "unsupported-format",
]);

/**
 * The message for a failed file. Refusals name the file's own format; encoder failures name the
 * output format of that run.
 */
export function errorMessage(phase: Failed, locale: Locale = i18nConfig.defaultLocale): string {
  const format = FORMAT_DETAIL.has(phase.code)
    ? phase.detail === "other"
      ? "other"
      : formatName(phase.detail as FormatId, locale)
    : phase.key && phase.key.output.format !== "same"
      ? formatName(phase.key.output.format, locale)
      : "";
  return MESSAGES[phase.code](format, locale);
}

const NOTE_KEYS: Readonly<Record<Exclude<ImageNote, "format-changed">, UiKey>> = {
  upscaled: "resize.note.upscaled",
  flattened: "image.note.flattened",
  "first-frame": "image.note.firstFrame",
  padded: "image.note.padded",
};

/** The message for a note on a converted file. */
export function noteMessage(
  note: ImageNote,
  result: Processed,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  if (note === "format-changed") {
    return t("image.note.formatChanged", { format: formatName(result.format, locale) }, locale);
  }
  return t(NOTE_KEYS[note], {}, locale);
}

/**
 * The result line, "160 × 120 px · 2.4 MB → 380 kB", and the same in words for screen readers,
 * since "×" and "→" are read as symbols. `before` is the original file's size.
 */
export function resultDetails(
  before: number,
  result: Processed,
  locale: Locale = i18nConfig.defaultLocale,
  page?: { readonly index: number; readonly count: number },
): {
  readonly heading: string;
  readonly text: string;
  readonly spoken: string;
} {
  const number = new Intl.NumberFormat(locale, { useGrouping: false });
  const params = {
    width: number.format(result.width),
    height: number.format(result.height),
    before: formatBytes(before, locale),
    after: formatBytes(result.blob.size, locale),
    sizes: new Intl.ListFormat(listLocale(locale), { type: "conjunction" }).format(
      (result.entries ?? []).map((size) => number.format(size)),
    ),
  };
  const ico = result.entries !== undefined;
  return {
    heading: page
      ? t(
          "convert.convertedPage",
          { page: page.index + 1, pages: page.count, format: formatName(result.format, locale) },
          locale,
        )
      : t("convert.converted", { format: formatName(result.format, locale) }, locale),
    text: t(ico ? "convert.result.ico" : "convert.result.details", params, locale),
    spoken: t(ico ? "convert.result.icoSpoken" : "convert.result.spoken", params, locale),
  };
}

/** Live-region text after an add with files that can't be converted here, or "". */
export function refusedMessage(count: number, locale: Locale = i18nConfig.defaultLocale): string {
  if (count === 0) return "";
  return t(`convert.refused.${plural(count, locale)}`, { count }, locale);
}

export function skippedMessage(count: number, locale: Locale = i18nConfig.defaultLocale): string {
  if (count === 0) return "";
  return t(`image.skipped.${plural(count, locale)}`, { count, max: MAX_FILES }, locale);
}

/** Live-region text for a batch: running counts, or the final outcome. */
export function progressMessage(
  progress: BatchProgress,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const { succeeded, failed: failures, cancelled, total } = progress;
  if (!progress.final) {
    return t("convert.progress.running", { done: succeeded + failures + cancelled, total }, locale);
  }
  const parts = [
    t(`convert.progress.done.${plural(succeeded, locale)}`, { count: succeeded }, locale),
  ];
  if (failures > 0)
    parts.push(
      t(`convert.progress.failed.${plural(failures, locale)}`, { count: failures }, locale),
    );
  if (cancelled > 0) parts.push(t("image.progress.cancelled", { count: cancelled }, locale));
  return parts.join(" ");
}
