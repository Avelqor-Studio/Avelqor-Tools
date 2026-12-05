/// <reference types="node" />
import { defineConfig, devices } from "@playwright/test";

const port = 8788;
// Dev-only pages (/dev/…) exist only under `astro dev`, never in dist/ (see astro.config.mjs).
const devPort = 4322;
const devSpecs = /dev-.*\.spec\.ts$/;
const isCI = Boolean(process.env["CI"]);
// Firefox runs only for pushes to main, to keep PR runs short.
const isMainPush = process.env["GITHUB_REF"] === "refs/heads/main";
// Dev-page projects keep the trace of every failed attempt, the first one included, so a flake
// that passes on retry in CI still leaves its trace. Actions, console, network and
// navigations only: screenshots, DOM snapshots and sources made those projects ~50% slower.
const devTrace = {
  mode: "retain-on-failure",
  screenshots: false,
  snapshots: false,
  sources: false,
} as const;

// The built site is served over HTTPS (wrangler's self-signed certificate), as in production: the
// enforced CSP has `upgrade-insecure-requests`, and WebKit upgrades even loopback http requests,
// so an http test server would break every subresource in WebKit only.
const builtOrigin = `https://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: builtOrigin,
    ignoreHTTPSErrors: true,
    trace: "on-first-retry",
  },
  // CI runs each project in a job of its own (.github/workflows/e2e.yml, `playwright`): a new
  // project is added to that job's list too.
  projects: [
    { name: "chromium-mobile", use: { ...devices["Pixel 7"] }, testIgnore: devSpecs },
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: devSpecs },
    { name: "webkit-desktop", use: { ...devices["Desktop Safari"] }, testIgnore: devSpecs },
    ...(isMainPush
      ? [{ name: "firefox-desktop", use: { ...devices["Desktop Firefox"] }, testIgnore: devSpecs }]
      : []),
    // Chromium only: WebKit skips buttons and links on Tab by default.
    {
      name: "dev-pages",
      testMatch: devSpecs,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://127.0.0.1:${devPort}`,
        trace: devTrace,
      },
    },
    // Workers, Blob transfer and downloads differ by engine: the batch and ZIP demo also runs in
    // WebKit, and so do the EXIF remover and the HEIC to JPG core and island.
    {
      name: "dev-pages-webkit",
      testMatch: /dev-(?:batch-zip|exif-remover|heic-to-jpg|heic-to-jpg-island)\.spec\.ts$/,
      use: {
        ...devices["Desktop Safari"],
        baseURL: `http://127.0.0.1:${devPort}`,
        trace: devTrace,
      },
    },
  ],
  // The built site is served by the Cloudflare Pages runtime so _headers and _redirects
  // apply as in production. `pnpm test:e2e` builds dist/ first; CI tests the dist/ of its build job.
  webServer: [
    {
      command: `wrangler pages dev dist --ip 127.0.0.1 --port ${port} --local-protocol https`,
      url: `${builtOrigin}/`,
      ignoreHTTPSErrors: true,
      reuseExistingServer: !isCI,
      env: { WRANGLER_SEND_METRICS: "false" },
    },
    {
      command: `astro dev --host 127.0.0.1 --port ${devPort}`,
      url: `http://127.0.0.1:${devPort}/dev/components/`,
      reuseExistingServer: !isCI,
    },
  ],
});
