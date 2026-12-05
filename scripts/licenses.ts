// Licenses page data and license gate.
// What ships is read from the build itself: licensesIntegration() (astro.config.mjs) records the
// module ids and assets of the client and Worker bundles, and src/pages/licenses.astro calls
// buildLicenses(), which resolves them to packages, cross-checks them against the production
// dependency tree and pnpm-lock.yaml, adds the font and the inlined code, and fails the build on an
// unknown, denied or unallowed LGPL license, or a missing license text. Once dist/ is complete the
// integration fails the build on any WASM file or any trace of an HEVC decoder.
// Node runs this file directly via type stripping: use only erasable TypeScript syntax.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

/** Where the integration leaves the bundle record for the page, relative to the project root. */
const SHIPPED_FILE = "node_modules/.astro/licenses-shipped.json";

// ---------------------------------------------------------------------------------------------
// Policy

/** Licenses allowed for anything that ships (SPDX ids). Anything not listed is unknown. */
const ALLOWED = new Set([
  "0BSD",
  "Apache-2.0",
  "BlueOak-1.0.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "CC0-1.0",
  "ISC",
  "MIT",
  "OFL-1.1",
  "Zlib",
]);

/** GPL, AGPL, SSPL and non-commercial or source-available licenses. */
const DENIED = /^(GPL|AGPL|SSPL)-|-NC(-|$)|noncommercial|commons-clause|^BUSL-|^Elastic-/i;
const LGPL = /^LGPL-/;

/**
 * Packages that may be LGPL, each with the reason it is approved. A listed package also needs a live
 * tool that declares it in `needs.wasm`. Empty in R1: no HEVC decoder ships.
 */
const LGPL_WASM_ALLOWLIST: Readonly<Record<string, string>> = {};

/** Names that mark an HEVC decoder; none may appear in dist/, in a file name or its contents. */
const HEVC_DECODER = /libheif|libde265/i;

interface Inlined {
  readonly package: string;
  /** Packages to resolve through, from the project root, to reach the one that wrote the code. */
  readonly via: readonly string[];
  readonly reason: string;
}

/** Bundler-generated module ids with no file of their own, and the package that writes them. */
const VIRTUAL_MODULES: Readonly<Record<string, Inlined>> = {
  "rolldown/runtime.js": {
    package: "rolldown",
    via: ["astro", "vite"],
    reason: "Runtime helpers the bundler adds to the site's JavaScript.",
  },
  "__vite-browser-external": {
    package: "vite",
    via: ["astro"],
    reason: "An empty stand-in for Node built-in modules in browser code.",
  },
  "vite/preload-helper.js": {
    package: "vite",
    via: ["astro"],
    reason: "Loads a module's dependencies when code is imported on first use.",
  },
};

/** Code that reaches the browser without being a module of the client bundle. */
const INLINED: readonly Inlined[] = [
  {
    package: "astro",
    via: [],
    reason: "The island loader, inlined into every page with an interactive tool.",
  },
  { package: "lucide", via: [], reason: "Icons, inlined into pages as SVG." },
];

interface Link {
  readonly label: string;
  readonly url: string;
}

interface Font {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  /** Files in public/fonts/ that belong to this font. */
  readonly files: RegExp;
  readonly textFile: string;
  readonly sources: readonly Link[];
}

// Our fonts are renamed subsets (Modified Versions under OFL 1.1, condition 3) of IBM Plex Sans
// and IBM Plex Sans Arabic at google/fonts 86aced91de05 (scripts/fonts/build_plex.py):
// the copyright notice and licence text below are IBM's, with the Reserved Font Name "Plex".
const PLEX_COMMIT = "86aced91de05cd4f96a06838124cca45be337b2b";
const PLEX_SOURCE = `https://github.com/google/fonts/blob/${PLEX_COMMIT}/ofl`;

const FONTS: readonly Font[] = [
  {
    name: "Avelqor Sans",
    version: "3.201",
    license: "OFL-1.1",
    files: /^avelqor-sans-latin\.[0-9a-f]{8}\.woff2$/,
    textFile: "public/fonts/OFL.txt",
    sources: [
      {
        label: 'IBM Plex Sans 3.201, the font we subset and renamed (Reserved Font Name "Plex")',
        url: `${PLEX_SOURCE}/ibmplexsans/IBMPlexSans%5Bwdth,wght%5D.ttf`,
      },
      { label: "IBM Plex", url: "https://github.com/IBM/plex" },
    ],
  },
  {
    name: "Avelqor Arabic",
    version: "1.101",
    license: "OFL-1.1",
    files: /^avelqor-arabic-[46]00\.[0-9a-f]{8}\.woff2$/,
    textFile: "public/fonts/OFL.txt",
    sources: [
      {
        label:
          'IBM Plex Sans Arabic 1.101, the font we subset and renamed (Reserved Font Name "Plex")',
        url: `${PLEX_SOURCE}/ibmplexsansarabic/IBMPlexSansArabic-Regular.ttf`,
      },
      { label: "IBM Plex", url: "https://github.com/IBM/plex" },
    ],
  },
];

