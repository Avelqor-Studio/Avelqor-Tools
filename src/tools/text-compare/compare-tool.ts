// Text compare's page logic: the comparison as rows for the side-by-side and inline views, with
// long unchanged stretches folded, the counts under each text, the summary sentences, and the
// differences as a unified diff for the clipboard and the download. The texts are never part of
// any state that leaves the page: no share link, no storage.
import "../../i18n/text-compare";
import { type Locale, t, type UiKey } from "../../i18n";
import {
  type ChangedLine,
  type CompareOptions,
  type Comparison,
  type Piece,
  sameLines,
  splitLines,
  type TimedOut,
  unifiedDiff,
} from "../../lib/text/compare";
import { countCharacters, countWords } from "../../lib/text/count";

/** No share link: the only inputs worth sharing are the texts, and they stay on the device. */
export const STATE_KEYS = {} as const;

/** The download's file name, and the names its header gives the two texts. */
export const DIFF_FILE = "text-compare.diff";
const DIFF_NAMES = { old: "original.txt", new: "changed.txt" } as const;

/** Unchanged lines kept either side of a change before the rest of a stretch is folded. */
export const KEEP = 3;
/** A fold hides at least this many lines: a button that saves one or two lines is noise. */
export const MIN_FOLD = 4;

export type View = "side" | "inline";

export const defaultOptions = (): CompareOptions => ({ ignoreCase: false, ignoreSpaces: false });

/** One side of a line: its number in its own text, its text and, when paired, its marked words. */
export interface Cell {
  readonly line: number;
  readonly text: string;
  readonly pieces: readonly Piece[] | null;
}

/** A folded stretch of unchanged lines: `block` is its index in the comparison's blocks. */
interface FoldRow {
  readonly kind: "fold";
  readonly block: number;
  readonly count: number;
}

export type SideRow =
  | { readonly kind: "same"; readonly left: Cell; readonly right: Cell }
  | { readonly kind: "change"; readonly left: Cell | null; readonly right: Cell | null }
  | FoldRow;

export type InlineRow =
  | { readonly kind: "same"; readonly old: number; readonly new: number; readonly text: string }
  | { readonly kind: "removed"; readonly cell: Cell }
  | { readonly kind: "added"; readonly cell: Cell }
  | FoldRow;

const cell = ({ line, text, pieces }: ChangedLine): Cell => ({ line, text, pieces });

/**
 * The lines of an unchanged stretch that stay visible: `KEEP` lines next to each change, the
 * rest folded unless the reader opened it. The first stretch keeps only its end and the last
 * only its start.
 */
function visible(
  count: number,
  index: number,
  last: number,
  open: ReadonlySet<number>,
): { head: number; tail: number; hidden: number } {
  const head = index === 0 ? 0 : KEEP;
  const tail = index === last ? 0 : KEEP;
  const hidden = count - head - tail;
  if (open.has(index) || hidden < MIN_FOLD) return { head: count, tail: 0, hidden: 0 };
  return { head, tail, hidden };
}

export function sideRows(comparison: Comparison, open: ReadonlySet<number>): SideRow[] {
  const rows: SideRow[] = [];
  const last = comparison.blocks.length - 1;
  comparison.blocks.forEach((block, index) => {
    if (block.kind === "change") {
      const pairs = Math.max(block.removed.length, block.added.length);
      for (let i = 0; i < pairs; i += 1) {
        const left = block.removed[i];
        const right = block.added[i];
        rows.push({
          kind: "change",
          left: left ? cell(left) : null,
          right: right ? cell(right) : null,
        });
      }
      return;
    }
    const same = (i: number): SideRow => ({
      kind: "same",
      left: { line: block.oldStart + i, text: block.oldLines[i] as string, pieces: null },
      right: { line: block.newStart + i, text: block.newLines[i] as string, pieces: null },
    });
    const { head, tail, hidden } = visible(block.oldLines.length, index, last, open);
    for (let i = 0; i < head; i += 1) rows.push(same(i));
    if (hidden > 0) rows.push({ kind: "fold", block: index, count: hidden });
    for (let i = head + hidden; i < head + hidden + tail; i += 1) rows.push(same(i));
  });
  return rows;
}

