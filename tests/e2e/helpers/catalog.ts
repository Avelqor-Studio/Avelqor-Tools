/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// The live tool catalog for specs, read from the sources the registry builds from: each
// `src/tools/<id>/tool.ts` (its `category`, `release` and English slug) and `CURRENT_RELEASE` in
// `src/tools/registry.ts`. Playwright can't import the registry itself (it lists the tools with
// Vite's `import.meta.glob`), so this reads the same literals; `tests/unit/catalog.test.ts` checks
// the result against the registry, so the two can't drift apart.

export interface CatalogTool {
  readonly id: string;
  readonly category: string;
  readonly slug: string;
}

const TOOLS = "src/tools";

function literal(source: string, pattern: RegExp, what: string): string {
  const value = pattern.exec(source)?.[1];
  if (value === undefined) throw new Error(`No literal ${what} found`);
  return value;
}

/** The tools live in this release, by id. */
export function liveCatalog(root = "."): CatalogTool[] {
  const registry = readFileSync(join(root, TOOLS, "registry.ts"), "utf8");
  const current = Number(
    literal(registry, /const CURRENT_RELEASE: Release = (\d+);/, "CURRENT_RELEASE"),
  );
  return readdirSync(join(root, TOOLS), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      let source: string;
      try {
        source = readFileSync(join(root, TOOLS, entry.name, "tool.ts"), "utf8");
      } catch {
        return [];
      }
      const where = `in ${entry.name}/tool.ts`;
      if (Number(literal(source, /^\s*release: (\d+),$/m, `release ${where}`)) > current) return [];
      return [
        {
          id: literal(source, /^\s*id: "([^"]+)",$/m, `id ${where}`),
          category: literal(source, /^\s*category: "([^"]+)",$/m, `category ${where}`),
          slug: literal(source, /^\s*slugs: \{ en: "([^"]+)"/m, `English slug ${where}`),
        },
      ];
    })
    .toSorted((a, b) => a.id.localeCompare(b.id));
}

/** How many live tools a category has (every category when `category` is omitted). */
export function liveCount(category?: string): number {
  return liveCatalog().filter((tool) => category === undefined || tool.category === category)
    .length;
}
