/// <reference types="node" />
// For the UI-string tests (server-keys.test.ts, tool-strings.test.ts): the client modules an entry
// point reaches through its run-time imports (type-only imports excluded), and the UI keys their
// source asks for. A key counts as asked for when a module spells it out, or builds it from a
// prefix in a template literal or a concatenation (`qr.type.${value}`, "nextStep." + id).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

export const SRC = resolve("src");

export function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const IMPORT =
  /import\s+(?!type\s)(?:[^;'"]*?\sfrom\s+)?["'](\.{1,2}\/[^"']+)["']|import\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)|export\s+(?!type\s)[^;'"]*?\sfrom\s+["'](\.{1,2}\/[^"']+)["']/g;

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.svelte`,
    `${base}.svelte.ts`,
    join(base, "index.ts"),
  ];
  return candidates.find((path) => existsSync(path) && statSync(path).isFile()) ?? null;
}

/**
 * The modules `entries` reach through run-time imports, the entries included, without JSON files
 * and without src/i18n itself (it holds the dictionaries, not callers).
 */
export function importGraph(entries: readonly string[]): string[] {
  const queue = [...entries];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const path = queue.pop() as string;
    if (seen.has(path) || path.endsWith(".json")) continue;
    seen.add(path);
    for (const match of readFileSync(path, "utf8").matchAll(IMPORT)) {
      const target = resolveImport(path, match[1] ?? match[2] ?? match[3] ?? "");
      if (target) queue.push(target);
    }
  }
  return [...seen].filter((path) => !path.includes(`${sep}i18n${sep}`));
}

/** A test for "does any of these modules ask for `key`". */
export function askedBy(paths: readonly string[]): (key: string) => boolean {
  const sources = paths.map((path) => readFileSync(path, "utf8"));
  const prefixes = new Set<string>();
  for (const source of sources) {
    for (const match of source.matchAll(/`([a-zA-Z]+\.[a-zA-Z.]*)\$\{/g))
      prefixes.add(match[1] ?? "");
    for (const match of source.matchAll(/["']([a-zA-Z]+\.[a-zA-Z.]*\.)["']\s*\+/g)) {
      prefixes.add(match[1] ?? "");
    }
  }
  return (key) =>
    sources.some((source) =>
      [`"${key}"`, `'${key}'`, `\`${key}\``].some((q) => source.includes(q)),
    ) || [...prefixes].some((prefix) => key.startsWith(prefix));
}
