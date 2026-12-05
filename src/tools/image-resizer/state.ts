// Form, rows and messages of the image resizer island. Pure: the island holds the state
// and runs the batch; everything here is unit-tested without a DOM. File limits as in HEIC to JPG
// and the EXIF remover; the pixel limit is in src/lib/image/limits.ts.
import { formatBytes } from "../../components/core/dropzone";
import { i18nConfig, type Locale, t, type UiKey } from "../../i18n";
import type { BatchProgress } from "../../lib/batch";
import { outputNames } from "../../lib/files/names";
import {
  FORMATS,
  HEAD_BYTES,
  isCanvasFormat,
  type OutputFormat,
  sniffImage,
} from "../../lib/image/formats";
import { MAX_DECODE_PIXELS } from "../../lib/image/limits";
import type { ImageNote, OutputOptions, ProcessCode, Processed } from "../../lib/image/pipeline";
import type { CommonCode } from "../../lib/worker/protocol";
import { ZIP_MAX_BYTES, type ZipFile } from "../../lib/zip/limits";
import {
  MAX_SIDE,
  PERCENT_MAX,
  PERCENT_MIN,
  type PlanCode,
  type ResizeMode,
  type ResizeSettings,
} from "./logic";
import { type OutputChoice, RESIZER_ACCEPT } from "./pipeline";

/** Largest file accepted (Dropzone `maxBytes`), as in the other image tools. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
/** Most files in the list at once. */
export const MAX_FILES = 100;
/** One file at a time: a large image holds hundreds of MB while it is resized. */
export const CONCURRENCY = 1;
const ZIP_NAME = "resized-images.zip";

/**
 * JPG, PNG and WebP by extension and MIME type. HEIC is left out on purpose: iOS then hands the
 * page a JPG copy of a HEIC photo from the library. A HEIC file renamed to .jpg still gets its own
 * message from the content check. Every file is sorted by content, never by name.
 */
export const ACCEPT = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/** A size preset from the content file; its `reviewed` date stays in the content. */
export interface Preset {
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

/** What the form holds; a number field is null while empty. */
export interface Form {
  readonly mode: ResizeMode;
  readonly width: number | null;
  readonly height: number | null;
  readonly lock: boolean;
  /** With the lock on: the side typed last, which the other follows. */
  readonly side: "width" | "height";
  readonly percent: number | null;
}

export const DEFAULT_FORM: Form = {
  mode: "pixels",
  width: null,
  height: null,
  lock: true,
  side: "width",
  percent: 50,
};

const sideOk = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 1 && value <= MAX_SIDE;
const percentOk = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= PERCENT_MIN && value <= PERCENT_MAX;

/** The settings the form describes, or null while a needed field is empty or invalid. */
export function settingsOf(form: Form): ResizeSettings | null {
  const { mode, width, height } = form;
  if (mode === "percent") return percentOk(form.percent) ? { mode, percent: form.percent } : null;
  if (mode === "pixels" && form.lock) {
    const size = form[form.side];
    return sideOk(size) ? { mode, lock: true, side: form.side, size } : null;
  }
  if (!sideOk(width) || !sideOk(height)) return null;
  return mode === "pixels" ? { mode, lock: false, width, height } : { mode, width, height };
}

/** The error under a number field: only for a typed value out of bounds, never for an empty one. */
export function fieldError(
  kind: "side" | "percent",
  value: number | null,
  locale: Locale = i18nConfig.defaultLocale,
): string | undefined {
  if (value === null) return undefined;
  if (kind === "side") {
    return sideOk(value)
      ? undefined
      : t("image.error.side", { max: grouped(MAX_SIDE, locale) }, locale);
  }
  return percentOk(value)
    ? undefined
    : t("resize.error.percent", { min: PERCENT_MIN, max: grouped(PERCENT_MAX, locale) }, locale);
}

const grouped = (value: number, locale: Locale) => new Intl.NumberFormat(locale).format(value);

/** The preset whose size the form's width and height match, as its index, or -1. */
export function presetIndex(presets: readonly Preset[], form: Form): number {
  return presets.findIndex(
    (preset) => preset.width === form.width && preset.height === form.height,
  );
}

/** The same output, compared by value: rows resized with other options are offered again. */
export interface RunKey {
  readonly settings: ResizeSettings;
  readonly output: OutputOptions;
}

function sameKey(a: RunKey, b: RunKey): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export type FailCode = ProcessCode | PlanCode | CommonCode;

export type Phase =
  | { readonly kind: "ready" }
  | { readonly kind: "queued" }
  | { readonly kind: "resizing" }
  | { readonly kind: "resized"; readonly result: Processed; readonly key: RunKey }
  | {
      readonly kind: "failed";
      readonly code: FailCode;
      readonly detail: string;
      /** Null for refusals at add time, which no setting changes. */
      readonly key: RunKey | null;
    }
  | { readonly kind: "cancelled" };

export interface Row {
  readonly id: number;
  readonly file: File;
  readonly phase: Phase;
}

/** The first phase of a file from its first bytes: ready, or refused at once. */
export async function initialPhase(file: Blob): Promise<Phase> {
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  } catch {
    return { kind: "failed", code: "read-failed", detail: "", key: null };
  }
  const kind = sniffImage(head);
  if (kind === "heic") return { kind: "failed", code: "heic-unsupported", detail: "", key: null };
  if (kind === null || !isCanvasFormat(kind) || !RESIZER_ACCEPT.includes(kind)) {
    return { kind: "failed", code: "unsupported-format", detail: kind ?? "other", key: null };
  }
  return { kind: "ready" };
}

