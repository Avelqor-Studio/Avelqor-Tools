// Output file names: the original name, or its base
// name with a new extension; characters that are unsafe in a file name or a ZIP path replaced;
// ` (2)`, ` (3)`… on collisions within one batch, compared without case and Unicode form.

/** Longest name in UTF-8 bytes, suffix and extension included (file systems allow 255). */
export const MAX_NAME_BYTES = 200;
const MAX_EXTENSION_BYTES = 16;

// Path separators, characters Windows forbids, control characters (C0, DEL, C1) and the bidi
// overrides and isolates that can make "photo‮gpj.exe" display as "photoexe.jpg".
const UNSAFE = /[/\\:*?"<>|\p{Cc}‪-‮⁦-⁩]/gu;
// Windows device names, also with an extension ("con.jpg").
const RESERVED = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i;
const LEADING = /^[\s.]+/u;
const TRAILING = /[\s.]+$/u;

export interface NameOptions {
  /** New extension without the dot (`"jpg"`); replaces the original one. Omit to keep it. */
  readonly extension?: string | undefined;
  /** Base name when nothing usable is left. Default `"file"`. */
  readonly fallback?: string | undefined;
}

interface Parts {
  readonly base: string;
  /** Without the dot; empty for none. */
  readonly extension: string;
  readonly fallback: string;
}

const encoder = new TextEncoder();
const utf8Bytes = (text: string): number => encoder.encode(text).length;

/** Cuts `text` to at most `maxBytes` of UTF-8 between grapheme clusters (no half emoji or accent). */
function truncate(text: string, maxBytes: number): string {
  if (utf8Bytes(text) <= maxBytes) return text;
  let kept = "";
  let bytes = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
    text,
  )) {
    bytes += utf8Bytes(segment);
    if (bytes > maxBytes) break;
    kept += segment;
  }
  return kept;
}

function parts(name: string, options: NameOptions): Parts {
  const fallback = options.fallback ?? "file";
  const safe = name.replace(UNSAFE, "_");
  const dot = safe.lastIndexOf(".");
  let base = dot > 0 ? safe.slice(0, dot) : safe;
  let extension = dot > 0 ? safe.slice(dot + 1).trim() : "";
  // "Screenshot 10.00 PM" has no extension "00 PM".
  if (/\s/u.test(extension) || utf8Bytes(extension) > MAX_EXTENSION_BYTES) {
    base = safe;
    extension = "";
  }
  if (options.extension !== undefined) extension = options.extension.replace(UNSAFE, "_");
  extension = extension.replace(LEADING, "").replace(TRAILING, "");
  base = base.replace(LEADING, "").replace(TRAILING, "");
  return { base, extension, fallback };
}

function assemble({ base, extension, fallback }: Parts, suffix: string): string {
  const tail = suffix + (extension ? `.${extension}` : "");
  let head = truncate(base, MAX_NAME_BYTES - utf8Bytes(tail)).replace(TRAILING, "");
  if (!head) head = fallback;
  if (RESERVED.test(head)) head = `_${head}`;
  return head + tail;
}

/** Collision key: Windows and macOS compare names without case; macOS also without NFC/NFD. */
const key = (name: string): string => name.normalize("NFC").toUpperCase();

/**
 * One safe, unique name per input, in order. A name keeps its original form (case, Unicode
 * normalization) when it is safe and not taken by an earlier one; a collision gets the lowest
 * ` (n)` that is neither taken nor another input's own name.
 */
export function outputNames(names: readonly string[], options: NameOptions = {}): string[] {
  const split = names.map((name) => parts(name, options));
  const natural = split.map((part) => assemble(part, ""));
  const own = new Set(natural.map(key));
  const taken = new Set<string>();
  return natural.map((name, index) => {
    let candidate = name;
    if (taken.has(key(candidate))) {
      for (let n = 2; ; n++) {
        candidate = assemble(split[index] as Parts, ` (${n})`);
        if (!taken.has(key(candidate)) && !own.has(key(candidate))) break;
      }
    }
    taken.add(key(candidate));
    return candidate;
  });
}
