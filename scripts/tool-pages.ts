// One route per tool: every src/tools/<id>/Page.astro is injected at /[...slug] and builds that
// tool's pages in each of its locales (toolPaths() in src/pages/_site-paths.ts). Astro bundles the
// styles of every component a route imports, rendered or not, into that route's pages, so a single
// route that imported every island would give each tool page the styles of all of them. Each page
// here imports one island and loads only its styles. The routes share one pattern and never one
// path: each builds only its own tool's paths.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

/** The tool folders under `toolsDir` that hold a Page.astro, sorted. */
export function toolPageIds(toolsDir: string): string[] {
  return readdirSync(toolsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(toolsDir, entry.name, "Page.astro")))
    .map((entry) => entry.name)
    .toSorted();
}

export function toolPagesIntegration(): AstroIntegration {
  return {
    name: "avelqor:tool-pages",
    hooks: {
      "astro:config:setup": ({ config, injectRoute }) => {
        const toolsDir = fileURLToPath(new URL("tools/", config.srcDir));
        for (const id of toolPageIds(toolsDir)) {
          injectRoute({
            pattern: "/[...slug]",
            entrypoint: new URL(`tools/${id}/Page.astro`, config.srcDir),
          });
        }
      },
    },
  };
}
