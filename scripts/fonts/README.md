# Site fonts: Avelqor Sans and Avelqor Arabic

The site's fonts are renamed subsets of IBM Plex Sans and IBM Plex Sans Arabic.
`build_plex.py` generates them once, locally; its
outputs are committed and the site build never runs Python. Inter was the font until 2026-11-09.

## Source and licence

| Source (google/fonts `86aced91de05cd4f96a06838124cca45be337b2b`) | Version | SHA-256 |
|---|---|---|
| `ofl/ibmplexsans/IBMPlexSans[wdth,wght].ttf` | 3.201 | `3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3` |
| `ofl/ibmplexsansarabic/IBMPlexSansArabic-Regular.ttf` | 1.101 | `6f611412270a132bbac838da9259d4c68569b4175f3b3b8fa3fa36a30b56dab9` |
| `ofl/ibmplexsansarabic/IBMPlexSansArabic-SemiBold.ttf` | 1.101 | `597bd5502e5997be4414e4c9c88834b30ff3784250c84f20bce2b20e53ebd467` |

`plex_check.py` downloads them and refuses any other bytes. Both fonts are under the SIL Open Font
License 1.1 with Reserved Font Name "Plex". Our subsets are Modified Versions (OFL-FAQ 2.6), so they
may not carry that name (condition 3): the build renames every name record (family, style, full
and PostScript names, the variable font's instance names) and stops if any record still contains
"Plex"; it also refuses a family name with "Plex" or "IBM". IBM's copyright notice (name ID 0) and
the licence description and URL (IDs 13, 14) are kept, and `public/fonts/OFL.txt` is IBM's
`OFL.txt` (with the Reserved Font Name line), listed on `/licenses/` by the licenses gate.

## Build

```sh
pip install fonttools brotli Pillow
python scripts/fonts/build_plex.py --family "Avelqor Sans" --arabic-family "Avelqor Arabic" --out <dir>
```

The output folder holds the three WOFF2 files, `OFL.txt`, `fonts.css`, `fonts.ts` and
`report.json` (code points, `unicode-range`, features, name records, fallback metrics, bytes). Two
runs give identical files: the source's `head.modified` is kept. To ship a rebuild: copy the WOFF2
files and `OFL.txt` to `public/fonts/` (delete the old WOFF2 files), `fonts.css` to
`src/styles/fonts.css`, `fonts.ts` to `src/config/fonts.ts`, and the `fontStack` from
`report.json` into `--font-sans` in `src/styles/tokens.css`.

## Outputs

| File | Content | Bytes |
|---|---|---|
| `public/fonts/avelqor-sans-latin.5734e18c.woff2` | Latin + Turkish İ ı Ğ ğ Ş ş, ₺, U+2011; variable `wght` 400–700, `wdth` 100 (preloaded) | 30,716 |
| `public/fonts/avelqor-arabic-400.f391db68.woff2` | Arabic letters, harakat, ، ؛ ؟ « », presentation forms; 400 | 38,668 |
| `public/fonts/avelqor-arabic-600.64ca387e.woff2` | the same at 600 | 41,480 |
| `public/fonts/OFL.txt` | IBM's licence text | |
| `src/styles/fonts.css` | `@font-face` rules (`unicode-range` = each file's cmap), fallback faces, `font-synthesis-weight: none` | |
| `src/config/fonts.ts` | `latinFontUrl` (BaseLayout preload) | |

An English page loads only the Latin file (30,716 B; Lighthouse budget 2 files, 65,536 B). An
Arabic page adds Arabic 400 (69,384 B together) and, where 600 is used, Arabic 600 (110,864 B).
Filenames are `<family>-<subset>.<hash8>.woff2`, `<hash8>` the first 8 hex digits of the file's
SHA-256, so `/fonts/*` is served `immutable` (scripts/headers.ts). `tests/unit/fonts.test.ts`
checks the hashes, that each `unicode-range` equals its file's cmap, that no name record contains
"Plex", the coverage and the budget, reading the WOFF2 files themselves (`tests/unit/woff2.ts`).

## OpenType features

- Latin: `ccmp kern liga locl mark zero`. Plex has no `tnum` (its digits are already equal width)
  and no character variants; the `.figures` utility turns on `zero` and `tabular-nums`.
- Arabic: `calt ccmp fina init kern locl mark medi mkmk rlig`. No `isol`: isolated forms are the
  default glyphs.

## Weights

The site uses 400–800. Latin: 400–700 in the variable file; 800 resolves to 700. Arabic: 400 and
600 files; 500 resolves to 400, 700 and 800 to 600. `font-synthesis-weight: none` keeps the browser
from emboldening a fallback or a missing face.

## Fallback faces

`--font-sans` is `"Avelqor Sans", "Avelqor Arabic"`, then four metric-matched fallback families,
then the system stack. Each fallback face loads a system font through `local()`, limited by
`unicode-range` to its script, and scales it to the matching Avelqor face and weight:

| Face | Fallback font | size-adjust | ascent | descent | line-gap |
|---|---|---|---|---|---|
| Avelqor Sans 400 | Arial | 100.59% | 101.90% | 27.34% | 0% |
| Avelqor Sans 400 | Roboto | 101.35% | 101.13% | 27.13% | 0% |
| Avelqor Sans 700 | Arial Bold | 98.23% | 104.35% | 28.00% | 0% |
| Avelqor Sans 700 | Roboto Bold | 104.57% | 98.02% | 26.30% | 0% |
| Avelqor Arabic 400 | Segoe UI | 94.13% | 115.26% | 44.09% | 0% |
| Avelqor Arabic 400 | Arial | 116.98% | 92.75% | 35.48% | 0% |
| Avelqor Arabic 600 | Segoe UI Bold | 97.49% | 111.30% | 42.57% | 0% |
| Avelqor Arabic 600 | Arial Bold | 123.14% | 88.11% | 33.70% | 0% |

`size-adjust` matches average advance widths: for Latin, weighted by the character frequencies of
the site's own English text (`src/i18n/ui.en.json` and `src/content/**/en.md`); for Arabic, the
unweighted letters. Ascent and descent come from the Plex face's `hhea` metrics divided by
`size-adjust`. The Windows fonts are read from `C:/Windows/Fonts`, Roboto from the
`roboto-unhinted.zip` cached under the temp folder; macOS (Helvetica, Geeza Pro) and Android Arabic
(Noto Naskh Arabic) are not measured.

## Layout shift

`scripts/fonts/plex_cls.ts` (`pnpm fonts:plex-cls <dir> [runs] [built|dev|all]`) loads each page as
built and with a build's files swapped in, with and without every font response held 2.5 s, in
emulated mobile Chromium. `tests/e2e/layout.spec.ts`
holds the font files on every built page and requires CLS ≤ 0.005 after the swap;
`tests/e2e/dev-fonts.spec.ts` does the same on the `/dev/fonts/` fixture.

### Arabic pages: the word space

Avelqor Arabic has no U+0020, so the spaces of Arabic text come from the Latin face, and before the
Latin file arrives from its fallback: Arial's space at 100.59% is 0.2795 em, Avelqor Sans's 0.236
em. That made every Arabic line depend on both files (desktop `/ar/business/` CLS 0.0305 locally
with Arabic 400 first). `src/styles/arabic-space.css`, inlined by BaseLayout on Arabic pages only,
draws U+0020 and U+00A0 with local Arial or Liberation Sans at 84.9434%, else DejaVu Sans at
74.2439%: 0.236 em before and after the swap. Not generated (no Python needed); recompute it if
Avelqor Sans's space or `hhea` changes. `pnpm fonts:swap-orders [reps] [path ...]` releases the
Latin and Arabic 400 files in every order on a running `wrangler pages dev dist` (port 8788) and
prints the CLS per order, desktop and mobile.
