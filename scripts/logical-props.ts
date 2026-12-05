// Logical-properties lint: rejects physical layout properties in the CSS of
// src/**/*.css and the <style> blocks of src/**/*.astro and src/**/*.svelte, so right-to-left pages
// mirror without per-component overrides. Usage: `pnpm lint:logical` (exit 1 on any finding).
//
// What counts as physical: margin-, padding-, border- and inset sides (left, right, top, bottom),
// the four corner radii, width/height and their min/max forms, and the values left/right of
// float, clear and text-align. Media and container query conditions such as `(min-width: 48rem)`
// are not declarations and are not checked.
//
// Exceptions are scoped to one file and one property, each with a reason, in ALLOWED below
// (chart and SVG geometry, third-party code). There is no inline opt-out comment.
import { globSync, readFileSync } from "node:fs";

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly property: string;
  readonly value: string;
  readonly logical: string;
}

interface Allowed {
  readonly file: string;
  readonly property: string;
  readonly reason: string;
}

/** Documented exceptions; keep each as narrow as possible. */
export const ALLOWED: readonly Allowed[] = [];

const SIDES: Readonly<Record<string, string>> = {
  left: "inline-start",
  right: "inline-end",
  top: "block-start",
  bottom: "block-end",
};

const SIZES: Readonly<Record<string, string>> = {
  width: "inline-size",
  height: "block-size",
  "min-width": "min-inline-size",
  "max-width": "max-inline-size",
  "min-height": "min-block-size",
  "max-height": "max-block-size",
};

const CORNERS: Readonly<Record<string, string>> = {
  "top-left": "start-start",
  "top-right": "start-end",
  "bottom-left": "end-start",
  "bottom-right": "end-end",
};

/** The logical replacement for a physical declaration, or null when it is already fine. */
export function logicalFor(property: string, value: string): string | null {
  const name = property.toLowerCase();
  const val = value.trim().toLowerCase();
  if (SIZES[name]) return SIZES[name];
  if (SIDES[name]) return `inset-${SIDES[name]}`;
  const box = /^(margin|padding)-(left|right|top|bottom)$/.exec(name);
  if (box?.[1] && box[2]) return `${box[1]}-${SIDES[box[2]]}`;
  const border = /^border-(left|right|top|bottom)(-(?:width|style|color))?$/.exec(name);
  if (border?.[1]) return `border-${SIDES[border[1]]}${border[2] ?? ""}`;
  const corner = /^border-(top-left|top-right|bottom-left|bottom-right)-radius$/.exec(name);
  if (corner?.[1]) return `border-${CORNERS[corner[1]]}-radius`;
  if (["float", "clear", "text-align"].includes(name) && /^(left|right)\b/.test(val)) {
    return `${name}: ${val.startsWith("left") ? "start" : "end"}`;
  }
  return null;
}

/** CSS text with comments blanked out (newlines kept, so line numbers stay right). */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
}

/** The CSS of a file: the whole file for .css, the <style> blocks otherwise, at their offsets. */
export function cssOf(file: string, source: string): string {
  if (file.endsWith(".css")) return source;
  // Keep everything outside <style> as blank lines, so line numbers match the source file.
  let css = "";
  let last = 0;
  for (const match of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) {
    const start = (match.index ?? 0) + match[0].indexOf(">") + 1;
    css += source.slice(last, start).replace(/[^\n]/g, " ");
    css += match[1] ?? "";
    last = start + (match[1]?.length ?? 0);
  }
  return css + source.slice(last).replace(/[^\n]/g, " ");
}

/** Physical declarations in one file's CSS. */
export function lint(file: string, source: string, allowed = ALLOWED): Finding[] {
  const css = stripComments(cssOf(file, source));
  const findings: Finding[] = [];
  // A declaration starts after `{`, `;` or the start of the block and ends at `;` or `}`. Selectors
  // with pseudo-classes (`a:hover {`) also match `name:`, but their names are never physical.
  for (const match of css.matchAll(/(?<=[{;]\s*)(-?[a-zA-Z][\w-]*)\s*:\s*([^;{}]*)(?=[;}])/g)) {
    const [, property = "", value = ""] = match;
    const logical = logicalFor(property, value);
    if (logical === null) continue;
    if (allowed.some((entry) => entry.file === file && entry.property === property)) continue;
    const line = css.slice(0, match.index).split("\n").length;
    findings.push({ file, line, property, value: value.trim(), logical });
  }
  return findings;
}

export function lintFiles(files: readonly string[], allowed = ALLOWED): Finding[] {
  return files.flatMap((file) => lint(file, readFileSync(file, "utf8"), allowed));
}

export function sourceFiles(): string[] {
  return globSync(["src/**/*.css", "src/**/*.astro", "src/**/*.svelte"])
    .map((file) => file.replaceAll("\\", "/"))
    .sort();
}

if (import.meta.main) {
  const findings = lintFiles(sourceFiles());
  for (const f of findings) {
    console.error(`${f.file}:${f.line}  ${f.property}: ${f.value}  → use ${f.logical}`);
  }
  if (findings.length > 0) {
    console.error(
      `\n${findings.length} physical layout declaration(s). See scripts/logical-props.ts.`,
    );
    process.exit(1);
  }
  console.log("Logical properties: no physical layout declarations in src/.");
}
