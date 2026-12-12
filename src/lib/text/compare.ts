// Compares two texts line by line, then word by word inside each changed line. The line diff is
// Myers' O(ND) algorithm (the `diff` package's diffArrays): the fewest lines removed and added
// that turn the original into the changed text. Line endings never count: CR LF, CR and LF all
// end a line, and a final line break adds no empty line.
import { diffArrays } from "diff";

export interface CompareOptions {
  /** "Cat" and "cat" count as the same. */
  readonly ignoreCase: boolean;
  /** Spaces and tabs at the start and end of a line are ignored and a run of them inside counts as one. */
  readonly ignoreSpaces: boolean;
}

/** A run of a changed line: `changed` marks the words removed (original) or added (changed). */
export interface Piece {
  readonly text: string;
  readonly changed: boolean;
}

/** One line of a change; `pieces` only when it was paired with a line on the other side. */
export interface ChangedLine {
  /** The line's number in its own text, from 1. */
  readonly line: number;
  readonly text: string;
  readonly pieces: readonly Piece[] | null;
}

/** Lines that match, with each side's text: under an ignore option the two may differ. */
interface SameBlock {
  readonly kind: "same";
  readonly oldStart: number;
  readonly newStart: number;
  readonly oldLines: readonly string[];
  readonly newLines: readonly string[];
}

/** Removed lines then added lines; the first lines of each side are paired in order. */
interface ChangeBlock {
  readonly kind: "change";
  /** The line the change starts at in each text (where an insertion or deletion would go). */
  readonly oldStart: number;
  readonly newStart: number;
  readonly removed: readonly ChangedLine[];
  readonly added: readonly ChangedLine[];
}

type Block = SameBlock | ChangeBlock;

export interface Comparison {
  readonly status: "done";
  readonly blocks: readonly Block[];
  readonly removed: number;
  readonly added: number;
  readonly unchanged: number;
  /** No line removed or added under the options. */
  readonly identical: boolean;
  /** The texts are the same character for character, line endings aside. */
  readonly exact: boolean;
}

/** The line diff ran past its time limit: the texts are too long and too different. */
export interface TimedOut {
  readonly status: "timeout";
}

/**
 * How long the line diff may run. Myers' algorithm takes time in proportion to the length times
 * the number of differences, so two long, entirely different texts are the slow case: the limit
 * keeps the page responsive, and the page asks for smaller parts instead.
 */
const LINE_TIMEOUT_MS = 2000;
/** A paired line's word diff gives up sooner: the whole line is then marked instead. */
const WORD_TIMEOUT_MS = 100;

const LINE_BREAK = /\r\n|\r|\n/u;
/** Words (letters, marks, digits, underscores), runs of whitespace, or one other character. */
const TOKEN = /[\p{L}\p{M}\p{N}_]+|\s+|[^\p{L}\p{M}\p{N}_\s]/gu;
const SPACES = /^\s+$/u;
/** What Ignore extra spaces folds: spaces and tabs only, as in the line keys. */
const FOLDED = /^[ \t]+$/u;

/** The lines of a text: none for an empty text, and a final line break adds no empty line. */
export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(LINE_BREAK);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** The form two lines are compared in under the options. */
export function lineKey(line: string, options: CompareOptions): string {
  // Only spaces and tabs: trim() would also strip a non-breaking space and other separators.
  let key = options.ignoreSpaces ? line.replace(/[ \t]+/gu, " ").replace(/^ | $/gu, "") : line;
  if (options.ignoreCase) key = key.toLowerCase();
  return key;
}

/** Whether two texts have the same lines under the options. */
export function sameLines(original: string, changed: string, options: CompareOptions): boolean {
  const a = splitLines(original);
  const b = splitLines(changed);
  return (
    a.length === b.length &&
    a.every((line, i) => lineKey(line, options) === lineKey(b[i] as string, options))
  );
}

