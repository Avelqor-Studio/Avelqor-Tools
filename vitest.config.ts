/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// Node by default. A test that needs DOM APIs opts in per file with
// `// @vitest-environment happy-dom`. getViteConfig applies the Astro integrations, so tests can
// import `.svelte` components. The `browser` condition makes `svelte` resolve to its client
// build, so DOM tests can `mount()`; server-render tests import `svelte/server` explicitly.
export default getViteConfig({
  resolve: { conditions: ["browser"] },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts", "tests/unit/**/*.test.ts"],
  },
});
