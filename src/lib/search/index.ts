// Tool search: one index shape and one matcher, shared by the Home
// search, the header search dialog and the tools directory filter. The index is built at build
// time from the registry and the tools' content (name, one-line summary, primary keyword, hub
// name), only for live tools; it runs in the browser on that data and sends nothing anywhere.

export interface SearchEntry {
  readonly id: string;
  /** The tool's name (its page h1). */
  readonly name: string;
  /** The one-line summary (its page subtitle). */
  readonly summary: string;
  /** Category id, for grouping and the category filter. */
  readonly category: string;
  /** The category's name in the page locale. */
  readonly categoryName: string;
  /** Root-relative URL of the tool page. */
  readonly path: string;
  /** Extra words people search with (the primary keyword). */
  readonly keywords: readonly string[];
}

/**
 * Lower case, accents and other combining marks removed, so "exif", "EXİF" and "éxif" all match.
 * Dotless ı and dotted İ both become i (Turkish input on an English page); whitespace collapses.
 * Arabic harakat are combining marks too, so a search with or without them matches the same text.
 */
export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("ı", "i")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everything an entry is matched against, normalized once. */
function haystack(entry: SearchEntry): string {
  return normalize([entry.name, entry.summary, entry.categoryName, ...entry.keywords].join(" "));
}

/**
 * Entries matching every word of `query`, in their original order, with name matches first. An
 * empty query matches everything.
 */
export function filterEntries<T extends SearchEntry>(
  entries: readonly T[],
  query: string,
): readonly T[] {
  const words = normalize(query).split(" ").filter(Boolean);
  if (words.length === 0) return entries;
  const matches = entries.filter((entry) => {
    const text = haystack(entry);
    return words.every((word) => text.includes(word));
  });
  const inName = (entry: T) => words.every((word) => normalize(entry.name).includes(word));
  return [...matches.filter(inName), ...matches.filter((entry) => !inName(entry))];
}

/**
 * Where the words of `query` occur in `text`, as sorted, merged [start, end) ranges of `text`, to
 * highlight a match. It matches the way `filterEntries` does (normalize), so "exif" marks "EXIF"
 * and "Éxif"; each character is normalized on its own so the ranges point into the original text.
 */
export function matchRanges(text: string, query: string): [number, number][] {
  const words = normalize(query).split(" ").filter(Boolean);
  let folded = "";
  // For each character of `folded`: where its source character starts and ends in `text`.
  const starts: number[] = [];
  const ends: number[] = [];
  let index = 0;
  for (const char of text) {
    const part = /\s/.test(char) ? " " : normalize(char);
    for (let i = 0; i < part.length; i += 1) {
      starts.push(index);
      ends.push(index + char.length);
    }
    folded += part;
    index += char.length;
  }
  const ranges: [number, number][] = [];
  for (const word of words) {
    for (let at = folded.indexOf(word); at !== -1; at = folded.indexOf(word, at + 1)) {
      ranges.push([starts[at] ?? 0, ends[at + word.length - 1] ?? text.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push(range);
  }
  return merged;
}
