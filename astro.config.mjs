import { fileURLToPath } from "node:url";
import svelte from "@astrojs/svelte";
import { defineConfig, envField } from "astro/config";
import { headersIntegration } from "./scripts/headers.ts";
import { islandScriptsIntegration } from "./scripts/island-scripts.ts";
import { licensesIntegration } from "./scripts/licenses.ts";
import { linkCheckIntegration } from "./scripts/link-check.ts";
import { toolPagesIntegration } from "./scripts/tool-pages.ts";

/**
 * Dev-only pages: the design preview, the font test fixture, the ToolLayout and HubLayout
 * fixtures, the compound interest island preview, the batch and ZIP demo, the EXIF
 * remover preview, the HEIC to JPG core preview and island preview, and
 * the foundation fixtures for Home, the tools directory, an article and the 404 with labelled
 * sample content (src/pages/dev/_fixtures/), and the right-to-left
 * fixture of the Arabic pilot's finance islands.
 * `_`-prefixed files are skipped by Astro's router, so these routes exist only under `astro dev`:
 * never in dist/, so never in a sitemap. tests/e2e/dev-components.spec.ts,
 * dev-tool-layout.spec.ts, dev-hub-layout.spec.ts, dev-compound-interest.spec.ts and
 * dev-batch-zip.spec.ts, dev-heic-to-jpg.spec.ts and dev-heic-to-jpg-island.spec.ts assert that
 * dist/ holds none of them.
 * @type {import("astro").AstroIntegration}
 */
