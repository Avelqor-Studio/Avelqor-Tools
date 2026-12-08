import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  contrast,
  darkBlocks,
  isColorToken,
  PAIRS,
  parseTokens,
  ratioOf,
  resolve,
  SCHEMES,
  SURFACES,
  TEXT,
  toHex,
  violations,
} from "./contrast";

// Contrast pairs in light and dark, and the no-raw-colors rule for tokens.css.

const TOKENS_PATH = "src/styles/tokens.css";

const themes = parseTokens(readFileSync(TOKENS_PATH, "utf8"));
const cases = SCHEMES.flatMap((scheme) => PAIRS.map((pair) => ({ scheme, ...pair })));

/** Both dark blocks as tokens.css writes them; the explicit one repeats the system one by default. */
const darkFixture = (system: string, explicit = system): string =>
  `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${system} } }
   :root[data-theme="dark"] { ${explicit} }`;

describe("contrast function", () => {
  const ref = (hex: string) => resolve(new Map(), hex);

  it("matches WCAG reference values", () => {
    expect(contrast(ref("#000000"), ref("#ffffff"))).toBeCloseTo(21, 5);
    expect(contrast(ref("#ffffff"), ref("#ffffff"))).toBe(1);
    expect(contrast(ref("#777777"), ref("#ffffff"))).toBeCloseTo(4.48, 2);
  });

  it("formats resolved colors as hex for the design preview", () => {
    expect(toHex(ref("#0D5C6E"))).toBe("#0d5c6e");
    expect(toHex(resolve(themes.light, "var(--focus)"))).toBe("#0b1c26");
    expect(toHex(resolve(themes.dark, "var(--focus)"))).toBe("#ededed");
  });
});

describe("design tokens", () => {
  it.each(SCHEMES)("resolves every color token in %s", (scheme) => {
    const tokens = themes[scheme];
    const names = [...tokens.keys()].filter((name) => isColorToken(tokens, name));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(() => resolve(tokens, `var(${name})`), name).not.toThrow();
  });

  it.each(cases)("$scheme: $fg on $bg reaches $min:1", ({ scheme, fg, bg, min }) => {
    expect(ratioOf(themes[scheme], fg, bg)).toBeGreaterThanOrEqual(min);
  });
});

