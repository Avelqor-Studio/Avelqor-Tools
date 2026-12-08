# Avelqor Tools

Source code of [tools.avelqor.com](https://tools.avelqor.com/): free browser-based tools
(finance calculators, image converters and resizers, an EXIF remover, QR code generators). Every
tool runs entirely in the browser; files and inputs never leave the user's device.

The site is published in English, with reviewed Arabic pages under `/ar/`.

## Tech stack

- [Astro](https://astro.build/) 7, static output (`output: "static"`, one directory per page,
  trailing slashes).
- [Svelte](https://svelte.dev/) 5 islands (runes only) for the interactive tools; Web Workers for
  image work.
- TypeScript with the `strictest` preset.
- Plain CSS with design tokens, cascade layers and container queries. No CSS framework.
- Vitest (unit), Playwright with axe (end-to-end and accessibility), Lighthouse CI (performance).
- Biome for TypeScript, JavaScript and JSON; Prettier for `.astro` and `.svelte`; knip for unused
  code and dependencies.
- Hosting on Cloudflare Pages; CI on GitHub Actions.

## Requirements

- Node.js 24 (see `.nvmrc`).
- pnpm, the version pinned in `package.json` (`packageManager`), for example through
  `corepack enable`.
- Python 3 with Pillow and fontTools only to regenerate the fonts, the default social image or
  the generated test fixtures (`scripts/fonts/`, `scripts/og/`, `tests/fixtures/images/`). The
  site build never runs Python.

## Local setup

```sh
pnpm install
pnpm dev          # http://localhost:4321/
```

`pnpm build` writes the static site to `dist/`; `pnpm preview` serves it.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Development server, including the dev-only component previews under `/dev/`. |
| `pnpm build` | Static build to `dist/`, then the generated `_headers` (per-page CSP), island script placement and a broken-link check. |
| `pnpm preview` | Serves `dist/`. |
| `pnpm check` | `astro check` and `svelte-check`. |
| `pnpm lint` | Biome. |
| `pnpm lint:content` | Content lint for `src/content/` (banned phrases, the author's name, placeholders, file layout, Arabic rules). |
| `pnpm lint:logical` | Rejects physical layout properties (`margin-left` and similar) in `src/` CSS. |
| `pnpm format` / `pnpm format:check` | Biome and Prettier. |
| `pnpm knip` | Unused files, exports and dependencies. |
| `pnpm test` | Vitest unit tests. |
| `pnpm test:e2e` | Builds, then runs Playwright against `dist/` served by `wrangler pages dev` over HTTPS. |
| `pnpm check:js-budget` | After a build: initial JavaScript per page against the per-page budgets. |
| `pnpm check:lighthouse` | After a build: Lighthouse CI (mobile, 5 runs per URL, medians) against the budgets in `lighthouserc.json`. |
| `pnpm report:js` | After a build: full unique JavaScript per page, including deferred chunks and Workers (a report, not a gate). |
| `pnpm check:launch` | Launch-only checks: related tools per live tool, and that every source link on `/licenses/` answers. |
| `pnpm check:headers` | After a deploy: checks the security headers of the production and preview hosts. |
| `pnpm check:cpi-fresh` | Fails when the CPI dataset is stale (run daily on `main`). |
| `pnpm check:payroll-fresh` | Fails when a payroll rules file is for a tax year that has ended (run daily on `main`). |
| `pnpm data:cpi` | Refreshes the CPI dataset (`src/data/cpi/`) from BLS, Eurostat and ONS. |
| `pnpm data:tax-rates` | Re-reads every VAT, GST and sales tax source into `src/data/tax-rates/evidence/`. |
| `pnpm new-tool` | Scaffolds a new tool (`pnpm new-tool <id> --category <hub>`). |
| `pnpm design:screenshots`, `design:foundation`, `design:pages` | Captures the component preview and key pages into `design-review/` (git-ignored) for visual review. |
| `pnpm fonts:*` | Font tooling: rendering fixtures, layout-shift measurement and fallback metrics (`scripts/fonts/README.md`). |

## Project layout

- `src/pages/`: routes, including `sitemap.xml`, `robots.txt` and `version.txt` endpoints.
- `src/tools/`: one folder per tool (registry entry, logic, island, tests); `src/tools/registry.ts`
  is the tool registry.
- `src/content/`: page copy in Markdown, per tool and per locale.
- `public/`: static files served as is (icons, fonts, the default social image).
- `src/components/`, `src/lib/`, `src/styles/`, `src/i18n/`: shared UI, logic, styles and strings.
- `src/data/`: versioned datasets (CPI, tax rates) with their source evidence.
- `scripts/`: build integrations (headers, licenses, link check), CI checks and maintenance tools.
- `tests/e2e/`: Playwright specs; `tests/unit/`: repository-level unit tests; `tests/fixtures/`:
  test images and inputs, each documented in its folder's README.

## Testing

- Unit tests sit next to the code they test (`*.test.ts`) and run in Node with `pnpm test`.
- End-to-end tests run against the production build served by the Cloudflare Pages runtime, so
  the generated headers and the enforced Content Security Policy apply as in production. Install the browsers once with `pnpm exec playwright install --with-deps chromium
  webkit`, then run `pnpm test:e2e`, or a single project, for example
  `pnpm exec playwright test --project=chromium-desktop`. Firefox runs on pushes to `main`
  (`GITHUB_REF=refs/heads/main` adds its project locally).
- Accessibility is checked with axe on every built page.

## Continuous integration

Every pull request to `main` and every push to `main` runs two required checks on GitHub-hosted
runners:

- `ci`: lint, content lint, format check, type check, knip, unit tests and a build.
- `e2e`: builds `dist/` once, then runs each Playwright project, the JS budget and Lighthouse CI
  (in three shards) in parallel on that build. The `e2e` job is the gate over all of them.

`cpi-fresh` and `payroll-fresh` run daily on `main`; `indexnow` submits changed URLs after a
deploy once the repository variable `SITE_LIVE` is `true`.

## Deployment

Cloudflare Pages builds `main` with `pnpm build` and serves `dist/`. Pull requests get preview
deployments on `*.pages.dev`, which are never indexed. Build-time flags:

- `SITE_LIVE=true` (production only) enables the analytics tag and the launch checks.
- `ADS_ENABLED=true` renders the ad slots; off by default.

## Security

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

Copyright (c) 2026 Suliaman İbrahim. All rights reserved. This repository is published for
reference only; see [LICENSE](LICENSE). Third-party packages and fonts keep their own licenses,
listed on the site's `/licenses/` page.
