// Node runs this file directly via type stripping: use only erasable TypeScript syntax
// (no enums, namespaces or parameter properties) and `import type` for types.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import type { CategoryId, Release } from "../src/tools/types.ts";
import { CATEGORY_IDS } from "../src/tools/types.ts";

// Tool scaffold.
// Usage: `pnpm new-tool <id> --category <hub> [--release 1|2|3]`

const TEMPLATES = "scripts/templates/tool";
// Starts with a letter so the island's component name is a valid identifier.
const ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const RELEASES: readonly string[] = ["1", "2", "3"];

function fail(message: string): never {
  console.error(`new-tool: ${message}`);
  console.error("usage: pnpm new-tool <id> --category <hub> [--release 1|2|3]");
  process.exit(1);
}

function pascalCase(id: string): string {
  return id
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    category: { type: "string" },
    release: { type: "string", default: "1" },
  },
});

const [id, ...extra] = positionals;
const categories: readonly string[] = CATEGORY_IDS;
if (id === undefined || extra.length > 0) fail("expected exactly one tool id");
if (!ID.test(id)) fail(`id "${id}" must be kebab-case and start with a letter`);
if (values.category === undefined || !categories.includes(values.category)) {
  fail(`--category must be one of ${CATEGORY_IDS.join(", ")}`);
}
if (!RELEASES.includes(values.release)) fail("--release must be 1, 2 or 3");

const category = values.category as CategoryId;
const release = Number(values.release) as Release;
const name = pascalCase(id);
const toolDir = `src/tools/${id}`;
const contentDir = `src/content/tools/${id}`;

for (const dir of [toolDir, contentDir]) {
  if (existsSync(dir)) fail(`${dir} already exists`);
}

const replacements: Readonly<Record<string, string>> = {
  __ID__: id,
  __CATEGORY__: category,
  __RELEASE__: String(release),
  __DATE__: new Date().toISOString().slice(0, 10),
};

const files: readonly (readonly [template: string, target: string])[] = [
  ["tool.ts.tmpl", `${toolDir}/tool.ts`],
  ["island.svelte.tmpl", `${toolDir}/${name}.svelte`],
  ["logic.ts.tmpl", `${toolDir}/logic.ts`],
  ["logic.test.ts.tmpl", `${toolDir}/logic.test.ts`],
  ["en.md.tmpl", `${contentDir}/en.md`],
];

for (const [template, target] of files) {
  const text = readFileSync(`${TEMPLATES}/${template}`, "utf8").replace(
    /__[A-Z]+__/g,
    (key) => replacements[key] ?? key,
  );
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  console.log(`created ${target}`);
}

console.log(`
Next steps:
  1. ${toolDir}/tool.ts: confirm the slug; set related, nextStep, stateKeys,
     icon (add a new one to TOOL_ICONS in src/tools/icons.ts).
  2. ${toolDir}/logic.ts and logic.test.ts: the real logic, tested with known values.
  3. ${toolDir}/${name}.svelte: build the island from the core components. Once the tool is
     live, add ${toolDir}/Page.astro, its route: copy another tool's (number-to-words) and
     render ${name} with \`client:warm\` for finance and business, else \`client:load\`.
     Restart \`pnpm dev\` after adding it. A tool that isn't live has no Page.astro.
  4. ${contentDir}/en.md: write the copy. Until every {{write: …}} placeholder is
     replaced with real copy, \`pnpm lint:content\` and \`pnpm build\` fail (and \`pnpm check\`,
     which validates content too). That failure is intentional: the stub must never ship.
  5. tests/e2e/${id}.spec.ts: the registry test fails until this spec exists.`);
