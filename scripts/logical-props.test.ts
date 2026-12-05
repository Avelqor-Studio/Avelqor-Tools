import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cssOf, lint, lintFiles, logicalFor, sourceFiles } from "./logical-props.ts";

describe("logical-properties lint", () => {
  it("fails on the margin-left fixture", () => {
    const file = "scripts/fixtures/logical-props/margin-left.css";
    expect(lintFiles([file])).toEqual([
      { file, line: 3, property: "margin-left", value: "1rem", logical: "margin-inline-start" },
    ]);
  });

  // Compiles every .svelte file in src/, so under the full parallel run it can pass 5 s. The timeout is per test, as in fuzz.test.ts; the check itself is unchanged.
  it("passes on src/", { timeout: 20_000 }, () => {
    expect(lintFiles(sourceFiles())).toEqual([]);
  });

  it.each([
    ["padding-right", "0", "padding-inline-end"],
    ["margin-top", "0", "margin-block-start"],
    ["border-left", "1px solid", "border-inline-start"],
    ["border-right-color", "red", "border-inline-end-color"],
    ["border-top-left-radius", "4px", "border-start-start-radius"],
    ["left", "0", "inset-inline-start"],
    ["width", "10px", "inline-size"],
    ["max-height", "10px", "max-block-size"],
    ["float", "right", "float: end"],
    ["text-align", "left", "text-align: start"],
  ])("maps %s to %s", (property, value, logical) => {
    expect(logicalFor(property, value)).toBe(logical);
  });

  it.each([
    ["margin-inline-start", "0"],
    ["inset-inline-end", "0"],
    ["text-align", "center"],
    ["float", "inline-start"],
    ["border-radius", "4px"],
    ["inline-size", "10px"],
  ])("accepts %s", (property, value) => {
    expect(logicalFor(property, value)).toBeNull();
  });

  it("reads only <style> blocks of components, keeping line numbers", () => {
    const source = [
      "---",
      "const width = 1;",
      "---",
      '<svg width="10" height="10"></svg>',
      "<style>",
      "  @media (min-width: 48rem) {",
      "    a:hover { right: 0; }",
      "  }",
      "</style>",
    ].join("\n");
    expect(cssOf("x.astro", source).split("\n")).toHaveLength(9);
    expect(lint("x.astro", source)).toEqual([
      { file: "x.astro", line: 7, property: "right", value: "0", logical: "inset-inline-end" },
    ]);
  });

  it("ignores comments and honours scoped exceptions", () => {
    const css = "/* margin-left: 1px; */ .a { margin-left: 1px; }";
    expect(lint("a.css", css)).toHaveLength(1);
    const allowed = [{ file: "a.css", property: "margin-left", reason: "test" }];
    expect(lint("a.css", css, allowed)).toEqual([]);
    expect(lint("b.css", css, allowed)).toHaveLength(1);
  });

  it("is wired as pnpm lint:logical", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["lint:logical"]).toBe("node scripts/logical-props.ts");
  });
});