describe("contrast check", () => {
  it("reports pairs that drop below their threshold", () => {
    for (const scheme of SCHEMES) expect(violations(themes[scheme], PAIRS), scheme).toEqual([]);
    const degraded = new Map(themes.light)
      .set("--muted", "#9a96a8")
      .set("--border-input", "#c8c4b9");
    const failing = violations(degraded, PAIRS);
    // --chart-neutral is an alias of --border-input, so it fails with it.
    expect(new Set(failing.map((p) => p.fg))).toEqual(
      new Set(["--muted", "--border-input", "--chart-neutral"]),
    );
    expect(failing).toContainEqual({ fg: "--muted", bg: "--paper", min: TEXT });
  });

  it("checks the inverted selected fill against every surface at 3:1", () => {
    // Field `segmented` marks selection with an inverted fill and a heavier weight.
    for (const bg of SURFACES) {
      expect(PAIRS).toContainEqual({ fg: "--selected", bg, min: 3 });
    }
    for (const scheme of SCHEMES) {
      const selected = PAIRS.filter((pair) => pair.fg === "--selected");
      expect(violations(themes[scheme], selected), scheme).toEqual([]);
    }
  });

  it("rejects unsupported syntax, unknown tokens, cycles and partial mixes", () => {
    const bad = new Map([
      ["--rgb", "rgb(0 0 0)"],
      ["--loop-a", "var(--loop-b)"],
      ["--loop-b", "var(--loop-a)"],
      ["--partial", "color-mix(in srgb, #000000 30%, #ffffff 30%)"],
      ["--oklab", "color-mix(in oklab, #000000, #ffffff)"],
    ]);
    for (const name of ["--rgb", "--loop-a", "--partial", "--oklab", "--missing"]) {
      expect(() => resolve(bad, `var(${name})`), name).toThrow();
    }
  });

  it("parses the dark blocks over light and rejects incomplete or duplicate schemes", () => {
    const dark = darkFixture("--x: #ffffff;");
    const parsed = parseTokens(`:root { --x: #000000; --y: var(--x); --gap: 1rem; } ${dark}`);
    expect(parsed.light.get("--x")).toBe("#000000");
    expect(parsed.dark.get("--x")).toBe("#ffffff");
    expect(toHex(resolve(parsed.dark, "var(--y)"))).toBe("#ffffff");
    expect(() => parseTokens(`:root { --x: #000000; --x: #ffffff; } ${dark}`)).toThrow(/twice/);
    expect(() =>
      parseTokens(`:root { --x: #000000; } ${darkFixture("--x: #ffffff; --x: #eeeeee;")}`),
    ).toThrow(/twice in the system dark block/);
    expect(() => parseTokens(`:root { --x: #000000; --z: #111111; } ${dark}`)).toThrow(
      /--z has no dark value/,
    );
    expect(() =>
      parseTokens(`:root { --x: #000000; --gap: 1rem; } ${darkFixture("--gap: #ffffff;")}`),
    ).toThrow(/not a light color token/);
  });

  it("accepts the data-theme attribute quoted or unquoted", () => {
    const css = `:root { --x: #000000; }
      @media (prefers-color-scheme: dark) { :root:not([data-theme=light]) { --x: #ffffff; } }
      :root[data-theme='dark'] { --x: #ffffff; }`;
    expect(parseTokens(css).dark.get("--x")).toBe("#ffffff");
  });

  it("requires both dark blocks, in their exact selectors", () => {
    const light = ":root { --x: #000000; }";
    const system =
      '@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --x: #ffffff; } }';
    const explicit = ':root[data-theme="dark"] { --x: #ffffff; }';
    expect(() => parseTokens(light)).toThrow(/Missing the system dark block/);
    expect(() => parseTokens(`${light} ${explicit}`)).toThrow(/Missing the system dark block/);
    expect(() => parseTokens(`${light} ${system}`)).toThrow(/Missing the explicit dark block/);
    // The old form, a bare :root inside the media query, would also darken an explicit light page.
    const bare = "@media (prefers-color-scheme: dark) { :root { --x: #ffffff; } }";
    expect(() => parseTokens(`${light} ${bare} ${explicit}`)).toThrow(/must hold only/);
  });

  it("rejects dark blocks that differ in a value or a token", () => {
    const light = ":root { --x: #000000; --z: #111111; }";
    expect(() =>
      parseTokens(
        `${light} ${darkFixture("--x: #ffffff; --z: #eeeeee;", "--x: #ffffff; --z: #dddddd;")}`,
      ),
    ).toThrow(/dark blocks differ in --z/);
    expect(() =>
      parseTokens(`${light} ${darkFixture("--x: #ffffff; --z: #eeeeee;", "--x: #ffffff;")}`),
    ).toThrow(/dark blocks differ in --z/);
  });

  it("includes the button, selection and input-border pairs", () => {
    expect(PAIRS).toContainEqual({ fg: "--on-accent", bg: "--accent", min: TEXT });
    expect(PAIRS).toContainEqual({ fg: "--on-accent", bg: "--accent-hover", min: TEXT });
    expect(PAIRS).toContainEqual({ fg: "--accent", bg: "--paper", min: 3 });
    expect(PAIRS).toContainEqual({ fg: "--on-selected", bg: "--selected", min: TEXT });
    expect(PAIRS).toContainEqual({ fg: "--border-input", bg: "--tint", min: 3 });
  });
});

