// Node runs this file directly via type stripping: use only erasable TypeScript syntax
// (no enums, namespaces or parameter properties) and `import type` for types.
import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Locale } from "../src/i18n/config.ts";
import { i18nConfig } from "../src/i18n/config.ts";
import { PLACEHOLDER, PLACEHOLDER_PATH, UNCLOSED } from "../src/lib/content/placeholders.ts";

// Content lint (US English). Frontmatter shape is validated by
// the collection schemas at build time; this checks what a schema can't see.
// Usage: `node scripts/content-lint.ts` scans src/content/ and the values of the UI strings
// (src/i18n/ui.en.json, the server-only, deferred and per-tool ones beside it, and each Arabic
// `ui*.ar.json` that exists); `… <file>…` lints the given files.
// Arabic: `ar.md` and the Arabic UI files also get the leftover-English rule (Latin-script
// words outside URLs, placeholders, code and the author's name, unless allowlisted in
// docs/i18n/ar-allowlist.txt) and the Arabic banned phrases (docs/i18n/ar-banned-phrases.txt).

const CONTENT_ROOT = "src/content";
const UI_STRINGS = "src/i18n/ui.en.json";
/** Every English UI dictionary: shared, server-only and deferred. */
export const UI_STRING_FILES = [
  UI_STRINGS,
  "src/i18n/ui.server.en.json",
  "src/i18n/ui.deferred.en.json",
  "src/i18n/ui.margin.en.json",
  "src/i18n/ui.inflation.en.json",
  "src/i18n/ui.breakeven.en.json",
  "src/i18n/ui.roi.en.json",
  "src/i18n/ui.vat.en.json",
  "src/i18n/ui.timecard.en.json",
  "src/i18n/ui.overtime.en.json",
  "src/i18n/ui.dividend.en.json",
  "src/i18n/ui.barcode.en.json",
  "src/i18n/ui.age.en.json",
  "src/i18n/ui.daysbetween.en.json",
  "src/i18n/ui.daysfromtoday.en.json",
  "src/i18n/ui.wordcounter.en.json",
  "src/i18n/ui.textcompare.en.json",
  "src/i18n/ui.numberwords.en.json",
  "src/i18n/ui.grade.en.json",
  "src/i18n/ui.gpa.en.json",
  "src/i18n/ui.average.en.json",
  "src/i18n/ui.takehome.en.json",
  "src/i18n/ui.takehome-au.en.json",
] as const;
/** The Arabic UI dictionaries that exist (`ui*.ar.json`, src/i18n/index.ts); none yet. */
export const arUiStringFiles = (dir = "src/i18n"): string[] =>
  globSync("ui*.ar.json", { cwd: dir })
    .map((name) => `${dir}/${name}`)
    .sort();
const AR_ALLOWLIST = "docs/i18n/ar-allowlist.txt";
const AR_BANNED = "docs/i18n/ar-banned-phrases.txt";
const COLLECTIONS: readonly string[] = ["tools", "categories", "pages", "articles"];
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface Issue {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly rule:
    | "banned-phrase"
    | "author-name"
    | "placeholder"
    | "layout"
    | "spelling"
    | "faq-overlap"
    | "tool-page"
    | "leftover-english";
  readonly message: string;
}

