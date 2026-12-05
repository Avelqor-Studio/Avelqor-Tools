// Rows, limits and messages of the EXIF remover island. Pure: the island holds the rows
// and runs the batches; everything here is unit-tested without a DOM. Limits are conservative
// estimates, not measured device limits.
import { formatBytes } from "../../components/core/dropzone";
import { i18nConfig, type Locale, listLocale, t, type UiKey } from "../../i18n";
import type { BatchProgress } from "../../lib/batch";
import type { GpsPosition } from "../../lib/image/metadata/tiff";
import type { Residue } from "../../lib/image/metadata/verify";
import type { CommonCode } from "../../lib/worker/protocol";
import { ZIP_MAX_BYTES, type ZipCode, type ZipFile } from "../../lib/zip/limits";
import type { Findings } from "./findings";
import type { CleanCode, CleanedFile, ScanCode } from "./pipeline";

/** Largest file accepted (Dropzone `maxBytes`); the scanner's own cap is 256 MiB. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
/** Most files in the list at once. */
export const MAX_FILES = 100;
/** Files in flight per batch (the EXIF remover may use 2). */
export const CONCURRENCY = 2;
export const ZIP_NAME = "images-without-metadata.zip";
/**
 * JPEG, PNG and WebP, plus HEIF (camera `.hif`, sequences) and AVIF so they reach the Worker,
 * which sorts them by content into the HEIC or the "not JPEG, PNG or WebP" message.
 * Windows Chromium gives `.hif` and `.heics` no MIME type, so the extensions are needed.
 */
export const ACCEPT = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
  ".heif",
  ".hif",
  ".heics",
  ".heifs",
  ".avif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
  "image/avif",
] as const;

export type FailCode = ScanCode | CleanCode | CommonCode;
type Stage = "scan" | "clean";

export type Phase =
  | { readonly kind: "scanning" }
  | { readonly kind: "found"; readonly findings: Findings }
  | { readonly kind: "cleaning"; readonly findings: Findings }
  | { readonly kind: "verified"; readonly findings: Findings; readonly cleaned: CleanedFile }
  | {
      readonly kind: "failed";
      readonly stage: Stage;
      readonly findings: Findings | null;
      readonly code: FailCode;
      readonly detail: string;
    }
  | { readonly kind: "cancelled"; readonly stage: Stage; readonly findings: Findings | null };

export interface Row {
  readonly id: number;
  readonly file: File;
  readonly phase: Phase;
  /** GPS coordinates shown (revealed on demand). */
  readonly reveal: boolean;
}

/** Appends `files` as rows to be scanned, up to MAX_FILES in total. */
export function addRows(
  rows: readonly Row[],
  files: readonly File[],
  firstId: number,
): { rows: Row[]; added: Row[]; skipped: number } {
  const room = Math.max(0, MAX_FILES - rows.length);
  const added = files
    .slice(0, room)
    .map((file, i): Row => ({ id: firstId + i, file, phase: { kind: "scanning" }, reveal: false }));
  return { rows: [...rows, ...added], added, skipped: files.length - added.length };
}

export function updateRow(rows: readonly Row[], id: number, change: Partial<Row>): Row[] {
  return rows.map((row) => (row.id === id ? { ...row, ...change } : row));
}

export function findingsOf(phase: Phase): Findings | null {
  return "findings" in phase ? phase.findings : null;
}

/** Failures worth another try: the file itself may be fine. */
const RETRYABLE: ReadonlySet<FailCode> = new Set([
  "cancelled",
  "internal-error",
  "out-of-memory",
  "worker-crashed",
  "worker-unavailable",
]);

/** Rows "Remove metadata" cleans: checked, and not cleaned or refused yet. */
export function cleanable(rows: readonly Row[]): Row[] {
  return rows.filter(({ phase }) => {
    if (phase.kind === "found") return true;
    if (phase.kind !== "cancelled" && phase.kind !== "failed") return false;
    if (phase.findings === null || phase.stage !== "clean") return false;
    return phase.kind === "cancelled" || RETRYABLE.has(phase.code);
  });
}

/** The phase after a batch item for `row` ended without a value (failed or cancelled). */
export function settledPhase(
  row: Row,
  stage: Stage,
  item:
    | { readonly status: "queued" | "running" | "cancelled" }
    | { readonly status: "failed"; readonly code: FailCode; readonly detail: string },
): Phase {
  const findings = findingsOf(row.phase);
  if (item.status !== "failed" || item.code === "cancelled") {
    return { kind: "cancelled", stage, findings };
  }
  return { kind: "failed", stage, findings, code: item.code, detail: item.detail };
}