describe("design direction v2 color values and contrast table", () => {
  type Scheme = (typeof SCHEMES)[number];
  const hexOf = (scheme: Scheme, name: string) => toHex(resolve(themes[scheme], `var(${name})`));

  // The design direction's color table. --surface is the solid card and field color (the
  // gradient's bottom in dark), --surface-top the gradient's top.
  const VALUES: Record<Scheme, Record<string, string>> = {
    light: {
      "--paper": "#F3F5F4",
      "--surface": "#FFFFFF",
      "--surface-top": "#FFFFFF",
      "--hairline": "#DCE3E3",
      "--tint": "#ECEEEE",
      "--ink": "#0B1C26",
      "--muted": "#4F5E66",
      "--border-input": "#7C8A90",
      "--focus": "#0B1C26",
      "--selected": "#0B1C26",
      "--on-selected": "#FFFFFF",
      "--accent": "#0D5C6E",
      "--accent-hover": "#0A4A59",
      "--on-accent": "#FFFFFF",
      "--chart-result": "#0B1C26",
    },
    dark: {
      "--paper": "#000000",
      "--surface": "#0B0B0B",
      "--surface-top": "#161616",
      "--hairline": "#262626",
      "--tint": "#1C1C1C",
      "--ink": "#EDEDED",
      "--muted": "#A1A1A1",
      "--border-input": "#6E6E6E",
      "--focus": "#EDEDED",
      "--selected": "#EDEDED",
      "--on-selected": "#000000",
      "--accent": "#16788C",
      "--accent-hover": "#137185",
      "--on-accent": "#FFFFFF",
      "--chart-result": "#EDEDED",
    },
  };

  it.each(SCHEMES)("%s tokens hold the decision's values", (scheme) => {
    const names = Object.keys(VALUES[scheme]);
    expect(Object.fromEntries(names.map((name) => [name, hexOf(scheme, name)]))).toEqual(
      Object.fromEntries(names.map((name) => [name, VALUES[scheme][name]?.toLowerCase()])),
    );
  });

  it("keeps the approved status colors", () => {
    const status = (scheme: Scheme) =>
      ["--danger", "--success", "--warning"].map((name) => hexOf(scheme, name));
    expect(status("light")).toEqual(["#b3261e", "#2e7d1f", "#8a4b00"]);
    expect(status("dark")).toEqual(["#ff8a80", "#9ad37c", "#f2b84b"]);
  });

  it("builds the only gradient, the card's, from --surface-top to --surface", () => {
    expect(themes.light.get("--card-gradient")).toBe(
      "linear-gradient(to bottom, var(--surface-top), var(--surface))",
    );
    const gradients = [...themes.dark.values()].filter((value) => value.includes("gradient("));
    expect(gradients).toHaveLength(1);
  });

  // "Measured contrast": [fg, bg, minimum, dark ratio, light ratio]. "Card top" is --surface-top.
  // The light status ratios are the approved ones, so only the minimum is checked here (null).
  const TABLE: [string, string, number, number, number | null][] = [
    ["--ink", "--paper", 4.5, 17.94, 15.87],
    ["--ink", "--surface-top", 4.5, 15.46, 17.38],
    ["--ink", "--tint", 4.5, 14.56, 14.92],
    ["--muted", "--paper", 4.5, 8.13, 6.14],
    ["--muted", "--surface-top", 4.5, 7.0, 6.72],
    ["--muted", "--tint", 4.5, 6.6, 5.77],
    ["--border-input", "--paper", 3, 4.12, 3.25],
    ["--border-input", "--surface-top", 3, 3.55, 3.56],
    ["--border-input", "--tint", 3, 3.34, 3.06],
    ["--focus", "--surface-top", 3, 15.46, 17.38],
    ["--on-selected", "--selected", 4.5, 17.94, 17.38],
    ["--accent", "--paper", 3, 4.1, 6.92],
    ["--accent", "--surface-top", 3, 3.53, 7.57],
    ["--on-accent", "--accent", 4.5, 5.12, 7.57],
    ["--on-accent", "--accent-hover", 4.5, 5.63, 9.83],
    ["--danger", "--paper", 4.5, 9.2, null],
    ["--danger", "--surface-top", 4.5, 7.93, null],
    ["--success", "--paper", 4.5, 11.98, null],
    ["--success", "--surface-top", 4.5, 10.33, null],
    ["--warning", "--paper", 4.5, 11.73, null],
    ["--warning", "--surface-top", 4.5, 10.11, null],
  ];
  const rows = TABLE.flatMap(([fg, bg, min, dark, light]) => [
    { scheme: "dark" as const, fg, bg, min, recorded: dark },
    { scheme: "light" as const, fg, bg, min, recorded: light },
  ]);

  it.each(rows)("$scheme: $fg on $bg is $recorded:1, minimum $min", (row) => {
    const ratio = ratioOf(themes[row.scheme], row.fg, row.bg);
    expect(ratio).toBeGreaterThanOrEqual(row.min);
    if (row.recorded !== null) expect(ratio).toBeCloseTo(row.recorded, 2);
  });

  // Category colors: the tokens hold the design direction's values, and each icon reaches 3:1
  // against its plate, the page and both ends of the card. The lowest pair is school in light
  // mode and pdf in dark mode.
  const CATEGORIES: Record<Scheme, [string, string, string][]> = {
    light: [
      ["finance", "#2B6A47", "#E1F0E6"],
      ["business", "#2E5496", "#E2E9F7"],
      ["image", "#983452", "#F7E4EA"],
      ["qr", "#55595D", "#E9EAEB"],
      ["developer", "#6E3F9A", "#EFE5F7"],
      ["text", "#6A5A10", "#F2EDD6"],
      ["pdf", "#B3261E", "#FBE6E3"],
      ["time", "#0F6B73", "#DDF1F2"],
      ["school", "#A14A0F", "#F8E8DC"],
    ],
    dark: [
      ["finance", "#6CBF94", "#163227"],
      ["business", "#96B5F0", "#1C2A45"],
      ["image", "#F09CB4", "#3A1F2A"],
      ["qr", "#BFC2C5", "#272B2E"],
      ["developer", "#CFA6EE", "#2E2340"],
      ["text", "#D9CF7C", "#2B2915"],
      ["pdf", "#F28B82", "#3D1F1D"],
      ["time", "#6CC8D0", "#13303A"],
      ["school", "#F0A36A", "#3A2616"],
    ],
  };
  const LOWEST: Record<Scheme, { id: string; ratio: number }> = {
    dark: { id: "pdf", ratio: 6.23 },
    light: { id: "school", ratio: 5.02 },
  };

  it.each(SCHEMES)("%s category tokens hold the design direction's values", (scheme) => {
    for (const [id, icon, plate] of CATEGORIES[scheme]) {
      expect(themes[scheme].get(`--cat-${id}-icon`), id).toBe(icon.toLowerCase());
      expect(themes[scheme].get(`--cat-${id}-bg`), id).toBe(plate.toLowerCase());
    }
    const declared = [...themes[scheme].keys()].filter((name) => name.startsWith("--cat-"));
    expect(declared).toHaveLength(18);
  });

  it.each(SCHEMES)(
    "%s category icons reach 3:1 on their plate, the page and the card",
    (scheme) => {
      const token = (name: string) => resolve(themes[scheme], `var(${name})`);
      const backgrounds = ["--paper", "--surface-top", "--surface"].map(token);
      const lowest = CATEGORIES[scheme].map(([id]) => ({
        id,
        ratio: Math.min(
          ...[token(`--cat-${id}-bg`), ...backgrounds].map((bg) =>
            contrast(token(`--cat-${id}-icon`), bg),
          ),
        ),
      }));
      for (const { id, ratio } of lowest) expect(ratio, id).toBeGreaterThanOrEqual(3);
      const min = lowest.reduce((a, b) => (b.ratio < a.ratio ? b : a));
      expect(min.id).toBe(LOWEST[scheme].id);
      expect(min.ratio).toBeCloseTo(LOWEST[scheme].ratio, 2);
    },
  );

  it("category colors appear only as icon color and plate background outside tokens.css", () => {
    const files = globSync(["src/**/*.css", "src/**/*.astro", "src/**/*.svelte", "src/**/*.ts"])
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => file !== TOKENS_PATH && !file.endsWith(".test.ts"));
    const raw = CATEGORIES.light
      .concat(CATEGORIES.dark)
      .flatMap(([, icon, plate]) => [icon.toLowerCase(), plate.toLowerCase()]);
    for (const file of files) {
      const source = readFileSync(file, "utf8").toLowerCase();
      for (const hex of raw) expect(source.includes(hex), `${file} holds ${hex}`).toBe(false);
    }
  });
});

