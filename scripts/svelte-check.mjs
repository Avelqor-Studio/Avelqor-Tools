import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";

// With no .svelte files, svelte-check reports "No svelte input files" as a warning and
// --fail-on-warnings fails. .ts files are still type-checked by `astro check` in that case.
if (globSync("src/**/*.svelte").length === 0) {
  console.log("svelte-check: no .svelte files in src/, nothing to check");
  process.exit(0);
}

const { status } = spawnSync("pnpm run --silent check:svelte", { shell: true, stdio: "inherit" });
process.exit(status ?? 1);
