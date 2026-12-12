// WCAG 2.x contrast computed from the token values in tokens.css (§10.2). Used by
// tokens.test.ts and the design preview (src/pages/dev/_components.astro).
// Supported token syntax: #rgb, #rrggbb, var(--x), color-mix(in srgb, A p%, B q%).
// Anything else throws, so a new syntax cannot slip past the check.
// tokens.css has a light :root and two dark blocks: the system one,
// `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {…} }`, and the explicit
// `:root[data-theme="dark"] {…}`. Both must exist and hold identical declarations.

export type Rgb = readonly [number, number, number];
export type Tokens = ReadonlyMap<string, string>;

/** Light tokens, and the same map with the dark block applied on top. */
export interface Themes {
  readonly light: Tokens;
  readonly dark: Tokens;
}

/** The declarations of the two dark blocks, in source order. */
export interface DarkBlocks {
  readonly system: Tokens;
  readonly explicit: Tokens;
}

export const SCHEMES = ["light", "dark"] as const;

const RAW_COLOR = /^(#|color-mix\()/;
const COLOR_VALUE = /^(#|var\(|color-mix\()/;
const SYSTEM_DARK_MEDIA = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/;
const SYSTEM_DARK_ROOT = /:root:not\(\[data-theme=(["']?)light\1\]\)\s*\{/;
const EXPLICIT_DARK_ROOT = /:root\[data-theme=(["']?)dark\1\]\s*\{/;

/** A token whose value is a color, directly or through var() references. */
export function isColorToken(
  tokens: Tokens,
  name: string,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  const value = tokens.get(name);
  if (value === undefined) return false;
  if (RAW_COLOR.test(value)) return true;
  const ref = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  return ref !== undefined && !seen.has(ref) && isColorToken(tokens, ref, new Set([...seen, name]));
}

function declarations(css: string): [string, string][] {
  return [...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name = "", value = ""]) => [
    name,
    value.replace(/\s+/g, " ").trim(),
  ]);
}

/** The body of the block whose opening brace ends at `open`, and the index after its closing brace. */
function block(css: string, open: number): { body: string; end: number } {
  let depth = 1;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return { body: css.slice(open, i), end: i + 1 };
  }
  throw new Error("Unclosed block");
}

/** The body of the first block opened by `pattern`, and `css` without that block. */
function extract(css: string, pattern: RegExp): { body: string; rest: string } | undefined {
  const match = pattern.exec(css);
  if (!match) return undefined;
  const { body, end } = block(css, match.index + match[0].length);
  return { body, rest: css.slice(0, match.index) + css.slice(end) };
}

function overrides(css: string, where: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const [name, value] of declarations(css)) {
    if (map.has(name)) throw new Error(`${name} is declared twice in the ${where} dark block`);
    map.set(name, value);
  }
  return map;
}

/** Splits tokens.css into the CSS outside the dark blocks and the two dark blocks. */
function split(css: string): DarkBlocks & { lightCss: string } {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const media = extract(code, SYSTEM_DARK_MEDIA);
  if (!media) {
    throw new Error("Missing the system dark block (@media (prefers-color-scheme: dark))");
  }
  const systemRoot = extract(media.body, SYSTEM_DARK_ROOT);
  // Undefined (no such rule) also fails: nothing else may sit inside the media query.
  if (systemRoot?.rest.trim() !== "") {
    throw new Error('The system dark block must hold only :root:not([data-theme="light"]) {…}');
  }
  const explicit = extract(media.rest, EXPLICIT_DARK_ROOT);
  if (!explicit) throw new Error('Missing the explicit dark block (:root[data-theme="dark"])');
  return {
    lightCss: explicit.rest,
    system: overrides(systemRoot.body, "system"),
    explicit: overrides(explicit.body, "explicit"),
  };
}

/** The system and explicit dark blocks of tokens.css, for the equality test. */
export function darkBlocks(css: string): DarkBlocks {
  const { system, explicit } = split(css);
  return { system, explicit };
}

export function parseTokens(css: string): Themes {
  const { lightCss: code, system, explicit } = split(css);
  const names = new Set([...system.keys(), ...explicit.keys()]);
  const differing = [...names].filter((name) => system.get(name) !== explicit.get(name));
  if (differing.length > 0) {
    throw new Error(`The dark blocks differ in ${differing.join(", ")}`);
  }

  const light = new Map<string, string>();
  for (const [name, value] of declarations(code)) {
    const existing = light.get(name);
    if (existing !== undefined) {
      // Only motion tokens are redeclared (reduced-motion overrides); colors are declared once.
      if (COLOR_VALUE.test(existing) || COLOR_VALUE.test(value)) {
        throw new Error(`${name} is declared twice`);
      }
      continue;
    }
    light.set(name, value);
  }

  const dark = new Map(light);
  const overridden = new Set<string>();
  for (const [name, value] of system) {
    if (!isColorToken(light, name)) throw new Error(`${name} in dark is not a light color token`);
    overridden.add(name);
    dark.set(name, value);
  }
  // Raw colors must all have a dark value; var() aliases (--focus) follow their target.
  for (const [name, value] of light) {
    if (RAW_COLOR.test(value) && !overridden.has(name)) {
      throw new Error(`${name} has no dark value`);
    }
  }
  return { light, dark };
}

function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === "(") depth++;
    else if (char === ")") depth--;
    else if (char === "," && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts;
}

function parseHex(hex: string): Rgb {
  const digits = hex.length === 3 ? [...hex].map((d) => d + d).join("") : hex;
  return [0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16) / 255) as unknown as Rgb;
}

export function resolve(tokens: Tokens, value: string, seen: ReadonlySet<string> = new Set()): Rgb {
  const v = value.trim();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex?.[1] !== undefined) return parseHex(hex[1]);

  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  if (ref?.[1] !== undefined) {
    const name = ref[1];
    if (seen.has(name)) throw new Error(`Cycle through ${name}`);
    const target = tokens.get(name);
    if (target === undefined) throw new Error(`Unknown token ${name}`);
    return resolve(tokens, target, new Set([...seen, name]));
  }

  const mix = /^color-mix\((.*)\)$/s.exec(v);
  if (mix?.[1] !== undefined) {
    const [space, first, second, ...rest] = splitTopLevel(mix[1]);
    if (space !== "in srgb" || first === undefined || second === undefined || rest.length > 0) {
      throw new Error(`Unsupported color-mix: ${v}`);
    }
    const a = splitPercentage(first);
    const b = splitPercentage(second);
    let pa = a.percent;
    let pb = b.percent;
    if (pa === undefined && pb === undefined) [pa, pb] = [50, 50];
    else if (pa === undefined) pa = 100 - (pb ?? 0);
    else if (pb === undefined) pb = 100 - pa;
    if (pb === undefined || Math.abs(pa + pb - 100) > 1e-9) {
      throw new Error(`color-mix percentages must sum to 100%: ${v}`);
    }
    const ca = resolve(tokens, a.color, seen);
    const cb = resolve(tokens, b.color, seen);
    const wa = pa / 100;
    const wb = pb / 100;
    return [ca[0] * wa + cb[0] * wb, ca[1] * wa + cb[1] * wb, ca[2] * wa + cb[2] * wb];
  }

  throw new Error(`Unsupported color syntax: ${v}`);
}

function splitPercentage(part: string): { color: string; percent: number | undefined } {
  const match = /^(.+?)\s+(\d+(?:\.\d+)?)%$/.exec(part);
  if (match?.[1] === undefined || match[2] === undefined)
    return { color: part, percent: undefined };
  return { color: match[1], percent: Number(match[2]) };
}

/** `#rrggbb`, each channel rounded to the nearest 8-bit value. */
export const toHex = (rgb: Rgb): string =>
  `#${rgb
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(fg: Rgb, bg: Rgb): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export const ratioOf = (tokens: Tokens, fg: string, bg: string): number =>
  contrast(resolve(tokens, `var(${fg})`), resolve(tokens, `var(${bg})`));

// Every pair used by components, checked in light and dark. TEXT = normal text (4.5:1); UI = borders and focus (3:1).
export const TEXT = 4.5;
const UI = 3;

export interface Pair {
  fg: string;
  bg: string;
  min: number;
}

const cross = (fgs: string[], bgs: string[], min: number): Pair[] =>
  fgs.flatMap((fg) => bgs.map((bg) => ({ fg, bg, min })));

// The page, both ends of the card gradient (equal in light mode) and the tint.
export const SURFACES = ["--paper", "--surface-top", "--surface", "--tint"];
const CARDS = ["--surface-top", "--surface"];

export const PAIRS: Pair[] = [
  ...cross(["--ink", "--muted"], SURFACES, TEXT),
  ...cross(["--danger", "--success", "--warning"], ["--paper", ...CARDS], TEXT),
  // Primary button: the accent fill and its hover.
  ...cross(["--on-accent"], ["--accent", "--accent-hover"], TEXT),
  // Selected chip, tab or segment, and selected text: inverted.
  ...cross(["--on-selected"], ["--selected"], TEXT),
  // Skip link.
  ...cross(["--paper"], ["--ink"], TEXT),
  // Input borders, the focus ring, and the selected fill next to its unselected neighbors
  // (Field `segmented`).
  ...cross(["--border-input", "--focus", "--selected"], SURFACES, UI),
  // The primary-button fill on the page and on cards.
  ...cross(["--accent", "--accent-hover"], ["--paper", ...CARDS], UI),
  // Text compare: text on the line fills and word marks, line numbers and signs on the fills.
  ...cross(
    ["--ink"],
    ["--diff-removed-bg", "--diff-removed-mark", "--diff-added-bg", "--diff-added-mark"],
    TEXT,
  ),
  ...cross(["--muted"], ["--diff-removed-bg", "--diff-added-bg"], TEXT),
  ...cross(["--danger"], ["--diff-removed-bg"], TEXT),
  ...cross(["--success"], ["--diff-added-bg"], TEXT),
  // Chart bars sit on the results card.
  ...cross(["--chart-neutral", "--chart-result"], CARDS, UI),
  // Category icons on their plate, the page and the card.
  ...["finance", "business", "image", "qr", "developer", "text", "pdf", "time", "school"].flatMap(
    (id) => cross([`--cat-${id}-icon`], [`--cat-${id}-bg`, "--paper", ...CARDS], UI),
  ),
];

export const violations = (tokens: Tokens, pairs: Pair[]): Pair[] =>
  pairs.filter(({ fg, bg, min }) => ratioOf(tokens, fg, bg) < min);