/** Removed lines before added lines; unchanged lines show the changed text's version. */
export function inlineRows(comparison: Comparison, open: ReadonlySet<number>): InlineRow[] {
  const rows: InlineRow[] = [];
  const last = comparison.blocks.length - 1;
  comparison.blocks.forEach((block, index) => {
    if (block.kind === "change") {
      for (const line of block.removed) rows.push({ kind: "removed", cell: cell(line) });
      for (const line of block.added) rows.push({ kind: "added", cell: cell(line) });
      return;
    }
    const same = (i: number): InlineRow => ({
      kind: "same",
      old: block.oldStart + i,
      new: block.newStart + i,
      text: block.newLines[i] as string,
    });
    const { head, tail, hidden } = visible(block.oldLines.length, index, last, open);
    for (let i = 0; i < head; i += 1) rows.push(same(i));
    if (hidden > 0) rows.push({ kind: "fold", block: index, count: hidden });
    for (let i = head + hidden; i < head + hidden + tail; i += 1) rows.push(same(i));
  });
  return rows;
}

const numbers = (locale: Locale) => new Intl.NumberFormat(locale, { numberingSystem: "latn" });

/** "1 word", "2 words": the key's `.one` or `.other` form with the number filled in. */
export function counted(key: string, count: number, locale: Locale): string {
  const rule = new Intl.PluralRules(locale).select(count) === "one" ? "one" : "other";
  return t(`${key}.${rule}` as UiKey, { count: numbers(locale).format(count) }, locale);
}

/** The counts under a text: its words, characters as a reader sees them, and lines. */
export function textMeta(text: string, locale: Locale): string {
  return t(
    "tx.meta",
    {
      words: counted("tx.word", countWords(text), locale),
      characters: counted("tx.character", countCharacters(text).all, locale),
      lines: counted("tx.line", splitLines(text).length, locale),
    },
    locale,
  );
}

/** The three line counts as the results show them. */
export function countsView(
  comparison: Comparison,
  locale: Locale,
): { removed: string; added: string; unchanged: string } {
  const format = numbers(locale);
  return {
    removed: format.format(comparison.removed),
    added: format.format(comparison.added),
    unchanged: format.format(comparison.unchanged),
  };
}

/**
 * The sentence above the differences: what to do while a box is empty, that the texts are
 * identical (and what the options hid), the time limit, or how many lines changed.
 */
export function statusText(
  result: Comparison | TimedOut | null,
  texts: { readonly original: string; readonly changed: string },
  options: CompareOptions,
  locale: Locale,
): string {
  if (result === null) {
    if (texts.original !== "" && texts.changed === "") return t("tx.needChanged", {}, locale);
    if (texts.original === "" && texts.changed !== "") return t("tx.needOriginal", {}, locale);
    return t("tx.empty", {}, locale);
  }
  if (result.status === "timeout") return t("tx.timeout", {}, locale);
  if (!result.identical) {
    return t(
      "tx.summary",
      {
        removed: counted("tx.summary.line", result.removed, locale),
        added: counted("tx.summary.line", result.added, locale),
        unchanged: counted("tx.summary.line", result.unchanged, locale),
      },
      locale,
    );
  }
  if (result.exact) return t("tx.identical", {}, locale);
  // Name only what the texts differ in: with both options on, the case alone may differ.
  const only = (ignoreCase: boolean) =>
    sameLines(texts.original, texts.changed, { ignoreCase, ignoreSpaces: !ignoreCase });
  const key: UiKey =
    options.ignoreCase && only(true)
      ? "tx.identical.case"
      : options.ignoreSpaces && only(false)
        ? "tx.identical.spaces"
        : "tx.identical.both";
  return t(key, {}, locale);
}

/** The differences in unified diff format, or null when there are none to copy or save. */
export function diffText(result: Comparison | TimedOut | null): string | null {
  if (result === null || result.status !== "done" || result.identical) return null;
  return unifiedDiff(result, DIFF_NAMES);
}