function wordsEqual(left: string, right: string, options: CompareOptions): boolean {
  if (options.ignoreSpaces && FOLDED.test(left) && FOLDED.test(right)) return true;
  return options.ignoreCase ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** Joins neighboring runs of the same kind, and marks a space between two changes as changed. */
function tidy(pieces: Piece[]): Piece[] {
  const marked = pieces.map((piece, i) =>
    !piece.changed &&
    SPACES.test(piece.text) &&
    pieces[i - 1]?.changed === true &&
    pieces[i + 1]?.changed === true
      ? { text: piece.text, changed: true }
      : piece,
  );
  const joined: Piece[] = [];
  for (const piece of marked) {
    const last = joined.at(-1);
    if (last && last.changed === piece.changed) {
      joined[joined.length - 1] = { text: last.text + piece.text, changed: piece.changed };
    } else {
      joined.push(piece);
    }
  }
  return joined;
}

/** The words of two paired lines, each side as runs of kept and changed text. */
export function wordPieces(
  oldLine: string,
  newLine: string,
  options: CompareOptions,
): { old: Piece[]; new: Piece[] } {
  const oldTokens = oldLine.match(TOKEN) ?? [];
  const newTokens = newLine.match(TOKEN) ?? [];
  const changes = diffArrays(oldTokens, newTokens, {
    comparator: (left: string, right: string) => wordsEqual(left, right, options),
    timeout: WORD_TIMEOUT_MS,
  });
  if (changes === undefined) {
    return { old: [{ text: oldLine, changed: true }], new: [{ text: newLine, changed: true }] };
  }
  const oldPieces: Piece[] = [];
  const newPieces: Piece[] = [];
  let o = 0;
  let n = 0;
  for (const change of changes) {
    const count = change.value.length;
    if (change.removed) {
      oldPieces.push({ text: oldTokens.slice(o, o + count).join(""), changed: true });
      o += count;
    } else if (change.added) {
      newPieces.push({ text: newTokens.slice(n, n + count).join(""), changed: true });
      n += count;
    } else {
      oldPieces.push({ text: oldTokens.slice(o, o + count).join(""), changed: false });
      newPieces.push({ text: newTokens.slice(n, n + count).join(""), changed: false });
      o += count;
      n += count;
    }
  }
  return { old: tidy(oldPieces), new: tidy(newPieces) };
}

function changeBlock(
  oldStart: number,
  newStart: number,
  removed: readonly string[],
  added: readonly string[],
  options: CompareOptions,
): ChangeBlock {
  const pairs = Math.min(removed.length, added.length);
  const words = Array.from({ length: pairs }, (_, i) =>
    wordPieces(removed[i] as string, added[i] as string, options),
  );
  return {
    kind: "change",
    oldStart,
    newStart,
    removed: removed.map((text, i) => ({
      line: oldStart + i,
      text,
      pieces: words[i]?.old ?? null,
    })),
    added: added.map((text, i) => ({ line: newStart + i, text, pieces: words[i]?.new ?? null })),
  };
}

export function compareTexts(
  original: string,
  changed: string,
  options: CompareOptions,
): Comparison | TimedOut {
  const oldLines = splitLines(original);
  const newLines = splitLines(changed);
  const oldKeys = oldLines.map((line) => lineKey(line, options));
  const newKeys = newLines.map((line) => lineKey(line, options));
  const changes = diffArrays(oldKeys, newKeys, { timeout: LINE_TIMEOUT_MS });
  if (changes === undefined) return { status: "timeout" };

  const blocks: Block[] = [];
  let o = 0;
  let n = 0;
  let removed: string[] = [];
  let added: string[] = [];
  let changeOld = 0;
  let changeNew = 0;
  const flush = () => {
    if (removed.length === 0 && added.length === 0) return;
    blocks.push(changeBlock(changeOld + 1, changeNew + 1, removed, added, options));
    removed = [];
    added = [];
  };
  for (const change of changes) {
    const count = change.value.length;
    if (change.removed || change.added) {
      if (removed.length === 0 && added.length === 0) {
        changeOld = o;
        changeNew = n;
      }
      if (change.removed) {
        // A loop, not push(...lines): a spread of 100,000+ lines overflows the call stack.
        for (const line of oldLines.slice(o, o + count)) removed.push(line);
        o += count;
      } else {
        for (const line of newLines.slice(n, n + count)) added.push(line);
        n += count;
      }
      continue;
    }
    flush();
    blocks.push({
      kind: "same",
      oldStart: o + 1,
      newStart: n + 1,
      oldLines: oldLines.slice(o, o + count),
      newLines: newLines.slice(n, n + count),
    });
    o += count;
    n += count;
  }
  flush();

  let removedCount = 0;
  let addedCount = 0;
  let unchanged = 0;
  for (const block of blocks) {
    if (block.kind === "same") unchanged += block.oldLines.length;
    else {
      removedCount += block.removed.length;
      addedCount += block.added.length;
    }
  }
  return {
    status: "done",
    blocks,
    removed: removedCount,
    added: addedCount,
    unchanged,
    identical: removedCount === 0 && addedCount === 0,
    exact: oldLines.length === newLines.length && oldLines.every((line, i) => line === newLines[i]),
  };
}

/** Lines of context around each change in a unified diff, as `diff -u` writes by default. */
const CONTEXT = 3;

/** A hunk header's range: "start,count", "start" for one line, the line before for none. */
function range(start: number, count: number): string {
  if (count === 1) return String(start);
  return `${count === 0 ? start - 1 : start},${count}`;
}

/**
 * The differences in unified diff format, as `diff -u` writes them: hunks with up to three lines
 * of context, joined when fewer than seven unchanged lines lie between two changes. Both texts
 * are treated as ending with a line break. Context lines come from the original. Empty when the
 * texts are identical under the options.
 */
export function unifiedDiff(
  comparison: Comparison,
  names: { readonly old: string; readonly new: string },
): string {
  if (comparison.identical) return "";
  interface Line {
    readonly mark: " " | "-" | "+";
    readonly text: string;
    readonly old: number;
    readonly new: number;
  }
  // Every line in order, with the old and new line numbers it sits at.
  const lines: Line[] = [];
  for (const block of comparison.blocks) {
    if (block.kind === "same") {
      block.oldLines.forEach((text, i) => {
        lines.push({ mark: " ", text, old: block.oldStart + i, new: block.newStart + i });
      });
    } else {
      for (const { text, line } of block.removed) {
        lines.push({ mark: "-", text, old: line, new: block.newStart });
      }
      for (const { text, line } of block.added) {
        lines.push({ mark: "+", text, old: block.oldStart + block.removed.length, new: line });
      }
    }
  }
  // Each changed line keeps CONTEXT lines either side; overlapping or touching spans join.
  const spans: [number, number][] = [];
  lines.forEach((line, i) => {
    if (line.mark === " ") return;
    const from = Math.max(0, i - CONTEXT);
    const to = Math.min(lines.length - 1, i + CONTEXT);
    const last = spans.at(-1);
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else spans.push([from, to]);
  });
  const out = [`--- ${names.old}`, `+++ ${names.new}`];
  for (const [from, to] of spans) {
    const hunk = lines.slice(from, to + 1);
    const first = hunk[0] as Line;
    const oldCount = hunk.filter((line) => line.mark !== "+").length;
    const newCount = hunk.filter((line) => line.mark !== "-").length;
    out.push(`@@ -${range(first.old, oldCount)} +${range(first.new, newCount)} @@`);
    for (const line of hunk) out.push(`${line.mark}${line.text}`);
  }
  return `${out.join("\n")}\n`;
}
