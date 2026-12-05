// Fixture site for src/components/core/Icon.build.test.ts. Its own Astro root, so it is
// never part of the production build.
import svelte from "@astrojs/svelte";
import { defineConfig } from "astro/config";

export default defineConfig({
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  integrations: [svelte()],
});