const devPages = {
  name: "avelqor:dev-pages",
  hooks: {
    "astro:config:setup": ({ command, injectRoute }) => {
      if (command !== "dev") return;
      injectRoute({
        pattern: "/dev/components",
        entrypoint: new URL("./src/pages/dev/_components.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/fonts",
        entrypoint: new URL("./src/pages/dev/_fonts.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/tool-layout",
        entrypoint: new URL("./src/pages/dev/_tool-layout.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/tool-layout/minimal",
        entrypoint: new URL("./src/pages/dev/_tool-layout-minimal.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/compound-interest",
        entrypoint: new URL("./src/pages/dev/_compound-interest.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/hub-layout",
        entrypoint: new URL("./src/pages/dev/_hub-layout.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/batch-zip",
        entrypoint: new URL("./src/pages/dev/_batch-zip.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/exif-remover/[...variant]",
        entrypoint: new URL("./src/pages/dev/_exif-remover.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/heic-to-jpg",
        entrypoint: new URL("./src/pages/dev/_heic-to-jpg.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/heic-to-jpg-island/[...variant]",
        entrypoint: new URL("./src/pages/dev/_heic-to-jpg-island.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/fixtures/home/[variant]",
        entrypoint: new URL("./src/pages/dev/_fixture-home.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/fixtures/tools/[variant]",
        entrypoint: new URL("./src/pages/dev/_fixture-tools.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/fixtures/article/[locale]",
        entrypoint: new URL("./src/pages/dev/_fixture-article.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/fixtures/404/[locale]",
        entrypoint: new URL("./src/pages/dev/_fixture-404.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/fixtures/finance/[tool]",
        entrypoint: new URL("./src/pages/dev/_fixture-finance-ar.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/dev/fixtures/language",
        entrypoint: new URL("./src/pages/dev/_fixture-language.astro", import.meta.url),
      });
    },
  },
};

/**
 * No preload links for the JavaScript dependencies of the chunks the QR island loads with
 * import() (render.ts, StyleControls.svelte): they depend only on modules the island has already
 * loaded, and WebKit fetched those links as classic scripts it never used, warning on every QR
 * page. Their stylesheets are still loaded with them. The UK and Australian take-home pay islands
 * are the same: the model and rules each loads after hydration (uk-loaded, au-loaded) share their
 * input module with the island, so WebKit warned on those links too; the one small module the
 * island has not loaded comes with the chunk's own import instead. Every other dynamic import keeps
 * Vite's preloading: the build of any other page is the same with or without this plugin.
 * Set per environment, after Astro's own build options.
 */
const CSS_ONLY_PRELOAD_ISLANDS = /(?:^|\/)(?:QrGenerator|TakeHomePayUk|TakeHomePayAu)\.[\w-]+\.js$/;
const qrCssOnlyPreload = {
  name: "avelqor:qr-css-only-preload",
  enforce: "post",
  configEnvironment(name) {
    if (name !== "client") return;
    return {
      build: {
        modulePreload: {
          resolveDependencies: (_file, deps, { hostId }) =>
            CSS_ONLY_PRELOAD_ISLANDS.test(hostId)
              ? deps.filter((dep) => dep.endsWith(".css"))
              : deps,
        },
      },
    };
  },
};

/**
 * `client:warm` (src/scripts/warm-directive.ts): `client:load` after the cold start of `Intl`, for
 * the finance islands. The directive script is added to a page only when an island uses it.
 * @type {import("astro").AstroIntegration}
 */
const warmDirective = {
  name: "avelqor:warm-directive",
  hooks: {
    "astro:config:setup": ({ addClientDirective }) => {
      addClientDirective({
        name: "warm",
        entrypoint: fileURLToPath(new URL("./src/scripts/warm-directive.ts", import.meta.url)),
      });
    },
  },
};

/**
 * Deferred.svelte renders a part with `svelte/server` on the server only (`import.meta.env.SSR`),
 * but the import is static, so the client build resolves `svelte/server` too and Vite reports that
 * its `node:async_hooks` import is externalized for the browser. The code that uses it is dropped
 * from every client chunk (`pnpm check:js-budget` fails on any `async_hooks` in dist/_astro/), so
 * only this one warning is silenced; every other warning still prints.
 * @param {{ message?: string }} warning
 */
const isSvelteServerAsyncHooks = (warning) =>
  /"node:async_hooks" has been externalized for browser compatibility/.test(
    warning.message ?? "",
  ) && /svelte[\\/]src[\\/]internal[\\/]server[\\/]/.test(warning.message ?? "");

export default defineConfig({
  site: "https://tools.avelqor.com",
  output: "static",
  trailingSlash: "always",
  build: {
    format: "directory",
  },
  // licensesIntegration: the bundle record for /licenses/ and the dist/ check that no HEVC decoder ships.
  // islandScriptsIntegration: moves Astro's island prescripts into <head>; before
  // headersIntegration, which writes dist/_headers with each page's enforced CSP.
  // linkCheckIntegration: fails the build on a link to a page that is not built.
  // toolPagesIntegration: one route per tool page, so each loads only its own island's styles.
  integrations: [
    svelte(),
    toolPagesIntegration(),
    devPages,
    warmDirective,
    licensesIntegration(),
    islandScriptsIntegration(),
    headersIntegration(),
    linkCheckIntegration(),
  ],
  env: {
    schema: {
      // Build flag for the ad slot, read through src/config/ads.ts. Off unless the build
      // sets ADS_ENABLED=true; any value other than true/false fails the build.
      ADS_ENABLED: envField.boolean({ context: "server", access: "public", default: false }),
    },
  },
  vite: {
    plugins: [qrCssOnlyPreload],
    resolve: {
      // utif2 (TIFF decoder) calls pako only for inflateRaw; this shim gives it fflate's, so
      // pako never ships. Only the bare specifier: `pako/lib/...` stays pako.
      alias: [
        {
          find: /^pako$/,
          replacement: fileURLToPath(
            new URL("./src/lib/image/decoders/pako-shim.ts", import.meta.url),
          ),
        },
      ],
    },
    build: {
      // Scripts always ship as same-origin files, never inline, so script-src needs no hash
      // for them. Other assets keep Vite's default.
      assetsInlineLimit: (filePath) => (filePath.endsWith(".js") ? false : undefined),
      rollupOptions: {
        onwarn(warning, warn) {
          if (!isSvelteServerAsyncHooks(warning)) warn(warning);
        },
      },
    },
    // Workers are module Workers (`{ type: "module" }`) built as ES modules, so a Worker can
    // load code on first use with import() (the HEIC decoder).
    worker: { format: "es" },
  },
});
