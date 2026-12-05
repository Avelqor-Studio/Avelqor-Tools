import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  classifyLicense,
  collectLicenses,
  distIssues,
  type GateInput,
  lockedVersions,
  type Shipped,
} from "./licenses";

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A temporary directory from path → content. */
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "licenses-"));
  dirs.push(root);
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
}

interface FakePackage {
  readonly license?: string;
  readonly text?: string | null;
  /** Listed in devDependencies instead of dependencies. */
  readonly dev?: boolean;
  readonly locked?: string;
}

/** A project with the given packages installed and shipped (one module each), version 1.0.0. */
function project(packages: Record<string, FakePackage>): GateInput {
  const files: Record<string, string> = {};
  const deps: Record<string, string> = {};
  const devDeps: Record<string, string> = {};
  let lock = "lockfileVersion: '9.0'\n\nimporters:\n\n  .:\n    dependencies:\n";
  for (const [name, pkg] of Object.entries(packages)) {
    (pkg.dev ? devDeps : deps)[name] = "1.0.0";
    files[`node_modules/${name}/package.json`] = JSON.stringify({
      name,
      version: "1.0.0",
      ...(pkg.license === undefined ? {} : { license: pkg.license }),
      repository: `github:example/${name}`,
    });
    files[`node_modules/${name}/index.js`] = "export {};";
    if (pkg.text !== null)
      files[`node_modules/${name}/LICENSE`] = pkg.text ?? `${name} license\r\n`;
    if (!pkg.dev) {
      lock += `      ${name}:\n        specifier: 1.0.0\n        version: ${pkg.locked ?? "1.0.0"}\n`;
    }
  }
  files["package.json"] = JSON.stringify({ dependencies: deps, devDependencies: devDeps });
  files["pnpm-lock.yaml"] = `${lock}\npackages:\n`;
  const root = tree(files);
  const shipped: Shipped = {
    modules: [...Object.keys(packages).map((name) => `node_modules/${name}/index.js`), "src/a.ts"],
    assets: [],
  };
  return { root, shipped, wasm: [], fonts: [], inlined: [] };
}

const issuesOf = (input: GateInput) => collectLicenses(input).issues;

describe("license gate", () => {
  it("passes permissive packages and lists them with version, license, source and text", () => {
    const { entries, issues } = collectLicenses(project({ beta: { license: "MIT" }, alpha: {} }));
    expect(issues).toEqual(['alpha@1.0.0: unknown license "(none)"']);
    const beta = entries.find((entry) => entry.name === "beta");
    expect(beta).toEqual({
      id: "beta",
      name: "beta",
      version: "1.0.0",
      license: "MIT",
      kind: "package",
      shipped: ["Part of the site's JavaScript."],
      sources: [
        {
          label: "beta-1.0.0.tgz (npm)",
          url: "https://registry.npmjs.org/beta/-/beta-1.0.0.tgz",
        },
        { label: "Repository", url: "https://github.com/example/beta" },
      ],
      texts: [{ file: "LICENSE", text: "beta license\n" }],
    });
  });

  it("fails a denied dependency (GPL), naming the package and the reason", () => {
    expect(
      issuesOf(project({ evil: { license: "GPL-3.0-only" }, ok: { license: "MIT" } })),
    ).toEqual(['evil@1.0.0: denied license "GPL-3.0-only" (GPL, AGPL, SSPL or non-commercial)']);
  });

  it.each([
    "AGPL-3.0-or-later",
    "SSPL-1.0",
    "CC-BY-NC-4.0",
    "PolyForm-Noncommercial-1.0.0",
    "BUSL-1.1",
  ])("fails %s as denied", (license) => {
    expect(issuesOf(project({ pkg: { license } }))).toEqual([
      `pkg@1.0.0: denied license "${license}" (GPL, AGPL, SSPL or non-commercial)`,
    ]);
  });

  it.each(["SEE LICENSE IN LICENSE.md", "UNLICENSED", "Custom"])(
    "fails an unknown license (%s)",
    (license) => {
      expect(issuesOf(project({ pkg: { license } }))).toEqual([
        `pkg@1.0.0: unknown license "${license}"`,
      ]);
    },
  );

  it("fails a package without a license text", () => {
    expect(issuesOf(project({ bare: { license: "MIT", text: null } }))).toEqual([
      "bare@1.0.0: no license text (LICENSE, LICENCE or COPYING) in the package",
    ]);
  });

  it("fails LGPL that isn't on the allowlist, which is empty in R1", () => {
    const input = { ...project({ codec: { license: "LGPL-3.0" } }), wasm: ["codec"] };
    expect(issuesOf(input)).toEqual([
      "codec@1.0.0: LGPL-3.0 is not in LGPL_WASM_ALLOWLIST, which is empty in R1; an LGPL package needs an explicit approval",
    ]);
  });

  it("fails allowlisted LGPL without the WASM mark (needs.wasm)", () => {
    const input = {
      ...project({ codec: { license: "LGPL-3.0" } }),
      lgplAllowlist: { codec: "test" },
    };
    expect(issuesOf(input)).toEqual([
      "codec@1.0.0: LGPL-3.0 is allowed only as a separate WASM file, and no live tool declares it in needs.wasm",
    ]);
  });

  it("passes allowlisted LGPL with the WASM mark", () => {
    const input = {
      ...project({ codec: { license: "LGPL-3.0-or-later" } }),
      lgplAllowlist: { codec: "test" },
      wasm: ["codec"],
    };
    expect(issuesOf(input)).toEqual([]);
  });

  it("fails a needs.wasm entry when nothing from that package ships", () => {
    const input = { ...project({ ok: { license: "MIT" } }), wasm: ["missing"] };
    expect(issuesOf(input)).toEqual([
      'needs.wasm names "missing", but nothing from that package ships',
    ]);
  });

  it("fails a shipped devDependency and a lockfile version that differs from the page", () => {
    expect(
      issuesOf(
        project({ tool: { license: "MIT", dev: true }, lib: { license: "MIT", locked: "0.9.0" } }),
      ),
    ).toEqual([
      "lib@1.0.0: pnpm-lock.yaml has 0.9.0, the page would show 1.0.0",
      "tool@1.0.0: ships to the browser but is not in the production dependency tree (a devDependency?)",
    ]);
  });

  it("fails a module that is neither a package, nor ours, nor a known bundler module", () => {
    const input = project({ ok: { license: "MIT" } });
    const shipped = input.shipped as Shipped;
    expect(
      issuesOf({ ...input, shipped: { ...shipped, modules: [...shipped.modules, "\0weird"] } }),
    ).toEqual([
      'module "\0weird": not a package, not under src/ and not a known bundler module (VIRTUAL_MODULES)',
    ]);
  });

  it("fails without a bundle record", () => {
    expect(issuesOf({ ...project({}), shipped: null })).toEqual([
      "no bundle record at node_modules/.astro/licenses-shipped.json: is licensesIntegration() in astro.config.mjs?",
    ]);
  });

  it("gives the same output on two runs, sorted and deduplicated", () => {
    const input = project({
      zeta: { license: "ISC" },
      Alpha: { license: "MIT" },
      mid: { license: "0BSD" },
    });
    const shipped = input.shipped as Shipped;
    const twice = {
      ...input,
      shipped: { ...shipped, modules: [...shipped.modules, ...shipped.modules] },
    };
    const first = collectLicenses(twice);
    const second = collectLicenses(twice);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(first.entries.map((entry) => entry.name)).toEqual(["Alpha", "mid", "zeta"]);
  });
});