/** Verified files with their original names; createZip makes repeats unique. */
export function verifiedFiles(rows: readonly Row[]): ZipFile[] {
  return rows.flatMap(({ file, phase }) =>
    phase.kind === "verified" ? [{ name: file.name, data: phase.cleaned.blob }] : [],
  );
}

/** "Download all" needs 2+ verified files within the ZIP limit. */
export function zipOffer(rows: readonly Row[]): "none" | "ready" | "too-large" {
  const files = verifiedFiles(rows);
  if (files.length < 2) return "none";
  const total = files.reduce((sum, file) => sum + file.data.size, 0);
  return total > ZIP_MAX_BYTES ? "too-large" : "ready";
}

const plural = (count: number, locale: Locale): "one" | "other" =>
  new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other";

/** The plain message for a failed file. */
export function errorMessage(
  code: FailCode,
  detail: string,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  if (code === "verification-failed") {
    return t("exif.error.verification-failed", { residue: residueText(detail, locale) }, locale);
  }
  if (code === "too-large") {
    return t("exif.error.too-large", { max: formatBytes(MAX_FILE_BYTES, locale) }, locale);
  }
  // The island renders HEIC with a link to HEIC to JPG when that page is live.
  if (code === "heic") return t("exif.error.heic.plain", {}, locale);
  const key: UiKey = `exif.error.${code}`;
  return t(key, {}, locale);
}

const RESIDUE: readonly Residue[] = [
  "incomplete",
  "exif",
  "gps",
  "thumbnail",
  "xmp",
  "iptc",
  "c2pa",
  "mpf",
  "comment",
  "png-time",
  "trailer",
];

/** "location, XMP metadata" from a `verification-failed` detail such as "gps,xmp". */
export function residueText(detail: string, locale: Locale = i18nConfig.defaultLocale): string {
  const kinds = detail
    .split(",")
    .filter((kind): kind is Residue => RESIDUE.includes(kind as Residue));
  const labels = (kinds.length > 0 ? kinds : (["incomplete"] as const)).map((kind) =>
    t(`exif.residue.${kind}`, {}, locale),
  );
  return new Intl.ListFormat(listLocale(locale), { type: "conjunction" }).format(labels);
}

/** The ZIP failure message; every code offers single downloads instead. */
export function zipErrorMessage(
  code: ZipCode | CommonCode,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  if (code === "zip-too-large") {
    return t("exif.zip.tooLarge", { max: formatBytes(ZIP_MAX_BYTES, locale) }, locale);
  }
  return t("exif.zip.failed", {}, locale);
}

/** Live-region text for a batch: running counts, or the final outcome. */
export function progressMessage(
  stage: Stage,
  progress: BatchProgress,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const { succeeded, failed, cancelled, total } = progress;
  if (!progress.final) {
    const done = succeeded + failed + cancelled;
    return t(`exif.progress.${stage}.running`, { done, total }, locale);
  }
  const parts = [
    t(`exif.progress.${stage}.done.${plural(succeeded, locale)}`, { count: succeeded }, locale),
  ];
  if (failed > 0) {
    parts.push(
      t(`exif.progress.${stage}.failed.${plural(failed, locale)}`, { count: failed }, locale),
    );
  }
  if (cancelled > 0) parts.push(t("exif.progress.cancelled", { count: cancelled }, locale));
  return parts.join(" ");
}

/** "48.858222° N, 2.294500° E", six decimals (about 0.1 m). */
export function formatPosition(
  { latitude, longitude }: GpsPosition,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 6,
    maximumFractionDigits: 6,
  });
  const lat = `${number.format(Math.abs(latitude))}° ${latitude < 0 ? "S" : "N"}`;
  const lon = `${number.format(Math.abs(longitude))}° ${longitude < 0 ? "W" : "E"}`;
  return t("exif.location.coordinates", { lat, lon }, locale);
}

/** What the cleaned file keeps on purpose, or null when it keeps nothing. */
export function keptMessage(
  after: Findings,
  locale: Locale = i18nConfig.defaultLocale,
): string | null {
  const orientation = after.orientation !== null && after.orientation !== 1;
  if (after.icc && orientation) return t("exif.kept.both", {}, locale);
  if (after.icc) return t("exif.kept.icc", {}, locale);
  if (orientation) return t("exif.kept.orientation", {}, locale);
  return null;
}
