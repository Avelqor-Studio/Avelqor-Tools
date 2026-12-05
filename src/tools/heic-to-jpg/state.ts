// Rows, limits and messages of the HEIC to JPG island. Pure: the island holds the rows
// and runs the batch; everything here is unit-tested without a DOM. The file limits are the EXIF
// remover's guesses; the pixel limit is in src/lib/image/limits.ts.
import { formatBytes } from "../../components/core/dropzone";
import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
import type { BatchProgress } from "../../lib/batch";
import { outputNames } from "../../lib/files/names";
import { MAX_DECODE_PIXELS } from "../../lib/image/limits";
import type { CommonCode } from "../../lib/worker/protocol";
import { ZIP_MAX_BYTES, type ZipFile } from "../../lib/zip/limits";
import {
  type ConvertCode,
  type Converted,
  type ConvertOptions,
  DEFAULT_OPTIONS,
  type HeicNote,
  notHeicKind,
  OUTPUT,
  type OutputFormat,
} from "./logic";

/** Largest file accepted (Dropzone `maxBytes`), as in the EXIF remover. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
/** Most files in the list at once. */
export const MAX_FILES = 100;
/** One file at a time: a decode can hold hundreds of MB of WASM memory. */
export const CONCURRENCY = 1;
/** The ZIP's name when its files are in both formats; one format names it (`zipName`). */
const MIXED_ZIP_NAME = "converted-images.zip";
/**
 * HEIF by extension and MIME type (Windows Chromium gives `.hif` and `.heics` no MIME type), plus
 * JPEG, PNG, WebP and AVIF so they reach the list and get the wrong-format message: the island
 * sorts every file by content. Anything else gets the Dropzone's type message.
 */