describe("classifyLicense", () => {
  it.each([
    ["MIT", "allowed"],
    ["(MIT OR GPL-3.0-only)", "allowed"],
    ["MIT AND GPL-2.0-only", "denied"],
    ["Apache-2.0 AND LGPL-3.0-or-later", "lgpl"],
    ["Apache-2.0 WITH LLVM-exception", "allowed"],
    ["LGPL-2.1+", "lgpl"],
    ["MIT AND", "unknown"],
    ["", "unknown"],
  ])("%s → %s", (expression, verdict) => {
    expect(classifyLicense(expression)).toBe(verdict);
  });
});

describe("dist/ check", () => {
  it("fails any WASM file and any file named after or containing an HEVC decoder", () => {
    const dist = tree({
      "index.html": "<p>ok</p>",
      "_astro/x.wasm": "\0asm",
      "_astro/libheif-abc.js": "export {};",
      "_astro/glue.js": "// libde265 inside",
    });
    expect(distIssues(dist)).toEqual([
      'dist/_astro/glue.js: contains "libheif" or "libde265"; no build may ship an HEVC decoder',
      "dist/_astro/libheif-abc.js: its name names an HEVC decoder, which no build may ship",
      "dist/_astro/x.wasm: no WASM file may ship in R1",
    ]);
  });

  it("passes a clean dist/", () => {
    expect(distIssues(tree({ "index.html": "<p>HEIC photos are refused.</p>" }))).toEqual([]);
  });
});

describe("on the repo", () => {
  const root = process.cwd();

  it("lists the Avelqor fonts and the inlined astro and lucide with no gate failure", () => {
    const { entries, issues } = collectLicenses({
      root,
      shipped: { modules: [], assets: [] },
      wasm: [],
    });
    expect(issues).toEqual([]);
    expect(entries.map(({ name, license }) => `${name} ${license}`)).toEqual([
      "astro MIT",
      "Avelqor Arabic OFL-1.1",
      "Avelqor Sans OFL-1.1",
      "lucide ISC",
    ]);
    // Renamed subsets of IBM Plex: IBM's notice with the Reserved Font Name travels along.
    for (const name of ["Avelqor Sans", "Avelqor Arabic"]) {
      const font = entries.find((entry) => entry.name === name);
      expect(font?.texts[0]?.text, name).toContain("SIL OPEN FONT LICENSE Version 1.1");
      expect(font?.texts[0]?.text, name).toContain('Reserved Font Name "Plex"');
      expect(font?.sources.map((source) => source.url).join(" "), name).toContain(
        "86aced91de05cd4f96a06838124cca45be337b2b",
      );
    }
  });

  it("reads the root's versions from pnpm-lock.yaml, peer suffixes cut", () => {
    const locked = lockedVersions(readFileSync(join(root, "pnpm-lock.yaml"), "utf8"));
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    expect(Object.fromEntries(locked)).toEqual(pkg.dependencies);
  });
});