// ---------------------------------------------------------------------------------------------
// Bundle record (written by the integration, read by the page)

interface ShippedAsset {
  /** Path in dist/, e.g. `_astro/zip.wzu0JuX7.js`. */
  readonly fileName: string;
  /** Source file, relative to the project root, `/`-separated. */
  readonly source: string;
}

export interface Shipped {
  /** Module ids of every client and Worker chunk: root-relative paths, or virtual ids. */
  readonly modules: readonly string[];
  readonly assets: readonly ShippedAsset[];
}

const posix = (path: string): string => path.split(sep).join("/").replaceAll("\\", "/");

/** A module id relative to the root when it is a file under it; otherwise the bare virtual id. */
function normalizeId(id: string, root: string): string {
  const path = id.replace(/^\0/, "").replace(/\?.*$/, "");
  if (!isAbsolute(path)) return path;
  const rel = posix(relative(root, path));
  return rel.startsWith("../") ? posix(path) : rel;
}

/** The package and its directory, from the last node_modules/ segment of a path. */
function packageOf(path: string): { name: string; dir: string } | null {
  const marker = "node_modules/";
  const at = path.lastIndexOf(marker);
  if (at === -1) return null;
  const parts = path.slice(at + marker.length).split("/");
  const count = parts[0]?.startsWith("@") ? 2 : 1;
  const nameParts = parts.slice(0, count);
  if (nameParts.length < count || nameParts.some((part) => part === "")) return null;
  const name = nameParts.join("/");
  return { name, dir: path.slice(0, at + marker.length) + name };
}

/** Files under dir, `/`-separated and relative to it, sorted. */
function walk(dir: string, prefix = ""): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true })
    .flatMap((entry) => {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      return entry.isDirectory() ? walk(dir, path) : [path];
    })
    .sort(compare);
}

/** No WASM in R1, and no file named after or containing an HEVC decoder. */
export function distIssues(outDir: string): string[] {
  const issues: string[] = [];
  for (const file of walk(outDir)) {
    if (file.toLowerCase().endsWith(".wasm")) {
      issues.push(`dist/${file}: no WASM file may ship in R1`);
    }
    if (HEVC_DECODER.test(file)) {
      issues.push(`dist/${file}: its name names an HEVC decoder, which no build may ship`);
    } else if (HEVC_DECODER.test(readFileSync(join(outDir, file), "latin1"))) {
      issues.push(
        `dist/${file}: contains "libheif" or "libde265"; no build may ship an HEVC decoder`,
      );
    }
  }
  return issues;
}

interface OutputChunk {
  readonly type: "chunk";
  readonly fileName: string;
  readonly moduleIds: readonly string[];
}
interface OutputAsset {
  readonly type: "asset";
  readonly fileName: string;
  readonly originalFileNames: readonly string[];
}
interface BundleContext {
  readonly environment?: { readonly name: string };
}

/**
 * Records the client and Worker bundles for the page (SHIPPED_FILE), deleted when a build starts
 * so a stale record can't be read, and checks dist/ with distIssues() when the build is done.
 */
