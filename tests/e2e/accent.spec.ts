/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./fixtures";

// Petrol only on primary-button fills, checked on the CSS that ships: every
// stylesheet in dist/ and every inline <style> in its pages. The source check is in
// src/styles/tokens.test.ts; this one also catches CSS that only the build produces.

const PETROL = /#(?:0d5c6e|16788c|137185|0a4a59)\b/i;
const ACCENT = /var\(--accent(?:-hover)?\)/;

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );

/** Every stylesheet and inline <style> block in dist/. */
function builtCss(): string[] {
  const all = files("dist");
  const sheets = all
    .filter((file) => file.endsWith(".css"))
    .map((file) => readFileSync(file, "utf8"));
  const inline = all
    .filter((file) => file.endsWith(".html"))
    .flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(
        ([, css = ""]) => css,
      ),
    );
  return [...sheets, ...inline];
}

/** Innermost rules as [selector, declarations]; at-rule wrappers (@layer, @media) are entered. */
function rules(css: string): [string, string][] {
  const found: [string, string][] = [];
  const stack: number[] = [];
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let i = 0; i < code.length; i++) {
    if (code[i] === "{") stack.push(i);
    else if (code[i] === "}") {
      const open = stack.pop();
      if (open === undefined) throw new Error("Unbalanced CSS");
      const body = code.slice(open + 1, i);
      if (body.includes("{")) continue;
      const before = code.slice(0, open);
      const end = Math.max(
        before.lastIndexOf("{"),
        before.lastIndexOf("}"),
        before.lastIndexOf(";"),
      );
      found.push([before.slice(end + 1).trim(), body]);
    }
  }
  if (stack.length > 0) throw new Error("Unbalanced CSS");
  return found;
}

/** A selector without the Svelte and Astro scoping hashes. */
const unscoped = (selector: string): string =>
  selector.replace(/\.svelte-[\w-]+/g, "").replace(/\[data-astro-cid-[\w-]+\]/g, "");

test("petrol appears only as the primary-button fill and its hover in dist/ CSS", () => {
  test.skip(
    test.info().project.name !== "chromium-desktop",
    "reads files only; one project is enough",
  );
  const css = builtCss();
  expect(css.length).toBeGreaterThan(0);
  const all = css.flatMap(rules);

  // The accent tokens: the selectors that use them, listed.
  const users = [
    ...new Set(
      all
        .filter(([, body]) => ACCENT.test(body))
        .map(([selector]) => unscoped(selector))
        .sort(),
    ),
  ];
  expect(users).toEqual([".btn-primary", ".btn-primary:hover:not(:disabled,[aria-busy=true])"]);
  for (const [selector, body] of all.filter(([, b]) => ACCENT.test(b))) {
    for (const declaration of body.split(";").filter((d) => ACCENT.test(d))) {
      expect(declaration.split(":")[0]?.trim(), selector).toBe("background-color");
    }
  }

  // Raw petrol only where tokens.css defines --accent and --accent-hover.
  const raw = all.flatMap(([selector, body]) =>
    body
      .split(";")
      .filter((declaration) => PETROL.test(declaration))
      .map((declaration) => `${selector} { ${declaration.trim()} }`),
  );
  expect(raw.length).toBeGreaterThan(0);
  for (const entry of raw) expect(entry).toMatch(/\{ --accent(?:-hover)?:#[0-9a-f]{6} \}$/i);
});
