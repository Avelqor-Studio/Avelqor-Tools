/// <reference types="node" />
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import CategoryTile from "../components/ui/CategoryTile.svelte";
import ToolIconPlate from "../components/ui/ToolIconPlate.svelte";
import { contrast, parseTokens, resolve, SCHEMES } from "../styles/contrast";
import { registry } from "../tools/registry";
import { CATEGORY_IDS } from "../tools/types";
import { CATEGORY_TILES, TOOL_TILES, tileMarkup } from ".";

// The supplied tool and category tiles: each file in ./svg/ still meets
// RULES.md, every registered tool and every category maps to a typed tile or to the fallback, and
// the glyph keeps 3:1 against the front plate in both modes.

const DIR = "src/tool-icons/svg";
const files = readdirSync(DIR).filter((name) => name.endsWith(".svg"));
const meta = (
  JSON.parse(readFileSync("src/tool-icons/icons.json", "utf8")) as {
    icons: Record<string, { category: string; mirrorInRtl: boolean; bytes: number }>;
  }
).icons;
const themes = parseTokens(readFileSync("src/styles/tokens.css", "utf8"));
// A category tile's file and class, by category id: the school hub uses the supplied education tile.
const tileName = (id: string) => (id === "school" ? "education" : id);

describe("Avelqor tool and category tiles", () => {
  it.each(files)("%s meets RULES.md", (file) => {
    const svg = readFileSync(`${DIR}/${file}`, "utf8");
    const entry = meta[file.slice(0, -4)];
    expect(entry, "listed in icons.json").toBeDefined();
    expect(Buffer.byteLength(svg)).toBeLessThan(500);
    expect(Buffer.byteLength(svg)).toBe(entry?.bytes);
    expect(svg).toMatch(
      new RegExp(
        `^<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" class="ti ti-${entry?.category}">`,
      ),
    );
    const classes = [...svg.matchAll(/<(?:path|rect|circle)\b[^>]*class="(\w+)"/g)].map(
      ([, name]) => name,
    );
    expect(classes.slice(0, 2)).toEqual(["b", "f"]);
    for (const name of classes.slice(2)) expect(["g", "gf", "gs"]).toContain(name);
    expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b|<!--|<text|<script|style=|transform=|id=|on\w+=/i);
    expect(entry?.mirrorInRtl).toBe(false);
  });

  it("keys every file once: tool tiles by tool, category tiles by live category id", () => {
    const keyed = [...Object.keys(TOOL_TILES), ...Object.keys(CATEGORY_TILES).map(tileName)].map(
      (k) => `${k}.svg`,
    );
    expect(keyed.toSorted()).toEqual(files.toSorted());
    for (const id of Object.keys(CATEGORY_TILES)) expect(CATEGORY_IDS).toContain(id);
  });

  it("gives every registered tool a tile; the categories without one are listed", () => {
    for (const tool of registry.tools) expect(tool.tile, tool.id).toBeDefined();
    expect(registry.getTool("compound-interest")?.tile).toBe("compound-interest");
    expect(registry.getTool("exif-remover")?.tile).toBe("exif-remove");
    expect(registry.getTool("heic-to-jpg")?.tile).toBe("image-convert");
    expect(CATEGORY_IDS.filter((id) => !CATEGORY_TILES[id])).toEqual(["developer", "pdf"]);
  });

  it("renders a tile decorative, at the asked size, never mirrored", () => {
    const markup = tileMarkup(TOOL_TILES["exif-remove"], 40);
    expect(markup).toMatch(/^<svg width="40" height="40" aria-hidden="true" focusable="false" /);
    const plate = render(ToolIconPlate, {
      props: { category: "image", icon: "exif-remove", tile: "exif-remove" },
    }).body;
    expect(plate).toContain('class="ti ti-image"');
    expect(plate).not.toContain("icon-mirror");
    // Without a tile, the glyph on its category plate (the fallback).
    const fallback = render(ToolIconPlate, {
      props: { category: "developer", icon: "wrench" },
    }).body;
    expect(fallback).toContain('data-category="developer"');
    expect(fallback).not.toContain('class="ti ');
  });

  it("renders a category tile only for a category that has one", () => {
    expect(render(CategoryTile, { props: { category: "qr", size: 24 } }).body).toContain(
      'class="ti ti-qr"',
    );
    expect(render(CategoryTile, { props: { category: "developer", size: 24 } }).body).not.toContain(
      "<svg",
    );
  });

  it.each(SCHEMES)("keeps the glyph at 3:1 or more on the front plate (%s)", (scheme) => {
    const tokens = themes[scheme];
    const glyph = resolve(tokens, "var(--surface-top)");
    for (const id of Object.keys(CATEGORY_TILES)) {
      const strong = resolve(tokens, `var(--cat-${id}-icon)`);
      expect(contrast(glyph, strong), `${id} ${scheme}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("colors each tile class from its category token only", () => {
    const css = readFileSync("src/styles/tool-icons.css", "utf8");
    for (const id of Object.keys(CATEGORY_TILES))
      expect(css).toContain(`.ti-${tileName(id)} {\n    --ti-strong: var(--cat-${id}-icon);`);
  });

  it("keeps every file byte for byte as supplied (SHA256SUMS)", () => {
    const sums = readFileSync(`${DIR}/../SHA256SUMS`, "utf8").trim().split(/\r?\n/);
    expect(sums.map((line) => line.split("  ")[1]).toSorted()).toEqual(files.toSorted());
    for (const line of sums) {
      const [hash, name] = line.split("  ");
      const actual = createHash("sha256")
        .update(readFileSync(`${DIR}/${name}`))
        .digest("hex");
      expect(actual, name).toBe(hash);
    }
  });
});

// The pdf hub's tile, drawn to the same rules and not wired until the hub has its first tool.
// `business`, `time` and the school hub's supplied education tile were wired with their hubs.
// No text sits on a plate
// (RULES.md), so contrast is the icon color against its plate, the page and the cards, and the glyph
// against the front plate.
describe("prepared hub tiles", () => {
  const PREPARED = "src/tool-icons/prepared";
  const prepared = readdirSync(PREPARED).filter((name) => name.endsWith(".svg"));
  const colors = JSON.parse(readFileSync(`${PREPARED}/colors.json`, "utf8")) as Record<
    "light" | "dark",
    Record<string, { icon: string; bg: string }>
  >;

  it("holds one tile for each hub that is not published yet", () => {
    expect(prepared.toSorted()).toEqual(["pdf.svg"]);
  });

  it("uses the supplied education tile byte for byte (the school hub)", () => {
    const bytes = readFileSync(`${DIR}/education.svg`);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(
      "8dd77a4b5a4f79d3ddd3f0740a82ca2d40a6d1b65a124884778af66033b39927",
    );
  });

  it.each(prepared)("%s meets RULES.md and stays unwired", (file) => {
    const svg = readFileSync(`${PREPARED}/${file}`, "utf8");
    const id = file.slice(0, -4);
    expect(Buffer.byteLength(svg)).toBeLessThan(500);
    expect(svg).toMatch(
      new RegExp(
        `^<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" class="ti ti-${id}">`,
      ),
    );
    const classes = [...svg.matchAll(/<(?:path|rect|circle)\b[^>]*class="(\w+)"/g)].map(
      ([, name]) => name,
    );
    expect(classes.slice(0, 2)).toEqual(["b", "f"]);
    for (const name of classes.slice(2)) expect(["g", "gf"]).toContain(name);
    expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b|<!--|<text|<script|style=|transform=|id=|on\w+=/i);
    expect(Object.keys(CATEGORY_TILES)).not.toContain(id);
  });

  it.each(SCHEMES)("keeps the prepared hub colors at 3:1 or more (%s)", (scheme) => {
    const tokens = themes[scheme];
    const surfaces = ["--paper", "--surface", "--surface-top"].map((name) =>
      resolve(tokens, `var(${name})`),
    );
    const glyph = resolve(tokens, "var(--surface-top)");
    for (const [id, colorPair] of Object.entries(colors[scheme])) {
      const icon = resolve(tokens, colorPair.icon);
      for (const against of [resolve(tokens, colorPair.bg), ...surfaces])
        expect(contrast(icon, against), `${id} ${scheme}`).toBeGreaterThanOrEqual(3);
      expect(contrast(glyph, icon), `${id} ${scheme} glyph`).toBeGreaterThanOrEqual(3);
    }
  });
});