/** Appends files with their first phases, up to MAX_FILES in total. */
export function addRows(
  rows: readonly Row[],
  files: readonly { readonly file: File; readonly phase: Phase }[],
  firstId: number,
): { rows: Row[]; added: Row[]; skipped: number } {
  const room = Math.max(0, MAX_FILES - rows.length);
  const added = files
    .slice(0, room)
    .map(({ file, phase }, i): Row => ({ id: firstId + i, file, phase }));
  return { rows: [...rows, ...added], added, skipped: files.length - added.length };
}

export function updateRow(rows: readonly Row[], id: number, phase: Phase): Row[] {
  return rows.map((row) => (row.id === id ? { ...row, phase } : row));
}

/** Failures worth another try with the same settings: the file itself may be fine. */
const RETRYABLE: ReadonlySet<FailCode> = new Set<FailCode>([
  "cancelled",
  "internal-error",
  "out-of-memory",
  "worker-crashed",
  "worker-unavailable",
  "encode-failed",
]);

/** Rows "Resize" runs with `key`: not resized with it yet, and not refused for good. */
export function runnable(rows: readonly Row[], key: RunKey): Row[] {
  return rows.filter(({ phase }) => {
    switch (phase.kind) {
      case "ready":
      case "cancelled":
        return true;
      case "resized":
        return !sameKey(phase.key, key);
      case "failed":
        return phase.key !== null && (RETRYABLE.has(phase.code) || !sameKey(phase.key, key));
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

/** A resized file whose options differ from the current ones: its download is the old file. */
export function isStale(row: Row, key: RunKey): boolean {
  return row.phase.kind === "resized" && !sameKey(row.phase.key, key);
}

const baseName = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
};

/**
 * Download names of the resized rows by id: the original base name with the new size and the
 * output's extension, `photo-1920x1440.jpg`; ` (2)` on collisions. The ZIP uses the same names.
 */
export function downloadNames(rows: readonly Row[]): Map<number, string> {
  const resized = rows.flatMap((row) =>
    row.phase.kind === "resized" ? [{ row, result: row.phase.result }] : [],
  );
  const out = outputNames(
    resized.map(
      ({ row, result }) =>
        `${baseName(row.file.name)}-${result.width}x${result.height}.${FORMATS[result.format].extension}`,
    ),
  );
  return new Map(resized.map(({ row }, i) => [row.id, out[i] ?? row.file.name]));
}

/** Resized files with their download names, in list order. */
export function resizedFiles(rows: readonly Row[]): ZipFile[] {
  const names = downloadNames(rows);
  return rows.flatMap((row) =>
    row.phase.kind === "resized"
      ? [{ name: names.get(row.id) ?? row.file.name, data: row.phase.result.blob }]
      : [],
  );
}

export const zipName = (): string => ZIP_NAME;

/** "Download all" needs 2+ resized files within the ZIP limit. */
export function zipOffer(rows: readonly Row[]): "none" | "ready" | "too-large" {
  const files = resizedFiles(rows);
  if (files.length < 2) return "none";
  const total = files.reduce((sum, file) => sum + file.data.size, 0);
  return total > ZIP_MAX_BYTES ? "too-large" : "ready";
}

const plural = (count: number, locale: Locale): "one" | "other" =>
  new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other";

/** "Resize 3 images", "Resize 1 image again" when each is a resized one, "Resize images" for none. */
export function runLabel(rows: readonly Row[], locale: Locale = i18nConfig.defaultLocale): string {
  const count = rows.length;
  if (count === 0) return t("resize.run", {}, locale);
  const form = plural(count, locale);
  if (rows.every((row) => row.phase.kind === "resized"))
    return t(`resize.again.${form}`, { count }, locale);
  return t(`resize.run.${form}`, { count }, locale);
}

function formatLabel(
  choice: OutputChoice | OutputFormat,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  return t(choice === "same" ? "resize.format.same" : `image.format.${choice}`, {}, locale);
}

/** Every failure code's message; a new code fails the type check until it has one. */
const MESSAGES: Readonly<Record<FailCode, (format: string, locale: Locale) => string>> = {
  "unsupported-format": (_, locale) => t("resize.error.unsupported-format", {}, locale),
  "heic-unsupported": (_, locale) => t("image.error.heic-unsupported", {}, locale),
  "read-failed": (_, locale) => t("image.error.read-failed", {}, locale),
  damaged: (_, locale) => t("resize.error.damaged", {}, locale),
  // TIFF only: the resizer takes no TIFF, so these read as a damaged file.
  "unsupported-variant": (_, locale) => t("resize.error.damaged", {}, locale),
  "too-many-pages": (_, locale) => t("resize.error.damaged", {}, locale),
  "too-many-pixels": (_, locale) =>
    t("resize.error.too-many-pixels", { max: MAX_DECODE_PIXELS / 1_000_000 }, locale),
  "too-large-for-browser": (_, locale) => t("resize.error.too-large-for-browser", {}, locale),
  "canvas-unavailable": (_, locale) => t("resize.error.canvas-unavailable", {}, locale),
  "encode-unavailable": (format, locale) =>
    t("resize.error.encode-unavailable", { format }, locale),
  "encode-failed": (format, locale) => t("resize.error.encode-failed", { format }, locale),
  "invalid-settings": (_, locale) => t("resize.error.invalid-settings", {}, locale),
  "output-too-large": (_, locale) =>
    t(
      "resize.error.output-too-large",
      { max: MAX_DECODE_PIXELS / 1_000_000, side: grouped(MAX_SIDE, locale) },
      locale,
    ),
  cancelled: (_, locale) => t("image.error.cancelled", {}, locale),
  "internal-error": (_, locale) => t("image.error.internal-error", {}, locale),
  "out-of-memory": (_, locale) => t("image.error.out-of-memory", {}, locale),
  "worker-crashed": (_, locale) => t("resize.error.worker-crashed", {}, locale),
  "worker-unavailable": (_, locale) => t("resize.error.worker-unavailable", {}, locale),
};

/** The message for a failed file; the format named is the one chosen for that run. */
export function errorMessage(
  phase: Extract<Phase, { kind: "failed" }>,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const choice = phase.key?.output.format ?? "same";
  return MESSAGES[phase.code](formatLabel(choice, locale), locale);
}

const NOTE_KEYS: Readonly<Record<Exclude<ImageNote, "format-changed">, UiKey>> = {
  upscaled: "resize.note.upscaled",
  flattened: "image.note.flattened",
  "first-frame": "image.note.firstFrame",
  padded: "image.note.padded",
};

/** The message for a note on a resized file. */
export function noteMessage(
  note: ImageNote,
  format: OutputFormat,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  if (note === "format-changed") {
    return t("image.note.formatChanged", { format: formatLabel(format, locale) }, locale);
  }
  return t(NOTE_KEYS[note], {}, locale);
}

/**
 * The result line, "4032 × 3024 px → 1920 × 1440 px · 2.4 MB → 380 KB · JPG", and the
 * same in words for screen readers, since "×" and "→" are read as symbols.
 */
export function resultDetails(
  originalBytes: number,
  result: Processed,
  locale: Locale = i18nConfig.defaultLocale,
): {
  readonly heading: string;
  readonly headingSpoken: string;
  readonly text: string;
  readonly spoken: string;
} {
  const number = new Intl.NumberFormat(locale, { useGrouping: false });
  const size = { width: number.format(result.width), height: number.format(result.height) };
  const params = {
    ...size,
    fromWidth: number.format(result.source.width),
    fromHeight: number.format(result.source.height),
    before: formatBytes(originalBytes, locale),
    after: formatBytes(result.blob.size, locale),
    format: formatLabel(result.format, locale),
  };
  return {
    heading: t("resize.resized", size, locale),
    headingSpoken: t("resize.resizedSpoken", size, locale),
    text: t("resize.result.details", params, locale),
    spoken: t("resize.result.spoken", params, locale),
  };
}

/** Live-region text after an add with files that can't be resized, or "". */
export function refusedMessage(count: number, locale: Locale = i18nConfig.defaultLocale): string {
  if (count === 0) return "";
  return t(`resize.refused.${plural(count, locale)}`, { count }, locale);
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
  const { succeeded, failed, cancelled, total } = progress;
  if (!progress.final) {
    return t("resize.progress.running", { done: succeeded + failed + cancelled, total }, locale);
  }
  const parts = [
    t(`resize.progress.done.${plural(succeeded, locale)}`, { count: succeeded }, locale),
  ];
  if (failed > 0)
    parts.push(t(`resize.progress.failed.${plural(failed, locale)}`, { count: failed }, locale));
  if (cancelled > 0) parts.push(t("image.progress.cancelled", { count: cancelled }, locale));
  return parts.join(" ");
}
