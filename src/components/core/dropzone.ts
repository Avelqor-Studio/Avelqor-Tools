// Accept/reject logic for Dropzone.svelte. Pure: no DOM, and file contents
// are read only by the caller's `signature` callback.
import { i18nConfig, type Locale, listLocale, t, type UiKey } from "../../i18n";

/**
 * Checks a file's contents (e.g. magic bytes). `true` accepts it; `false` or a throw rejects it
 * with the generic message; a string rejects it with that specific message.
 */
export type Signature = (file: File) => Promise<boolean | string>;

export interface ScreenOptions {
  /** Extensions (`.heic`) and MIME types (`image/heic`, `image/*`), any case. Empty accepts all. */
  readonly accept?: readonly string[];
  /** Most files kept from one add (pick, drop or paste). */
  readonly maxFiles?: number | undefined;
  readonly maxBytes?: number | undefined;
  readonly signature?: Signature | undefined;
  /**
   * The formats named in the type and signature messages, e.g. "JPG, PNG or WebP", when the
   * accept list holds formats the tool only refuses with its own message. Defaults to `typeList`.
   */
  readonly typeLabel?: string | undefined;
}

type Reason = "type" | "size" | "count" | "signature";

export interface Rejection {
  readonly file: File;
  readonly reason: Reason;
  /** The signature callback's own message. */
  readonly detail?: string;
}

export interface Screened {
  readonly accepted: File[];
  readonly rejected: Rejection[];
}

/** Whether the file matches the accept list by extension or MIME type, like `<input accept>`. */
export function matchesAccept(
  file: Pick<File, "name" | "type">,
  accept: readonly string[],
): boolean {
  if (accept.length === 0) return true;
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return accept.some((raw) => {
    const entry = raw.trim().toLowerCase();
    if (entry.startsWith(".")) return name.endsWith(entry);
    if (mime === "") return false;
    return entry.endsWith("/*") ? mime.startsWith(entry.slice(0, -1)) : mime === entry;
  });
}

async function checkSignature(signature: Signature, file: File): Promise<boolean | string> {
  try {
    return await signature(file);
  } catch {
    return false;
  }
}

/**
 * Splits one add into accepted and rejected files, both in input order. Checks run as type,
 * size, count, then signature: `maxFiles` keeps the first valid files before any contents are
 * read, and a file that then fails its signature is not replaced by one dropped for the count.
 */
export async function screenFiles(
  files: Iterable<File>,
  options: ScreenOptions = {},
): Promise<Screened> {
  const { accept = [], maxFiles = Infinity, maxBytes = Infinity, signature } = options;
  const list = [...files];
  const outcomes: (Rejection | undefined)[] = [];
  const kept: number[] = [];
  for (const [index, file] of list.entries()) {
    if (!matchesAccept(file, accept)) outcomes[index] = { file, reason: "type" };
    else if (file.size > maxBytes) outcomes[index] = { file, reason: "size" };
    else if (kept.length >= maxFiles) outcomes[index] = { file, reason: "count" };
    else kept.push(index);
  }
  if (signature) {
    const results = await Promise.all(kept.map((i) => checkSignature(signature, list[i] as File)));
    for (const [n, index] of kept.entries()) {
      const result = results[n];
      if (result === true) continue;
      const file = list[index] as File;
      outcomes[index] =
        typeof result === "string" && result !== ""
          ? { file, reason: "signature", detail: result }
          : { file, reason: "signature" };
    }
  }
  const accepted: File[] = [];
  const rejected: Rejection[] = [];
  for (const [index, file] of list.entries()) {
    const outcome = outcomes[index];
    if (outcome) rejected.push(outcome);
    else accepted.push(file);
  }
  return { accepted, rejected };
}