export const ACCEPT = [
  ".heic",
  ".heif",
  ".hif",
  ".heics",
  ".heifs",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export type FailCode = ConvertCode | CommonCode;

export type Phase =
  | { readonly kind: "ready" }
  /** In a running batch, waiting for its turn (one file at a time). */
  | { readonly kind: "queued" }
  | { readonly kind: "converting" }
  | {
      readonly kind: "converted";
      readonly result: Converted;
      readonly options: ConvertOptions;
    }
  | {
      readonly kind: "failed";
      readonly code: FailCode;
      readonly detail: string;
      /** The output format tried; the content check's failures use the default. */
      readonly format: OutputFormat;
    }
  | { readonly kind: "cancelled" };

export interface Row {
  readonly id: number;
  readonly file: File;
  readonly phase: Phase;
}

/** The first phase of a file from its content check (`headKind`): ready, or refused at once. */
export function initialPhase(kind: string | null): Phase {
  const { format } = DEFAULT_OPTIONS;
  if (kind === null) return { kind: "failed", code: "read-failed", detail: "", format };
  if (kind === "heic") return { kind: "ready" };
  return { kind: "failed", code: "not-heic", detail: kind, format };
}

/** Appends files with their first phases, up to MAX_FILES in total. */
export function addRows(
  rows: readonly Row[],
  files: readonly { readonly file: File; readonly phase: Phase }[],
  firstId: number,
): { rows: Row[]; added: Row[]; skipped: number } {
  const room = Math.max(0, MAX_FILES - rows.length);
  const added = files.slice(0, room).map(
    ({ file, phase }, i): Row => ({
      id: firstId + i,
      file,
      phase,
    }),
  );
  return { rows: [...rows, ...added], added, skipped: files.length - added.length };
}

export function updateRow(rows: readonly Row[], id: number, phase: Phase): Row[] {
  return rows.map((row) => (row.id === id ? { ...row, phase } : row));
}

/** Failures worth another try: the file itself may be fine. */
const RETRYABLE: ReadonlySet<FailCode> = new Set<FailCode>([
  "cancelled",
  "internal-error",
  "out-of-memory",
  "worker-crashed",
  "worker-unavailable",
  "decoder-unavailable",
  "encode-failed",
]);

/** Same output: the format, and the quality only for JPG (PNG ignores it). */
export function sameOptions(a: ConvertOptions, b: ConvertOptions): boolean {
  return a.format === b.format && (a.format === "png" || a.quality === b.quality);
}

/** Rows "Convert" runs with `options`: not converted with them yet, and not refused for good. */
export function convertible(rows: readonly Row[], options: ConvertOptions): Row[] {
  return rows.filter(({ phase }) => {
    switch (phase.kind) {
      case "ready":
      case "cancelled":
        return true;
      case "converted":
        return !sameOptions(phase.options, options);
      case "failed":
        return RETRYABLE.has(phase.code);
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
  format: OutputFormat,
): Phase {
  if (item.status !== "failed" || item.code === "cancelled") return { kind: "cancelled" };
  return { kind: "failed", code: item.code, detail: item.detail, format };
}

/**
 * Download names of the converted rows by id: the original base name with the output's extension,
 * ` (2)` on collisions. The ZIP and the single downloads use the same names.
 */
export function downloadNames(rows: readonly Row[]): Map<number, string> {
  const names = new Map<number, string>();
  for (const format of Object.keys(OUTPUT) as OutputFormat[]) {
    const group = rows.filter(
      (row) => row.phase.kind === "converted" && row.phase.options.format === format,
    );
    const out = outputNames(
      group.map((row) => row.file.name),
      { extension: OUTPUT[format].extension },
    );
    group.forEach((row, i) => {
      names.set(row.id, out[i] ?? row.file.name);
    });
  }
  return names;
}

/** Converted files with their download names, in list order. */
export function convertedFiles(rows: readonly Row[]): ZipFile[] {
  const names = downloadNames(rows);
  return rows.flatMap((row) =>
    row.phase.kind === "converted"
      ? [{ name: names.get(row.id) ?? row.file.name, data: row.phase.result.blob }]
      : [],
  );
}

/** `heic-to-jpg.zip` or `heic-to-png.zip` when every converted file has that format. */
export function zipName(rows: readonly Row[]): string {
  const formats = new Set(
    rows.flatMap((row) => (row.phase.kind === "converted" ? [row.phase.options.format] : [])),
  );
  const [only] = formats;
  return formats.size === 1 && only ? `heic-to-${OUTPUT[only].extension}.zip` : MIXED_ZIP_NAME;
}

/** A converted file whose options differ from the current ones: its download is the old file. */
export function isStale(row: Row, options: ConvertOptions): boolean {
  return row.phase.kind === "converted" && !sameOptions(row.phase.options, options);
}

/**
 * The Convert button's label: "Convert 3 files to JPG", "Convert 1 file again" when every file
 * it would run is a converted one whose options changed, "Convert to JPG" when there is none.
 */
export function convertLabel(
  rows: readonly Row[],
  format: OutputFormat,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const count = rows.length;
  if (count === 0) return t(`heic.convert.${format}`, {}, locale);
  const form = plural(count, locale);
  if (rows.every((row) => row.phase.kind === "converted")) {
    return t(`heic.convertAgain.${form}`, { count }, locale);
  }
  return t(`heic.convert.${format}.${form}`, { count }, locale);
}

/** "Download all" needs 2+ converted files within the ZIP limit. */
export function zipOffer(rows: readonly Row[]): "none" | "ready" | "too-large" {
  const files = convertedFiles(rows);
  if (files.length < 2) return "none";
  const total = files.reduce((sum, file) => sum + file.data.size, 0);
  return total > ZIP_MAX_BYTES ? "too-large" : "ready";
}

const plural = (count: number, locale: Locale): "one" | "other" =>
  new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other";

/** "JPG" or "PNG". */
export function formatLabel(format: OutputFormat, locale: Locale = i18nConfig.defaultLocale) {
  return t(`heic.format.${format}`, {}, locale);
}

/**
 * The format a `not-heic` file is in, when the image resizer takes it (JPG, PNG, WebP), else null:
 * AVIF, GIF and damaged files get the plain message without the link.
 */
export function resizerFormat(
  phase: Phase,
  locale: Locale = i18nConfig.defaultLocale,
): string | null {
  if (phase.kind !== "failed" || phase.code !== "not-heic") return null;
  const kind = notHeicKind(phase.detail);
  return kind === "other" ? null : t(`heic.kind.${kind}`, {}, locale);
}

/** Every failure code's message; a new code fails the type check until it has one. */
const MESSAGES: Readonly<
  Record<Exclude<FailCode, "not-heic">, (format: string, locale: Locale) => string>
> = {
  "read-failed": (_, locale) => t("heic.error.read-failed", {}, locale),
  damaged: (_, locale) => t("heic.error.damaged", {}, locale),
  "too-many-pixels": (_, locale) =>
    t("heic.error.too-many-pixels", { max: MAX_DECODE_PIXELS / 1_000_000 }, locale),
  "canvas-unavailable": (_, locale) => t("heic.error.canvas-unavailable", {}, locale),
  "too-large-for-browser": (_, locale) => t("heic.error.too-large-for-browser", {}, locale),
  "decoder-unavailable": (_, locale) => t("heic.error.decoder-unavailable", {}, locale),
  "encode-failed": (format, locale) => t("heic.error.encode-failed", { format }, locale),
  cancelled: (_, locale) => t("heic.error.cancelled", {}, locale),
  "internal-error": (_, locale) => t("heic.error.internal-error", {}, locale),
  "out-of-memory": (_, locale) => t("heic.error.out-of-memory", {}, locale),
  "worker-crashed": (_, locale) => t("heic.error.worker-crashed", {}, locale),
  "worker-unavailable": (_, locale) => t("heic.error.worker-unavailable", {}, locale),
};

/**
 * The plain message for a failed file. `not-heic` names the format; the island renders the
 * linked form instead when the resizer is live and takes the format.
 */
export function errorMessage(
  { code, detail, format }: Extract<Phase, { kind: "failed" }>,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  if (code === "not-heic") {
    const kind = notHeicKind(detail);
    if (kind === "other") return t("heic.error.not-heic.other", {}, locale);
    return t("heic.error.not-heic.plain", { format: t(`heic.kind.${kind}`, {}, locale) }, locale);
  }
  return MESSAGES[code](formatLabel(format, locale), locale);
}

const NOTE_KEYS: Readonly<Record<"hdr" | "colour-space", UiKey>> = {
  hdr: "heic.note.hdr",
  "colour-space": "heic.note.colourSpace",
};

/** The message for a note on a converted file. */
export function noteMessage(note: HeicNote, locale: Locale = i18nConfig.defaultLocale): string {
  if (note.kind === "multi-image") {
    return t("heic.note.multiImage", { count: note.images }, locale);
  }
  return t(NOTE_KEYS[note.reason], {}, locale);
}

/**
 * The result line, "4032 × 3024 px · 2.4 MB → 1.8 MB" (original → output), and the same for
 * screen readers in words, since "×" and "→" are read as symbols.
 */
export function resultDetails(
  originalBytes: number,
  result: Converted,
  locale: Locale = i18nConfig.defaultLocale,
): { readonly text: string; readonly spoken: string } {
  const number = new Intl.NumberFormat(locale, { useGrouping: false });
  const params = {
    width: number.format(result.width),
    height: number.format(result.height),
    before: formatBytes(originalBytes, locale),
    after: formatBytes(result.blob.size, locale),
  };
  return {
    text: t("heic.result.details", params, locale),
    spoken: t("heic.result.spoken", params, locale),
  };
}

/** Live-region text after an add with files that aren't HEIC, or "". */
export function notHeicMessage(count: number, locale: Locale = i18nConfig.defaultLocale): string {
  if (count === 0) return "";
  return t(`heic.notHeic.${plural(count, locale)}`, { count }, locale);
}

/** Live-region text for a batch: running counts, or the final outcome. */
export function progressMessage(
  progress: BatchProgress,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const { succeeded, failed, cancelled, total } = progress;
  if (!progress.final) {
    return t("heic.progress.running", { done: succeeded + failed + cancelled, total }, locale);
  }
  const parts = [
    t(`heic.progress.done.${plural(succeeded, locale)}`, { count: succeeded }, locale),
  ];
  if (failed > 0) {
    parts.push(t(`heic.progress.failed.${plural(failed, locale)}`, { count: failed }, locale));
  }
  if (cancelled > 0) parts.push(t("heic.progress.cancelled", { count: cancelled }, locale));
  return parts.join(" ");
}