describe("accent only on primary-button fills", () => {
  // Source check; tests/e2e/accent.spec.ts checks the built CSS in dist/.
  const files = globSync(["src/**/*.css", "src/**/*.astro", "src/**/*.svelte"])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file !== TOKENS_PATH);

  it("uses --accent and --accent-hover only in Button's primary rules", () => {
    const found = files.filter((file) =>
      /var\(--accent(?:-hover)?\)/.test(readFileSync(file, "utf8")),
    );
    expect(found).toEqual(["src/components/core/Button.svelte"]);
    const button = readFileSync("src/components/core/Button.svelte", "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    const rules = [...button.matchAll(/([^{}]+)\{[^{}]*var\(--accent(?:-hover)?\)[^{}]*\}/g)].map(
      ([, selector = ""]) => selector.trim(),
    );
    expect(rules).toEqual([
      ".btn-primary",
      '.btn-primary:hover:not(:disabled, [aria-busy="true"])',
    ]);
  });
});

describe("dark blocks", () => {
  it("the system and the explicit dark block hold identical declarations", () => {
    const { system, explicit } = darkBlocks(readFileSync(TOKENS_PATH, "utf8"));
    expect(system.size).toBeGreaterThan(0);
    // Same names, values and order.
    expect([...explicit]).toEqual([...system]);
  });

  it("gives every raw light color a dark value", () => {
    const { system } = darkBlocks(readFileSync(TOKENS_PATH, "utf8"));
    const raw = [...themes.light]
      .filter(([, value]) => value.startsWith("#"))
      .map(([name]) => name);
    expect([...system.keys()].sort()).toEqual(raw.sort());
  });
});