/** "JPG, PNG or WEBP" from the accept list's extensions; empty when it lists none. */
export function typeList(accept: readonly string[], locale: Locale): string {
  const names = new Set(
    accept
      .map((entry) => entry.trim())
      .filter((entry) => entry.startsWith("."))
      .map((entry) => entry.slice(1).toUpperCase()),
  );
  return new Intl.ListFormat(listLocale(locale), { type: "disjunction" }).format(names);
}

const BYTE_UNITS = ["byte", "kilobyte", "megabyte"] as const;
type ByteUnit = (typeof BYTE_UNITS)[number];

// One formatter per locale and unit (at most 5 × 3), built on first use: building is the cost,
// formatting is not. Bytes are spelled out ("252 bytes"): CLDR's short English form has
// no plural ("252 byte"); kB and MB stay short.
const byteFormats = new Map<string, Intl.NumberFormat>();

function byteFormat(locale: Locale, unit: ByteUnit): Intl.NumberFormat {
  const key = `${locale}|${unit}`;
  let format = byteFormats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, {
      style: "unit",
      unit,
      unitDisplay: unit === "byte" ? "long" : "short",
      maximumFractionDigits: 1,
    });
    byteFormats.set(key, format);
  }
  return format;
}

/** File size in decimal units (1 MB = 1,000,000 bytes), at most one decimal place. */
export function formatBytes(bytes: number, locale: Locale): string {
  const [value, unit]: [number, ByteUnit] =
    bytes >= 1e6
      ? [bytes / 1e6, "megabyte"]
      : bytes >= 1e3
        ? [bytes / 1e3, "kilobyte"]
        : [bytes, "byte"];
  return byteFormat(locale, unit).format(value);
}

/** Builds formatBytes's formatters for `locale` now, so the first file's render doesn't. */
export function warmFormatBytes(locale: Locale): void {
  for (const unit of BYTE_UNITS) byteFormat(locale, unit);
}

const INTENT_EVENTS = ["pointerenter", "focusin", "dragenter", "touchstart"] as const;

/**
 * Calls `callback` once, on whichever comes first of pointerenter, focusin, dragenter or
 * touchstart on `target` (passive listeners); returns a cleanup that removes the listeners.
 */
export function onFirstIntent(target: EventTarget, callback: () => void): () => void {
  const controller = new AbortController();
  const fire = () => {
    controller.abort();
    callback();
  };
  for (const type of INTENT_EVENTS) {
    target.addEventListener(type, fire, { passive: true, once: true, signal: controller.signal });
  }
  return () => controller.abort();
}

const plural = (count: number, locale: Locale): "one" | "other" =>
  new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other";

/** The specific, actionable message for one rejected file. */
export function rejectionMessage(
  { file, reason, detail }: Rejection,
  options: ScreenOptions,
  locale: Locale = i18nConfig.defaultLocale,
): string {
  const name = file.name;
  const types = options.typeLabel ?? typeList(options.accept ?? [], locale);
  switch (reason) {
    case "type":
      return types
        ? t("dropzone.rejected.type", { name, types }, locale)
        : t("dropzone.rejected.typeAny", { name }, locale);
    case "size":
      return t(
        "dropzone.rejected.size",
        {
          name,
          size: formatBytes(file.size, locale),
          max: formatBytes(options.maxBytes ?? 0, locale),
        },
        locale,
      );
    case "count": {
      const max = options.maxFiles ?? 0;
      return t(`dropzone.rejected.count.${plural(max, locale)}`, { name, max }, locale);
    }
    case "signature":
      if (detail) return t("dropzone.rejected.custom", { name, detail }, locale);
      return types
        ? t("dropzone.rejected.signature", { name, types }, locale)
        : t("dropzone.rejected.signatureAny", { name }, locale);
  }
}

/** "Added 2 files." for the live region. */
export function addedMessage(count: number, locale: Locale = i18nConfig.defaultLocale): string {
  const key: UiKey = `dropzone.added.${plural(count, locale)}`;
  return t(key, { count }, locale);
}
