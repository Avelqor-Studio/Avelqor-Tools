# heic.fyi sample files

Source: <https://heic.fyi/heic-sample-files> (sample pack downloaded 2026-11-02; the pack's
`SHA256SUMS` matched every file). Licence: CC0 1.0 Universal, see `LICENSE.txt` (copied unchanged
from the pack). The images are procedural test charts made by the heic.fyi generator: no
photographs, no people; the GPS position in `exif-gps-date.heic` is fake (Royal Observatory,
Greenwich). This pack is the one approved exception to "no web images in fixtures".

Files are byte-identical to the pack; do not edit or re-encode them (the SHA-256 below would no
longer match the published one). `tests/unit/image-fixtures.test.ts` checks the rows in
`../README.md`; `src/tools/exif-remover/heic-fyi.test.ts` checks the rows below and what the EXIF
remover does with each file.

| File | Bytes | SHA-256 | ftyp (major; compatible) | Case it covers |
|---|---|---|---|---|
| `exif-gps-date.heic` | 191,464 | `01fd9fa28d09885d8482d01a5b36d88dc89fde3b7cfeaca50b70f8314d2c63d1` | `heic`; `mif1 heic miaf` | HEIC with Exif GPS, dates, Make/Model and XMP: refused (`heic`), never output |
| `generic-mif1-brand.heif` | 183,754 | `1c3cb942025bce0d3d45c7d98ecb94846c9da760700d5c025d3e80852027dede` | `mif1`; `mif1 heic miaf` | Structural major brand with an HEVC compatible brand |
| `camera-style-10bit-422.hif` | 166,349 | `18c2c514e66294eacb44ad752c8bf26352c054b8b9f58b42bcf6585c08ee18de` | `heix`; `mif1 heix miaf` | `heix` brand; `.hif` (Canon, Fujifilm) reaches the content check |
| `image-sequence.heics` | 70,512 | `2473a42f107257b59afd961e7281f5ea65004219691aaf922d414f168a99a53a` | `msf1`; `msf1 iso8 mif1 heic hevc miaf` | Image sequence brand; `.heics` reaches the content check |
| `av1-image.avif` | 51,318 | `486bea7cb76e7138fdfb38817b3c5c40b0b449b20dc6cdefd3a142917e365cd9` | `avif`; `mif1 avif miaf` | AVIF is not HEIC: `unsupported-format` |
| `heic-with-jpg-extension.jpg` | 187,263 | `4d9de558632740b6ba93b5d8624f0c4cf08a541276b310bbb4c28c67d9a49443` | `heic`; `mif1 heic miaf` | Detected by content, not by the `.jpg` name |
| `alpha-transparency.heic` | 87,769 | `5a2a4552c6aaa8787b396f5ba4c2a4fa762fb23cd320fbada007cd04ec4f007d` | `heic`; `mif1 heic miaf` | Alpha auxiliary image: JPG filled white, PNG keeps transparency (HEIC to JPG) |
| `basic-8bit-srgb.heic` | 183,061 | `3fe7d32e5568f8bfd6b5d3290e61ac9b964d08464d388fa064f69cddddfee82c` | `heic`; `mif1 heic miaf` | 8-bit sRGB (nclx BT.709/sRGB): pixels passed through unchanged |
| `broken-ftyp.heic` | 183,061 | `142c0331e97c23ea0e094e9cac529dcba098968ab447a690179d0664790909a9` | zeroed `ftyp` box | Damaged `ftyp`: refused as `not-heic` from its first bytes |
| `broken-truncated.heic` | 109,836 | `7c95d6452f3dadf6da09a5dce3e05f81d26b6043fee00026fbd67a5158d555e0` | `heic`; `mif1 heic miaf` | Cut after the `meta` box: `damaged`, no crash |
| `depth-map.heic` | 73,923 | `e7a8fd35b95ca10f29b6a88af7c1d1d6a3fa859fb97bdf6fb253ee16e6717e7b` | `heic`; `mif1 heic miaf` | Depth auxiliary image: only the primary image is converted |
| `display-p3-10bit.heic` | 165,698 | `ad1a2e753f04071074c2c7cac8ac0b28d1c31b4dcc40ab3cb8894aad47b7e3a1` | `heix`; `mif1 heix miaf` | 10-bit with a Display P3 ICC profile (600 B): converted to sRGB |
| `grid-12mp-512px-tiles.heic` | 802,404 | `ed14b6e639fc61ce19b933163579ea23f226aa2f0a78cb757753628bcee0e55e` | `heic`; `mif1 heic miaf` | 4032×3024 grid of 512 px tiles: the 12 MP timing sample |
| `hdr-pq-10bit-bt2020.heic` | 76,897 | `eb3a889d4833996f087951b4f680546ea51e8af71dedf2f078a71224408e6154` | `heix`; `mif1 heix miaf` | nclx BT.2020 / PQ: converted with the HDR "may look different" note |
| `jpeg-with-heic-extension.heic` | 238,147 | `cf9375ad0c0724d26f2aa3b0b8bf50856f344d20fb8db65efb0819967f304229` | no `ftyp`: a JPEG | JPEG named `.heic`: `not-heic` (HEIC to JPG); cleaned by content (EXIF remover) |
| `multi-image-burst.heic` | 173,838 | `a3f76e9b8552b1deca83b7196bfa637e2742894b7ff2a17deddcef24f010d813` | `heic`; `mif1 heic miaf` | 4 top-level images, the primary is the third: primary only, with the multi-image note |
| `orientation-1.heic` | 56,752 | `e0bfbe92834aefccf7292888b202de6e6821e96183c921b051f4d2e7ae70d332` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 1 (the Exif tag is 1 too): decodes upright |
| `orientation-2.heic` | 60,381 | `3a316089f67cb43b6f92667b964c3ebff2542c72db1f1d0328f400fa5db48111` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 2 (the Exif tag is 2 too): decodes upright |
| `orientation-3.heic` | 60,723 | `09e326752dbc8bce85c9c65a03de22aec67c4490b1258cce1357385c9b4bdd7d` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 3 (the Exif tag is 3 too): decodes upright |
| `orientation-4.heic` | 58,460 | `39b4d1de9d59db599c4b8728900d1d43fd4b66250ab21c71374425e1d94c875b` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 4 (the Exif tag is 4 too): decodes upright |
| `orientation-5.heic` | 66,255 | `51f891e23f8942ae765452043d5aff209e1e0c08a4a9ea46785789f53f6df8c0` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 5 (the Exif tag is 5 too): decodes upright |
| `orientation-6.heic` | 64,356 | `80b615ae433d7ec53e9aaaeee081ecd11c0d9931350da13d6ce4e2b363d12c12` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 6 (the Exif tag is 6 too): decodes upright |
| `orientation-7.heic` | 67,018 | `9a37bc72a54e6b2c39fd5a4e4e3d87d40eb636e91c03095bb1225c327eda1b50` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 7 (the Exif tag is 7 too): decodes upright |
| `orientation-8.heic` | 65,033 | `3bf743e5ce553ea01a8d6b2747e06abfeb05d19c6e492d62840a19f7c4afc634` | `heic`; `mif1 heic miaf` | `irot`/`imir` for Exif orientation 8 (the Exif tag is 8 too): decodes upright |
| `thumbnail-embedded.heic` | 210,737 | `f38af8720a2991f476bbd3af4e84ff0eefa0b4f676d177063e80f3729a4fac08` | `heic`; `mif1 heic miaf` | Thumbnail item: only the primary image is converted |

**Local only, not committed** (gitignored; its tests skip when it is absent). Copy it here from
the pack to run them:

| File | Bytes | SHA-256 | ftyp | Case |
|---|---|---|---|---|
| `large-48mp-grid.heic` | 6,172,972 | `bf62ab0056e848f7a9fbec4254299d6be1da92a95569a781d3fa0e9e1875ab30` | `heic`; `mif1 heic miaf` | 8064×6048 grid: refused from its first 4,096 bytes, the rest never read |

HEIC to JPG added the 19 files after `heic-with-jpg-extension.jpg`
above; the same exception covers them as the interim HEIC fixtures until device captures
replace them. Not copied: `chroma-420.heic`,
`chroma-444.heic` and `greyscale-monochrome.heic` (decoded in an early test, same path as
`basic-8bit-srgb.heic`).