// Case-insensitive, straight or curly apostrophes, common inflections.
const BANNED: readonly { readonly phrase: string; readonly pattern: RegExp }[] = [
  { phrase: "In today's fast-paced world", pattern: /\bin today['’]s fast[- ]paced world\b/giu },
  { phrase: "Unlock the power of", pattern: /\bunlock(?:s|ed|ing)? the power of\b/giu },
  { phrase: "Seamlessly", pattern: /\bseamlessly\b/giu },
  { phrase: "Elevate", pattern: /\belevat(?:e|es|ed|ing)\b/giu },
  { phrase: "Look no further", pattern: /\blook no further\b/giu },
  {
    phrase: "Whether you're a … or a …",
    // Within one sentence; may span a soft line break.
    pattern: /\bwhether you(?:['’]re| are) an?\b[^.!?]*?\bor an?\b/giu,
  },
  { phrase: "Revolutionize", pattern: /\brevolutioni[sz](?:e|es|ed|ing)\b/giu },
  { phrase: "Game-changer", pattern: /\bgame[- ]chang(?:er|ers|ing)\b/giu },
  { phrase: "Effortlessly", pattern: /\beffortlessly\b/giu },
];

// User-facing copy is US English: common British forms, case-insensitive.
// Not matched on purpose: "analyses" (also the plural of analysis), "cancellation" (US too),
// "license" (US noun and verb), "emphasis"/"analysis" (nouns).
const ISE_STEMS =
  "organ|recogn|real|custom|optim|minim|maxim|priorit|summar|apolog|author|final|initial|" +
  "normal|personal|standard|util|visual|categor|memor|special|capital|critic|central|synchron|" +
  "sanit|serial|local|character|familiar|stabil|legal|monet|digital|item|random|emphas|anonym|" +
  "neutral|modern|global|harmon|sympath|penal";
const BRITISH: readonly { readonly us: string; readonly pattern: RegExp }[] = [
  { us: "color", pattern: /\bcolour\w*/giu },
  { us: "favor", pattern: /\bfavour\w*/giu },
  { us: "behavior", pattern: /\bbehaviour\w*/giu },
  { us: "license", pattern: /\blicences?\b/giu },
  {
    us: "-ize",
    pattern: new RegExp(`\\b(?:${ISE_STEMS})is(?:e|es|ed|ing|ation|ations|er|ers)\\b`, "giu"),
  },
  { us: "analyze", pattern: /\banalys(?:e|ed|ing)\b/giu },
  { us: "center", pattern: /\bcentre(?:s|d)?\b/giu },
  { us: "catalog", pattern: /\bcatalogue\w*/giu },
  { us: "gray", pattern: /\bgrey\w*/giu },
  { us: "canceled", pattern: /\bcancell(?:ed|ing)\b/giu },
];

/** An http(s) address up to whitespace or a closing bracket, quote or angle bracket. */
const URL_PATTERN = /https?:\/\/[^\s)\]>"']+/gu;

// Any spelling of the name (ASCII-folded, other case, dotless ı, decomposed
// diacritics) must be exactly this string. İ and ı have no simple case folding, so the
// pattern lists them explicitly. The earlier spelling "Süleyman" is matched too, so it is
// flagged wherever it is left.
const NAME = "Suliaman İbrahim";
const NAME_VARIANT = /s(?:ul(?:i̇?|ı|İ)aman|(?:ü?|ü)leyman)\s+(?:i̇?|ı|İ)brah(?:i̇?|ı|İ)m/giu;

function position(text: string, index: number): { line: number; column: number } {
  const before = text.slice(0, index);
  const line = before.split("\n").length;
  return { line, column: index - before.lastIndexOf("\n") };
}

export function lintText(text: string, file: string): Issue[] {
  const found: { index: number; rule: Issue["rule"]; message: string }[] = [];

  for (const { phrase, pattern } of BANNED) {
    for (const match of text.matchAll(pattern)) {
      found.push({
        index: match.index,
        rule: "banned-phrase",
        message: `banned phrase "${phrase}"`,
      });
    }
  }

  // A web address is not copy: an official URL such as the Open Government Licence's keeps its
  // spelling.
  const urls = [...text.matchAll(URL_PATTERN)].map((match) => [
    match.index,
    match.index + match[0].length,
  ]);
  const inUrl = (index: number) =>
    urls.some(([start = 0, end = 0]) => index >= start && index < end);
  for (const { us, pattern } of BRITISH) {
    for (const match of text.matchAll(pattern)) {
      if (inUrl(match.index)) continue;
      found.push({
        index: match.index,
        rule: "spelling",
        message: `British spelling "${match[0]}": the site is US English (${us})`,
      });
    }
  }

  for (const match of text.matchAll(NAME_VARIANT)) {
    if (match[0] !== NAME) {
      found.push({
        index: match.index,
        rule: "author-name",
        message: `write the name exactly "${NAME}", found "${match[0]}"`,
      });
    }
  }

  // Results are filled in at build time, so a placeholder is a bare path into the result
  // or the example inputs (grammar in src/lib/content/placeholders.ts), never a typed number.
  for (const match of text.matchAll(PLACEHOLDER)) {
    const inner = match[1] ?? "";
    if (/\d/u.test(inner)) {
      found.push({
        index: match.index,
        rule: "placeholder",
        message: `hand-typed number in placeholder "${match[0]}"; results are computed at build time`,
      });
    } else if (!PLACEHOLDER_PATH.test(inner)) {
      found.push({
        index: match.index,
        rule: "placeholder",
        message: `placeholder "${match[0]}" must be {{result.<path>}} or {{example.<path>}}`,
      });
    }
  }

  for (const match of text.matchAll(UNCLOSED)) {
    found.push({ index: match.index, rule: "placeholder", message: "unclosed placeholder" });
  }

  return found
    .sort((a, b) => a.index - b.index)
    .map(({ index, rule, message }) => ({ file, ...position(text, index), rule, message }));
}

// `relPath` is relative to the content root, with "/" separators.
export function lintLayout(relPath: string, file: string): Issue[] {
  const issue = (message: string): Issue[] => [
    { file, line: 1, column: 1, rule: "layout", message },
  ];
  const parts = relPath.split("/");
  const [collection = "", id = "", name = ""] = parts;

  if (parts.length !== 3 || !COLLECTIONS.includes(collection)) {
    return issue(`expected <${COLLECTIONS.join("|")}>/<id>/<locale>.md`);
  }
  if (!ID.test(id)) {
    return issue(`id folder "${id}" must be kebab-case`);
  }
  const locale = name.endsWith(".md") ? name.slice(0, -3) : "";
  if (!i18nConfig.locales.includes(locale as Locale)) {
    return issue(
      `file name must be <locale>.md with locale one of ${i18nConfig.locales.join(", ")}`,
    );
  }
  return [];
}

// --- Arabic -----------------------------------------------------------------------

/** Lines of a list file: trimmed, without blank lines and `#` comments. */
function listFile(path: string): string[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

export interface ArabicLists {
  /** Latin-script words or phrases allowed in Arabic copy: the brand and currency codes. */
  readonly allowed: readonly string[];
  /** Arabic phrases the copy must not use (the translation reviewer's list; empty for now). */
  readonly banned: readonly string[];
}

export const arabicLists = (): ArabicLists => ({
  allowed: listFile(AR_ALLOWLIST),
  banned: listFile(AR_BANNED),
});

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Text that is not copy, replaced by spaces of the same length so positions stay right. */
const blank = (text: string, pattern: RegExp) =>
  text.replace(pattern, (match) => match.replace(/[^\n]/g, " "));
const LATIN_WORD = /\p{Script=Latin}+(?:['’-]\p{Script=Latin}+)*/gu;

/**
 * The Arabic rules: the Arabic banned phrases, and leftover English (a Latin-script word outside
 * URLs, `{{placeholders}}` and `{params}`, code, link targets, tags and the author's name, unless
 * allowlisted). `text` is copy only: callers blank frontmatter keys and machine values first.
 */
export function lintArabicText(text: string, file: string, lists = arabicLists()): Issue[] {
  const found: { index: number; rule: Issue["rule"]; message: string }[] = [];
  for (const phrase of lists.banned) {
    for (const match of text.matchAll(new RegExp(escapeRegExp(phrase), "gu"))) {
      found.push({
        index: match.index,
        rule: "banned-phrase",
        message: `banned phrase "${phrase}"`,
      });
    }
  }
  const notCopy = [
    /```[\s\S]*?```/g,
    /`[^`\n]*`/g,
    /\]\([^)\s]*\)/g,
    /<[^>\n]+>/g,
    URL_PATTERN,
    /\{\{[^}]*\}\}/g,
    /\{\w+\}/g,
    new RegExp(escapeRegExp(NAME), "gu"),
    ...lists.allowed
      .toSorted((a, b) => b.length - a.length)
      .map(
        (entry) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(entry)}(?![\\p{L}\\p{N}])`, "gu"),
      ),
  ];
  const copy = notCopy.reduce(blank, text);
  for (const match of copy.matchAll(LATIN_WORD)) {
    found.push({
      index: match.index,
      rule: "leftover-english",
      message: `Latin-script word "${match[0]}" in Arabic copy: translate it, or allowlist it in ${AR_ALLOWLIST}`,
    });
  }
  return found
    .sort((a, b) => a.index - b.index)
    .map(({ index, rule, message }) => ({ file, ...position(text, index), rule, message }));
}

/**
 * The copy of a Markdown page: its frontmatter keys and machine values (the `example:` inputs the
 * tool's logic reads, `updated:` and the other dates) blanked, positions unchanged.
 */
export function markdownCopy(text: string): string {
  const head = /^---\r?\n[\s\S]*?\r?\n---/.exec(text)?.[0] ?? "";
  let machine = false;
  const lines = head.split("\n").map((line) => {
    if (/^\S/.test(line)) machine = /^(?:example|updated|published|draft|---)\b/.test(line);
    if (machine || /^\s*#/.test(line)) return line.replace(/[^\r]/g, " ");
    return line.replace(/^(\s*(?:-\s+)?)[A-Za-z]\w*:/, (key) => key.replace(/\S/g, " "));
  });
  return lines.join("\n") + text.slice(head.length);
}

/** Locale of a content or UI file from its name: `…/ar.md`, `ui.server.ar.json`. */
const fileLocale = (file: string): string | undefined =>
  /(?:^|[/\\.])([a-z]{2})\.(?:md|json)$/.exec(file)?.[1];

export function lintFiles(paths: readonly string[], lists?: ArabicLists): Issue[] {
  return paths.flatMap((path) => {
    const text = readFileSync(path, "utf8");
    const issues = lintText(text, path);
    if (fileLocale(path) !== "ar") return issues;
    return [...issues, ...lintArabicText(markdownCopy(text), path, lists)].sort(
      (a, b) => a.line - b.line || a.column - b.column,
    );
  });
}

/**
 * The UI strings file: every value is linted as text, keys are code and are skipped. Issues
 * point at the line of the key and name it.
 */
export function lintUiStrings(path = UI_STRINGS, lists?: ArabicLists): Issue[] {
  const text = readFileSync(path, "utf8");
  const strings = JSON.parse(text) as Record<string, string>;
  const arabic = fileLocale(path) === "ar";
  return Object.entries(strings).flatMap(([key, value]) => {
    const at = text.indexOf(`${JSON.stringify(key)}:`);
    const { line } = position(text, Math.max(0, at));
    const issues = [
      ...lintText(value, path),
      ...(arabic ? lintArabicText(value, path, lists) : []),
    ];
    return issues.map((issue) => ({
      ...issue,
      line,
      message: `${key}: ${issue.message}`,
    }));
  });
}

/**
 * The `q:` lines of a tool page's frontmatter FAQ, lowercased, with their line numbers. The value
 * may be double-quoted (with \ escapes), single-quoted ('' for a quote) or plain YAML text.
 */
function faqQuestions(text: string): { question: string; line: number }[] {
  const line =
    /^\s*-?\s*q:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s"'#][^#]*?))\s*(?:#.*)?$/;
  return text.split(/\r?\n/).flatMap((lineText, index) => {
    const match = line.exec(lineText);
    const value =
      match?.[1]?.replace(/\\(.)/g, "$1") ?? match?.[2]?.replaceAll("''", "'") ?? match?.[3];
    return value ? [{ question: value.trim().toLowerCase(), line: index + 1 }] : [];
  });
}

/**
 * No FAQ question appears on two tool pages: a variant page's FAQ is its own, so
 * it never repeats the generator's.
 */
export function lintFaqOverlap(root = CONTENT_ROOT): Issue[] {
  const seen = new Map<string, string>();
  const issues: Issue[] = [];
  const pages = globSync("tools/*/*.md", { cwd: root })
    .map((path) => path.replaceAll("\\", "/"))
    .sort();
  for (const relPath of pages) {
    const file = `${root}/${relPath}`;
    for (const { question, line } of faqQuestions(readFileSync(file, "utf8"))) {
      const first = seen.get(question);
      if (first === undefined) seen.set(question, file);
      else if (first !== file)
        issues.push({
          file,
          line,
          column: 1,
          rule: "faq-overlap",
          message: `FAQ question also on ${first}`,
        });
    }
  }
  return issues;
}

/** The value of a top-level frontmatter key written as a quoted or plain one-line scalar. */
function frontmatterScalar(text: string, key: string): string | undefined {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const line = new RegExp(
    `^${key}:[ \\t]*(?:"((?:[^"\\\\]|\\\\.)*)"|'((?:[^']|'')*)'|(.*?))[ \\t]*$`,
    "m",
  );
  const match = line.exec(head);
  return match?.[1]?.replace(/\\(.)/g, "$1") ?? match?.[2]?.replaceAll("''", "'") ?? match?.[3];
}

// Whole words, combining marks (Arabic vowel signs) included. A word with a prefix is another word:
// Arabic attaches the article and some prepositions (الـ, بـ, لـ, …) to the word, so "الحاسبة" or
// "بالحاسبة" does not match a primaryKeyword word "حاسبة": the directAnswer has to use the
// keyword's own form.
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** A finance page's sources heading per locale. */
const SOURCES_HEADING: Readonly<Record<string, string>> = { en: "Sources", ar: "المصادر" };
/** How an FAQ question ends per locale: the Arabic question mark in Arabic. */
const QUESTION_MARK: Readonly<Record<string, string>> = { en: "?", ar: "؟" };

/**
 * Tool page rules. `category` is the tool's category read from its tool.ts text,
 * or undefined when unknown; `locale` the page's, from its file name.
 * - Every FAQ question ends with "?" (`en.md`) or "؟" (`ar.md`).
 * - Every word of primaryKeyword appears in directAnswer as a whole word.
 * - A finance tool has a "## Sources" section ("## المصادر" in Arabic) with an https link.
 */
export function lintToolPage(
  text: string,
  file: string,
  category?: string,
  locale = "en",
): Issue[] {
  const issues: Issue[] = [];
  const add = (line: number, message: string) =>
    issues.push({ file, line, column: 1, rule: "tool-page", message });
  const mark = QUESTION_MARK[locale] ?? "?";

  text.split(/\r?\n/).forEach((lineText, index) => {
    const question = faqQuestions(lineText)[0]?.question;
    if (question !== undefined && !question.endsWith(mark))
      add(index + 1, `FAQ question must end with "${mark}": "${question}"`);
  });

  const keyword = frontmatterScalar(text, "primaryKeyword") ?? "";
  const answer = new Set(words(frontmatterScalar(text, "directAnswer") ?? ""));
  const missing = [...new Set(words(keyword))].filter((word) => !answer.has(word));
  if (missing.length > 0)
    add(
      1,
      `directAnswer must contain every word of primaryKeyword "${keyword}"; missing: ${missing.join(", ")}`,
    );

  if (category === "finance") {
    const heading = SOURCES_HEADING[locale] ?? "Sources";
    const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");
    const section = new RegExp(
      `^## ${heading}[ \\t]*\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`,
      "m",
    );
    const sources = section.exec(body)?.[1];
    if (sources === undefined) add(1, `finance tool needs a ## ${heading} section`);
    else if (!/https:\/\/[^\s)>\]]+/.test(sources))
      add(1, "## Sources needs at least one https link");
  }
  return issues;
}

/**
 * Every tools/<id>/en.md and tools/<id>/ar.md checked by lintToolPage(), the category read from
 * src/tools/<id>/tool.ts.
 */
export function lintToolPages(root = CONTENT_ROOT, toolsRoot = "src/tools"): Issue[] {
  return globSync("tools/*/*.md", { cwd: root })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => /\/(?:en|ar)\.md$/.test(path))
    .sort()
    .flatMap((relPath) => {
      const [, id = "", name = ""] = relPath.split("/");
      const toolFile = `${toolsRoot}/${id}/tool.ts`;
      const category = existsSync(toolFile)
        ? /\bcategory:\s*"([a-z]+)"/.exec(readFileSync(toolFile, "utf8"))?.[1]
        : undefined;
      const file = `${root}/${relPath}`;
      return lintToolPage(readFileSync(file, "utf8"), file, category, name.slice(0, -3));
    });
}

export function lintContentDir(root = CONTENT_ROOT): { files: number; issues: Issue[] } {
  const relPaths = globSync("**/*", { cwd: root })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => statSync(join(root, path)).isFile())
    .sort();
  const issues = relPaths.flatMap((relPath) => {
    const file = `${root}/${relPath}`;
    const layout = lintLayout(relPath, file);
    return relPath.endsWith(".md") ? [...layout, ...lintFiles([file])] : layout;
  });
  return {
    files: relPaths.length,
    issues: [...issues, ...lintFaqOverlap(root), ...lintToolPages(root)],
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const { files, issues } =
    args.length > 0
      ? { files: args.length, issues: lintFiles(args) }
      : (() => {
          const content = lintContentDir();
          const uiFiles = [...UI_STRING_FILES, ...arUiStringFiles()];
          const ui = uiFiles.flatMap((path) => lintUiStrings(path));
          return {
            files: content.files + uiFiles.length,
            issues: [...content.issues, ...ui],
          };
        })();

  for (const { file, line, column, rule, message } of issues) {
    console.error(`${file}:${line}:${column} ${rule} ${message}`);
  }
  if (issues.length > 0) {
    console.error(`content-lint: ${issues.length} issue(s) in ${files} file(s)`);
    process.exitCode = 1;
  } else {
    console.log(`content-lint: ${files} file(s), no issues`);
  }
}