describe("monospace text through --font-mono only", () => {
  // The generic alone differs per OS and browser (Consolas or Courier New in one Chromium).
  const SET_TO_GENERIC = [
    /\bfont(?:-family)?\s*:[^;{}]*\bmonospace\b/g, // CSS, style attributes, style strings
    /\bfontFamily\s*[:=]\s*["'`][^"'`]*\bmonospace\b/g, // element.style.fontFamily, style objects
  ];
  const files = globSync(["src/**/*.css", "src/**/*.astro", "src/**/*.svelte", "src/**/*.ts"]);

  it("defines the system stack and applies it to code, kbd, samp and pre", () => {
    expect(themes.light.get("--font-mono")?.split(", ")).toEqual([
      "ui-monospace",
      '"Cascadia Mono"',
      '"SF Mono"',
      "Menlo",
      "Consolas",
      '"Liberation Mono"',
      "monospace",
    ]);
    expect(readFileSync("src/styles/base.css", "utf8")).toMatch(
      /\bcode,\s*kbd,\s*samp,\s*pre\s*{\s*font-family:\s*var\(--font-mono\);\s*}/,
    );
  });

  it("finds no font set to the generic monospace outside the token", () => {
    expect(files.map((file) => file.replaceAll("\\", "/"))).toContain("src/config/fonts.ts");
    const found: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const pattern of SET_TO_GENERIC) {
        for (const match of source.matchAll(pattern)) {
          const line = source.slice(0, match.index).split("\n").length;
          found.push(`${file}:${line} ${match[0]}`);
        }
      }
    }
    expect(found).toEqual([]);
  });
});

describe("no raw colors outside tokens.css", () => {
  // .ts/.js are not scanned: QR colors are user data, theme-color values live in src/config.
  const RULES: [string, RegExp][] = [
    ["raw hex", /(?<!&)#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi],
    ["color function", /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi],
    ["brand primitive", /--avelqor-[\w-]+/g],
  ];
  const files = globSync(["src/**/*.css", "src/**/*.astro", "src/**/*.svelte"])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file !== TOKENS_PATH);

  it("finds the style files", () => {
    expect(files).toContain("src/styles/base.css");
  });

  it("keeps colors and brand primitives in tokens.css", () => {
    const found: string[] = [];
    for (const file of files) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          for (const [rule, pattern] of RULES) {
            for (const [match] of line.matchAll(pattern))
              found.push(`${file}:${i + 1} ${rule}: ${match}`);
          }
        });
    }
    expect(found).toEqual([]);
  });
});

