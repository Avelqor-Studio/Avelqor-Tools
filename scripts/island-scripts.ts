// Moves Astro's island prescripts into <head> after the build.
//
// Astro writes its island bootstrap where the first hydrated island renders: the directive script
// (`(self.Astro||(self.Astro={})).load=…`) and the `astro-island` element definition, as classic
// inline scripts. A classic script cannot run until every stylesheet before it has loaded, so the
// HTML parser stopped there, inside the tool section, until the CSS arrived; the browser could
// paint a first frame in that pause, without the rest of the tool and the content below it (the
// late-LCP mode on /exif-remover/, measured with a Chrome trace). Astro has no option for where
// these scripts go. This step moves them, byte for byte and in their order, to <head> right after
// the theme bootstrap, before any stylesheet: there they run at once, and the body
// parses in one pass. Astro's hydrator is unchanged: the island element is defined before any
// island is parsed, as before, and waits for its children (`await-children`) as Astro designed.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";
import { THEME_SCRIPT } from "../src/config/theme.ts";

/** Astro's classic inline prescripts: a client directive, or the `astro-island` definition. */
const isPrescript = (code: string): boolean =>
  code.includes("(self.Astro||(self.Astro={}))") ||
  code.includes("customElements.define(`astro-island`");

/** Attribute-less inline scripts: classic scripts a browser runs as the parser meets them. */
const CLASSIC_INLINE = /<script>([\s\S]*?)<\/script>/g;

const THEME = `<script>${THEME_SCRIPT}</script>`;

/** The page with Astro's prescripts moved from <body> to <head>, after the theme bootstrap. */
export function moveIslandScripts(html: string): string {
  const bodyStart = html.indexOf("<body");
  if (bodyStart < 0) return html;
  const body = html.slice(bodyStart);
  const scripts = [...body.matchAll(CLASSIC_INLINE)]
    .filter(([, code = ""]) => isPrescript(code))
    .map(([script]) => script);
  if (scripts.length === 0) return html;
  const head = html.slice(0, bodyStart);
  const at = head.indexOf(THEME);
  if (at < 0) throw new Error("No theme bootstrap in <head> to place the island scripts after");
  const firstStyle = head.search(/<link rel="stylesheet"|<style\b/);
  if (firstStyle >= 0 && firstStyle < at)
    throw new Error(
      "A stylesheet precedes the theme bootstrap: the island scripts would wait for it",
    );
  const insert = at + THEME.length;
  const rest = body.replace(CLASSIC_INLINE, (script, code: string) =>
    isPrescript(code) ? "" : script,
  );
  return head.slice(0, insert) + scripts.join("") + head.slice(insert) + rest;
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Runs after `astro build`; listed before the headers integration (hashes stay the same). */
export function islandScriptsIntegration(): AstroIntegration {
  return {
    name: "avelqor:island-scripts",
    hooks: {
      "astro:build:done": ({ dir }) => {
        for (const file of htmlFiles(fileURLToPath(dir))) {
          const html = readFileSync(file, "utf8");
          const moved = moveIslandScripts(html);
          if (moved !== html) writeFileSync(file, moved);
        }
      },
    },
  };
}