export function licensesIntegration(): AstroIntegration {
  let root = process.cwd();
  const modules = new Set<string>();
  const assets = new Map<string, ShippedAsset>();
  const file = () => join(root, SHIPPED_FILE);

  const plugin = {
    name: "avelqor:licenses",
    generateBundle(
      this: BundleContext,
      _options: unknown,
      bundle: Record<string, OutputChunk | OutputAsset>,
    ) {
      // The prerender bundle runs at build time only; the browser gets the client and Worker ones.
      if (this.environment && this.environment.name !== "client") return;
      for (const output of Object.values(bundle)) {
        if (output.type === "chunk") {
          for (const id of output.moduleIds) modules.add(normalizeId(id, root));
          continue;
        }
        for (const source of output.originalFileNames) {
          const asset = {
            fileName: output.fileName,
            source: normalizeId(join(root, source), root),
          };
          assets.set(`${asset.fileName}\n${asset.source}`, asset);
        }
      }
      const shipped: Shipped = {
        modules: [...modules].sort(compare),
        assets: [...assets.keys()].sort(compare).flatMap((key) => assets.get(key) ?? []),
      };
      mkdirSync(dirname(file()), { recursive: true });
      writeFileSync(file(), `${JSON.stringify(shipped, null, 2)}\n`);
    },
  };

  return {
    name: "avelqor:licenses",
    hooks: {
      "astro:config:setup": ({ command, updateConfig }) => {
        if (command !== "build") return;
        updateConfig({ vite: { plugins: [plugin], worker: { plugins: () => [plugin] } } });
      },
      "astro:config:done": ({ config }) => {
        root = fileURLToPath(config.root);
      },
      "astro:build:start": () => {
        modules.clear();
        assets.clear();
        rmSync(file(), { force: true });
      },
      "astro:build:done": ({ dir }) => {
        const issues = distIssues(fileURLToPath(dir));
        if (issues.length > 0) {
          throw new Error(`License gate failed:\n- ${issues.join("\n- ")}`);
        }
      },
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The gate

interface LicenseText {
  /** Where the text comes from: a file of the package, or a path in this repo. */
  readonly file: string;
  readonly text: string;
}

export interface LicenseEntry {
  /** Anchor on the page. */
  readonly id: string;
  readonly name: string;
  readonly version: string;
  /** Exactly as the package or font declares it. */
  readonly license: string;
  readonly kind: "package" | "font";
  /** Why it reaches the browser. */
  readonly shipped: readonly string[];
  readonly sources: readonly Link[];
  readonly texts: readonly LicenseText[];
}

export interface GateInput {
  readonly root: string;
  /** Null when the integration left no record. */
  readonly shipped: Shipped | null;
  /** `needs.wasm` of every live tool. */
  readonly wasm: readonly string[];
  readonly lgplAllowlist?: Readonly<Record<string, string>>;
  readonly fonts?: readonly Font[];
  readonly inlined?: readonly Inlined[];
}

export interface GateResult {
  readonly entries: readonly LicenseEntry[];
  readonly issues: readonly string[];
}

/** Code point order, so the output doesn't depend on ICU locale data. */
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

type Verdict = "allowed" | "lgpl" | "unknown" | "denied";
const RANK: Readonly<Record<Verdict, number>> = { allowed: 0, lgpl: 1, unknown: 2, denied: 3 };

/** Classifies an SPDX expression: AND takes its worst part, OR its best. */
export function classifyLicense(expression: string): Verdict {
  const tokens = expression.match(/\(|\)|[^\s()]+/g) ?? [];
  let at = 0;
  const keyword = (word: string) => tokens[at]?.toUpperCase() === word;
  const id = (): Verdict => {
    const token = tokens[at++];
    if (token === "(") {
      const inner = or();
      return tokens[at++] === ")" ? inner : "unknown";
    }
    if (token === undefined || /^(AND|OR|WITH)$/i.test(token)) return "unknown";
    // An exception (`WITH …`) only adds permissions to the license before it.
    if (keyword("WITH")) at += 2;
    const name = token.replace(/\+$/, "");
    if (DENIED.test(name)) return "denied";
    if (LGPL.test(name)) return "lgpl";
    return ALLOWED.has(name) ? "allowed" : "unknown";
  };
  const and = (): Verdict => {
    let worst = id();
    while (keyword("AND")) {
      at++;
      const next = id();
      if (RANK[next] > RANK[worst]) worst = next;
    }
    return worst;
  };
  const or = (): Verdict => {
    let best = and();
    while (keyword("OR")) {
      at++;
      const next = and();
      if (RANK[next] < RANK[best]) best = next;
    }
    return best;
  };
  if (tokens.length === 0) return "unknown";
  const verdict = or();
  return at === tokens.length ? verdict : "unknown";
}

interface PackageJson {
  readonly name?: string;
  readonly version?: string;
  readonly license?: unknown;
  readonly repository?: unknown;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

const readJson = (path: string): PackageJson =>
  JSON.parse(readFileSync(path, "utf8")) as PackageJson;
const normalizeText = (text: string): string => `${text.replace(/\r\n?/g, "\n").trimEnd()}\n`;

/** Node's lookup: node_modules/<name> in the directory and each parent. Real path, or null. */
function resolvePackage(fromDir: string, name: string): string | null {
  let dir = fromDir;
  for (;;) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return realpathSync(candidate);
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** Real paths of every package reachable from the root's `dependencies` (not devDependencies). */
function productionTree(root: string): Set<string> {
  const seen = new Set<string>();
  const visit = (dir: string, deps: readonly string[]) => {
    for (const name of deps) {
      const found = resolvePackage(dir, name);
      if (!found || seen.has(found)) continue;
      seen.add(found);
      const pkg = readJson(join(found, "package.json"));
      visit(found, [
        ...Object.keys(pkg.dependencies ?? {}),
        ...Object.keys(pkg.optionalDependencies ?? {}),
        ...Object.keys(pkg.peerDependencies ?? {}),
      ]);
    }
  };
  visit(root, Object.keys(readJson(join(root, "package.json")).dependencies ?? {}));
  return seen;
}

/** Versions of the root's direct dependencies in pnpm-lock.yaml (lockfile v9), peer suffix cut. */
export function lockedVersions(lockfile: string): Map<string, string> {
  const versions = new Map<string, string>();
  const text = lockfile.replace(/\r\n?/g, "\n");
  const importer = text.match(/\nimporters:\n\n {2}\.:\n((?: {4}.*\n|\n)*)/)?.[1] ?? "";
  const deps = importer.match(/^ {4}dependencies:\n((?: {6}.*\n)*)/m)?.[1] ?? "";
  for (const [, name, version] of deps.matchAll(
    /^ {6}'?([^\s':]+)'?:\n {8}specifier: .*\n {8}version: (\S+)/gm,
  )) {
    if (name && version) versions.set(name, version.replace(/\(.*$/, ""));
  }
  return versions;
}

const LICENSE_FILE = /^(licen[cs]e|copying)([-.].*)?$/i;

function licenseTexts(dir: string): LicenseText[] {
  return readdirSync(dir)
    .filter((name) => LICENSE_FILE.test(name))
    .sort(compare)
    .map((name) => ({ file: name, text: normalizeText(readFileSync(join(dir, name), "utf8")) }));
}

const anchor = (name: string): string =>
  name
    .replace(/^@/, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .toLowerCase();

/** The npm tarball of the exact version: the source as published. */
const tarball = (name: string, version: string): Link => ({
  label: `${name}-${version}.tgz (npm)`,
  url: `https://registry.npmjs.org/${name}/-/${name.split("/").pop()}-${version}.tgz`,
});

function repositoryLink(repository: unknown): Link | null {
  const raw =
    typeof repository === "string"
      ? repository
      : repository && typeof repository === "object" && "url" in repository
        ? repository.url
        : null;
  if (typeof raw !== "string") return null;
  const url = raw
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/^github:/, "https://github.com/")
    .replace(/\.git$/, "");
  if (/^[\w.-]+\/[\w.-]+$/.test(url)) {
    return { label: "Repository", url: `https://github.com/${url}` };
  }
  return url.startsWith("https://") ? { label: "Repository", url } : null;
}

const BUNDLED = "Part of the site's JavaScript.";

/** Every shipped entry and every gate failure, sorted. Reads files; no other side effects. */
export function collectLicenses(input: GateInput): GateResult {
  const {
    root,
    shipped,
    wasm,
    lgplAllowlist = LGPL_WASM_ALLOWLIST,
    fonts = FONTS,
    inlined = INLINED,
  } = input;
  if (!shipped) {
    return {
      entries: [],
      issues: [
        `no bundle record at ${SHIPPED_FILE}: is licensesIntegration() in astro.config.mjs?`,
      ],
    };
  }
  const issues: string[] = [];

  // Package directory (real path) → why it ships.
  const packages = new Map<string, Set<string>>();
  const ship = (dir: string, reason: string) => {
    packages.set(dir, (packages.get(dir) ?? new Set<string>()).add(reason));
  };
  const viaRoot = (chain: readonly string[], name: string): string | null => {
    let dir: string | null = root;
    for (const step of [...chain, name]) dir = dir === null ? null : resolvePackage(dir, step);
    return dir;
  };

  for (const id of shipped.modules) {
    const pkg = packageOf(id);
    if (pkg) {
      ship(realpathSync(isAbsolute(pkg.dir) ? pkg.dir : join(root, pkg.dir)), BUNDLED);
      continue;
    }
    if (id.startsWith("src/")) continue;
    const virtual = VIRTUAL_MODULES[id];
    const dir = virtual ? viaRoot(virtual.via, virtual.package) : null;
    if (virtual && dir) ship(dir, virtual.reason);
    else {
      issues.push(
        `module "${id}": not a package, not under src/ and not a known bundler module (VIRTUAL_MODULES)`,
      );
    }
  }
  for (const extra of inlined) {
    const dir = viaRoot(extra.via, extra.package);
    if (dir) ship(dir, extra.reason);
    else issues.push(`${extra.package}: listed as inlined code but not installed`);
  }

  const production = productionTree(root);
  const lockPath = join(root, "pnpm-lock.yaml");
  const locked = existsSync(lockPath)
    ? lockedVersions(readFileSync(lockPath, "utf8"))
    : new Map<string, string>();
  const direct = new Set(Object.keys(readJson(join(root, "package.json")).dependencies ?? {}));
  const marked = new Set(wasm);
  const entries: LicenseEntry[] = [];

  for (const [dir, reasons] of packages) {
    const pkg = readJson(join(dir, "package.json"));
    const name = pkg.name ?? posix(dir);
    const version = pkg.version ?? "";
    const where = `${name}@${version}`;
    const license = typeof pkg.license === "string" ? pkg.license.trim() : "";

    if (!production.has(dir)) {
      issues.push(
        `${where}: ships to the browser but is not in the production dependency tree (a devDependency?)`,
      );
    }
    if (direct.has(name) && locked.get(name) !== version) {
      issues.push(
        `${where}: pnpm-lock.yaml has ${locked.get(name) ?? "no entry"}, the page would show ${version}`,
      );
    }
    const verdict = license ? classifyLicense(license) : "unknown";
    if (verdict === "unknown") issues.push(`${where}: unknown license "${license || "(none)"}"`);
    if (verdict === "denied") {
      issues.push(`${where}: denied license "${license}" (GPL, AGPL, SSPL or non-commercial)`);
    }
    if (verdict === "lgpl") {
      if (!lgplAllowlist[name]) {
        issues.push(
          `${where}: ${license} is not in LGPL_WASM_ALLOWLIST, which is empty in R1; an LGPL package needs an explicit approval`,
        );
      } else if (!marked.has(name)) {
        issues.push(
          `${where}: ${license} is allowed only as a separate WASM file, and no live tool declares it in needs.wasm`,
        );
      }
    }
    const texts = licenseTexts(dir);
    if (texts.length === 0) {
      issues.push(`${where}: no license text (LICENSE, LICENCE or COPYING) in the package`);
    }
    const repo = repositoryLink(pkg.repository);
    entries.push({
      id: anchor(name),
      name,
      version,
      license: license || "(none)",
      kind: "package",
      shipped: [...reasons].sort(compare),
      sources: [tarball(name, version), ...(repo ? [repo] : [])],
      texts,
    });
  }

  for (const name of [...marked].sort(compare)) {
    if (!entries.some((entry) => entry.name === name)) {
      issues.push(`needs.wasm names "${name}", but nothing from that package ships`);
    }
  }

  const fontDir = join(root, "public", "fonts");
  const fontFiles = existsSync(fontDir)
    ? readdirSync(fontDir)
        .filter((name) => /\.(woff2?|ttf|otf)$/i.test(name))
        .sort(compare)
    : [];
  for (const file of fontFiles) {
    if (!fonts.some((font) => font.files.test(file))) {
      issues.push(`public/fonts/${file}: not declared in FONTS (scripts/licenses.ts)`);
    }
  }
  for (const font of fonts) {
    const where = `${font.name} ${font.version} (font)`;
    if (!fontFiles.some((file) => font.files.test(file))) {
      issues.push(`${where}: no matching file in public/fonts/`);
    }
    const verdict = classifyLicense(font.license);
    if (verdict !== "allowed") issues.push(`${where}: ${verdict} license "${font.license}"`);
    const textPath = join(root, font.textFile);
    const texts = existsSync(textPath)
      ? [{ file: font.textFile, text: normalizeText(readFileSync(textPath, "utf8")) }]
      : [];
    if (texts.length === 0) issues.push(`${where}: no license text at ${font.textFile}`);
    entries.push({
      id: anchor(font.name),
      name: font.name,
      version: font.version,
      license: font.license,
      kind: "font",
      shipped: ["The site's font, self-hosted."],
      sources: font.sources,
      texts,
    });
  }

  entries.sort(
    (a, b) => compare(a.name.toLowerCase(), b.name.toLowerCase()) || compare(a.name, b.name),
  );
  return { entries, issues: [...new Set(issues)].sort(compare) };
}

function readShipped(root: string): Shipped | null {
  const file = join(root, SHIPPED_FILE);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Shipped) : null;
}

/** The page's data; throws, failing the build, with every gate failure. */
export function buildLicenses(root: string, wasm: readonly string[]): readonly LicenseEntry[] {
  const { entries, issues } = collectLicenses({ root, shipped: readShipped(root), wasm });
  if (issues.length > 0) {
    throw new Error(`License gate failed:\n- ${issues.join("\n- ")}`);
  }
  return entries;
}