describe("provisional layout and prose tokens", () => {
  // Scaffolding, not approved values: today's layout, unused until each consumer sets
  // names and values (tokens.css). These are token-value checks only; they
  // prove neither rendered geometry nor that Arabic text is free of clipping.
  const plainValue = (name: string, seen: ReadonlySet<string> = new Set()): string => {
    const value = themes.light.get(name);
    if (value === undefined) throw new Error(`Unknown token ${name}`);
    const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
    if (ref === undefined) return value;
    if (seen.has(ref)) throw new Error(`Cycle through ${ref}`);
    return plainValue(ref, new Set([...seen, name]));
  };
  const amount = (name: string, unit: "rem" | "px" | "ch" | ""): number => {
    const value = plainValue(name);
    const match = /^(\d*\.?\d+)([a-z]*)$/.exec(value);
    if (match?.[2] !== unit)
      throw new Error(`${name} is ${value}, expected a ${unit || "unitless"} number`);
    return Number(match[1]);
  };

  // Prose: 18 px / 68ch, Arabic 19 px / 60ch, with the design line height and heading
  // sizes. Arabic body and heading line heights 1.7 (from the pixel-ink clipping
  // fixtures). The rest keep today's values: BaseLayout/Header
  // `min(100% - 2 * var(--gutter), 72rem)` and a 4rem header, base line heights, AdSlot 300×250
  // and 728×90.
  const PROVISIONAL: [string, string][] = [
    ["--measure-prose", "68ch"],
    ["--measure-prose-ar", "60ch"],
    ["--font-size-prose", "1.125rem"],
    ["--font-size-prose-ar", "1.1875rem"],
    ["--line-height-prose", "1.65"],
    ["--line-height-body-ar", "1.7"],
    ["--line-height-heading-ar", "1.7"],
    ["--font-size-prose-h2", "1.5rem"],
    ["--font-size-prose-h3", "1.25rem"],
    ["--container-max", "72rem"],
    ["--gutter", "1rem"],
    ["--header-h", "4rem"],
    ["--z-raised", "1"],
    ["--z-menu", "10"],
    ["--z-skip-link", "100"],
    ["--ad-h-rectangle", "250px"],
    ["--ad-h-leaderboard", "90px"],
  ];

  it.each(PROVISIONAL)("%s has the value %s", (name, value) => {
    expect(plainValue(name)).toBe(value);
  });

  it.each(PROVISIONAL)("%s is not a color token and has no dark value", (name) => {
    expect(isColorToken(themes.light, name)).toBe(false);
    expect(themes.dark.get(name)).toBe(themes.light.get(name));
  });

  it("follows the type scale rules", () => {
    for (const name of ["--line-height-prose", "--line-height-body-ar"]) {
      expect(amount(name, ""), name).toBeGreaterThanOrEqual(1.5);
    }
    expect(amount("--line-height-heading-ar", "")).toBeGreaterThanOrEqual(1);
    expect(amount("--font-size-prose-h2", "rem")).toBeGreaterThan(
      amount("--font-size-prose-h3", "rem"),
    );
    expect(amount("--font-size-prose-h3", "rem")).toBeGreaterThan(amount("--font-size-md", "rem"));
    expect(amount("--font-size-prose-h3", "rem")).toBeGreaterThan(
      amount("--font-size-prose", "rem"),
    );
    expect(amount("--font-size-prose-ar", "rem")).toBeGreaterThan(
      amount("--font-size-prose", "rem"),
    );
  });

  it("fits the prose measures inside the container and the gutter on the spacing scale", () => {
    // 1ch is the width of "0": 0.62em in Inter 4.1 (and in Plex Sans); 0.65em bounds it.
    for (const [measure, size] of [
      ["--measure-prose", "--font-size-prose"],
      ["--measure-prose-ar", "--font-size-prose-ar"],
    ] as const) {
      expect(amount(measure, "ch") * amount(size, "rem") * 0.65, measure).toBeLessThanOrEqual(
        amount("--container-max", "rem"),
      );
    }
    const spaces = [...themes.light.keys()]
      .filter((name) => name.startsWith("--space-"))
      .map((name) => plainValue(name));
    expect(spaces).toContain(plainValue("--gutter"));
  });

  it("stacks --z-raised below --z-menu below --z-skip-link", () => {
    const raised = amount("--z-raised", "");
    const menu = amount("--z-menu", "");
    const skipLink = amount("--z-skip-link", "");
    for (const level of [raised, menu, skipLink]) expect(Number.isInteger(level)).toBe(true);
    expect(raised).toBeLessThan(menu);
    expect(menu).toBeLessThan(skipLink);
  });

  it.each(["--ad-h-rectangle", "--ad-h-leaderboard"])("%s is a whole-pixel height", (name) => {
    expect(Number.isInteger(amount(name, "px"))).toBe(true);
  });
});

describe("Arabic-safe typography", () => {
  // Shared rules reach Arabic pages too: letter-spacing breaks cursive joining, Arabic has no
  // italic (browsers slant it) and no case, and the author's name is never case-converted.
  // A declaration passes with a safe value, or when some enclosing rule's selector list is
  // English-only in every entry. This is a lexical check of source text; it does not evaluate
  // the computed cascade (inheritance, lang attributes on descendants, runtime styles).
  const PROPERTIES = [
    { css: "letter-spacing", js: "letterSpacing", safe: /^(?:0(?:\.0+)?(?:px|rem|em)?|normal)$/ },
    { css: "font-style", js: "fontStyle", safe: /^normal$/ },
    { css: "text-transform", js: "textTransform", safe: /^none$/ },
  ];
  const QUOTE = `"'\``;
  const DECLARATION = new RegExp(
    `\\b(${PROPERTIES.flatMap((p) => [p.css, p.js]).join("|")})\\s*[:=]\\s*[${QUOTE}]?([^;}\\n${QUOTE}>]*)`,
    "g",
  );

  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  // Comments become spaces (newlines kept), so braces and declarations inside them don't count
  // and line numbers stay right. `//` comments only outside CSS, and only after a line start or
  // whitespace, so `https://` is left alone.
  const uncomment = (file: string, source: string): string => {
    const out = source.replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, blank);
    return file.endsWith(".css")
      ? out
      : out.replace(
          /(^|\s)(\/\/.*)$/gm,
          (_, lead: string, comment: string) => lead + blank(comment),
        );
  };

  /** Selectors (or at-rule preludes) of every block around `index`, innermost first. */
  const selectorsAround = (source: string, index: number): string[] => {
    const selectors: string[] = [];
    let depth = 0;
    for (let i = index - 1; i >= 0; i--) {
      if (source[i] === "}") depth++;
      else if (source[i] === "{") {
        if (depth > 0) depth--;
        else {
          const start = Math.max(
            source.lastIndexOf("}", i - 1),
            source.lastIndexOf("{", i - 1),
            source.lastIndexOf(";", i - 1),
          );
          selectors.push(source.slice(start + 1, i).trim());
        }
      }
    }
    return selectors;
  };

  /** Entries of a selector list, split at commas outside parentheses and brackets. */
  const selectorList = (selector: string): string[] => {
    const entries: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < selector.length; i++) {
      const char = selector[i];
      if (char === "(" || char === "[") depth++;
      else if (char === ")" || char === "]") depth--;
      else if (char === "," && depth === 0) {
        entries.push(selector.slice(start, i).trim());
        start = i + 1;
      }
    }
    entries.push(selector.slice(start).trim());
    return entries;
  };

  // `:lang(en)` or `:lang(en-…)` with a single argument, outside any other functional pseudo
  // (so `:not(:lang(en))` and `:is(:lang(en), .x)` don't count).
  const LANG_EN = /^:lang\(\s*["']?en(?:-[\w-]+)?["']?\s*\)/i;
  const englishOnly = (entry: string): boolean => {
    let depth = 0;
    for (let i = 0; i < entry.length; i++) {
      if (depth === 0 && LANG_EN.test(entry.slice(i))) return true;
      if (entry[i] === "(") depth++;
      else if (entry[i] === ")") depth--;
    }
    return false;
  };
  const englishOnlyRule = (selectors: string[]) =>
    selectors.some((selector) => selectorList(selector).every(englishOnly));

  const findings = (file: string, raw: string): string[] => {
    const source = uncomment(file, raw);
    const found: string[] = [];
    for (const match of source.matchAll(DECLARATION)) {
      const [text, name = "", value = ""] = match;
      const property = PROPERTIES.find((p) => p.css === name || p.js === name);
      const bare = value.replace(/\s*!important\s*$/, "").trim();
      if (property?.safe.test(bare)) continue;
      if (englishOnlyRule(selectorsAround(source, match.index))) continue;
      found.push(`${file}:${source.slice(0, match.index).split("\n").length} ${text.trim()}`);
    }
    return found;
  };

  const files = globSync(["src/**/*.css", "src/**/*.astro", "src/**/*.svelte", "src/**/*.ts"])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => !file.endsWith(".test.ts"));

  it("finds the style and script files", () => {
    expect(files).toContain("src/styles/base.css");
    expect(files).toContain("src/styles/fonts.css");
    expect(files).toContain("src/config/site.ts");
  });

  it("sets no letter-spacing, italic or text-transform that reaches Arabic text in src/", () => {
    expect(files.flatMap((file) => findings(file, readFileSync(file, "utf8")))).toEqual([]);
  });

  const LETTER = "letter-spacing: 0.05em";
  const UPPER = "text-transform: uppercase";
  const ITALIC = "font-style: italic";
  const ALL = `${LETTER}; ${UPPER}; ${ITALIC};`;
  it.each([
    ["English-only rule", "a.css", `:lang(en) .label { ${ALL} }`, 0],
    ["English-only list", "a.css", `:lang(en) h2, :lang("en-US") .x { ${ALL} }`, 0],
    ["nested under English-only", "a.css", `@layer c { :lang(en) { .label { ${ALL} } } }`, 0],
    [
      "safe values",
      "a.css",
      ".x { letter-spacing: 0; font-style: normal; text-transform: none; }",
      0,
    ],
    ["unscoped rule", "a.css", `.x { ${ALL} }`, 3],
    ["Arabic rule", "a.css", `:lang(ar) .x { ${ALL} }`, 3],
    ["mixed list", "a.css", `:lang(en), .arabic { ${ALL} }`, 3],
    ["nested under a mixed list", "a.css", `:lang(en), .arabic { .label { ${UPPER}; } }`, 1],
    ["negated English", "a.css", `:not(:lang(en)) .x { ${UPPER}; }`, 1],
    ["English inside :is()", "a.css", `:is(:lang(en), .ar) .x { ${ITALIC}; }`, 1],
    ["two-language :lang()", "a.css", `:lang(en, ar) .x { ${LETTER}; }`, 1],
    ["!important", "a.css", ".x { letter-spacing: 0.1em !important; }", 1],
    ["CSS comment", "a.css", `/* .x { ${ALL} } */ .y { color: red; }`, 0],
    ["commented brace", "a.css", `/* :lang(en) { */ .z { ${UPPER}; }`, 1],
    ["HTML comment", "a.astro", `<!-- <p style="${ITALIC}">x</p> -->`, 0],
    ["style attribute", "a.astro", `<p style="${LETTER}">x</p>`, 1],
    ["Svelte style directive", "a.svelte", '<p style:font-style="italic">x</p>', 1],
    [
      "script comment",
      "a.ts",
      '// el.style.textTransform = "uppercase";\nconst u = "https://x";',
      0,
    ],
    ["script style", "a.ts", 'el.style.textTransform = "uppercase";', 1],
  ])("scanner fixture: %s", (_, file, source, count) => {
    expect(findings(file, source)).toHaveLength(count);
  });

  it("reports the line after a multi-line comment", () => {
    const source = `/* one\ntwo { */\n.x { ${LETTER}; }`;
    expect(findings("a.css", source)).toEqual([`a.css:3 ${LETTER}`]);
  });
});
