"""the renamed-subset option under OFL 1.1, prepared but not shipped.

Builds the files the site serves from our own IBM Plex Sans /
IBM Plex Sans Arabic subsets under a new family name (OFL condition 3, OFL-FAQ 5.4): the three
WOFF2 subsets with hashed filenames, their @font-face CSS (unicode-range written from each file's
own cmap), the metric-matched fallback faces for regular and bold, the licence text, and an audit
report. Everything goes to --out (a scratch folder by default); nothing is written to public/ or
src/. Shipping copies the outputs (scripts/fonts/README.md): the WOFF2 files and OFL.txt to
public/fonts/, fonts.css to src/styles/, fonts.ts to src/config/, the stack in report.json to
--font-sans in src/styles/tokens.css.

    python scripts/fonts/build_plex.py --family "<Approved Name>" [--arabic-family "<Name>"] [--out DIR]

Shipped: --family "Avelqor Sans" --arabic-family "Avelqor Arabic".

The family name may not contain the Reserved Font Name "Plex" or the
copyright holder's name "IBM" (OFL conditions 3 and 4); the build stops otherwise, and also when
any name record of an output still contains "Plex". Without --family the scratch placeholder
"AQ Candidate Sans" is used, which is for measurement only.
"""

import argparse
import hashlib
import io
import json
import re
import sys
import tempfile
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

sys.path.insert(0, str(Path(__file__).parent))
from plex_check import (  # noqa: E402
    ARABIC_FEATURES,
    ARABIC_RANGE,
    COMMIT,
    COVERAGE,
    LATIN_FEATURES,
    LATIN_RANGE,
    LETTERS_AR,
    LETTERS_EN,
    REQUIRED_SHAPING,
    RESERVED,
    avg_width,
    build,
    features,
    fetch,
    ranges,
)

PLACEHOLDER = "AQ Candidate Sans"
LATIN_WEIGHTS = (400, 700)
ROOT = Path(__file__).resolve().parents[2]
FONT_CACHE = Path(tempfile.gettempdir()) / "avelqor-fonts"
# The Linux faces that paint Arabic where Segoe UI and Arial are absent: on the Ubuntu CI runner
# Chromium fell back to DejaVu Sans, and /ar/ measured 0.031 font-swap CLS. Put by hand
# into FONT_CACHE ("cache:" paths below); a missing file is reported "not measured".
# - DejaVuSans.ttf, DejaVuSans-Bold.ttf: dejavu-fonts-ttf-2.37.zip, ttf/ (github.com/dejavu-fonts/
#   dejavu-fonts, release version_2_37, the version Ubuntu 24.04 ships), zip SHA-256
#   7576310b219e04159d35ff61dd4a4ec4cdba4f35c00e002a136f00e96a908b0a.
# - NotoSansArabic-Regular.ttf (SHA-256 bd86ca02f087d7f3c3788ba458fb6b73744c7639ed276b8d870dba6def6c40d0)
#   and NotoSansArabic-Bold.ttf (f4cb79f842a07d1bcf597879574358fb7010f73761396d1d0f2445dfedb4d2ca):
#   Noto Sans Arabic 2.013, notofonts.github.io fonts/NotoSansArabic/unhinted/ttf/.
ROBOTO_ZIP = FONT_CACHE / "roboto-unhinted.zip"


def site_letters() -> dict:
    """Character frequencies of the site's own English text: the UI strings and the content
    Markdown. The Latin fallbacks' size-adjust is matched on this, not on a generic English letter
    table: the generic table made Arial 1.16% too wide for the site's text, and one 14 px line on
    /image/ wrapped once more in the fallback than in the font (CLS 0.0064)."""
    texts = [v for v in json.loads((ROOT / "src/i18n/ui.en.json").read_text("utf-8")).values()]
    for md in sorted((ROOT / "src/content").rglob("en.md")):
        texts.append(md.read_text("utf-8"))
    counts: dict = {}
    for text in texts:
        for char in re.sub(r"[#*_`>\[\]()|{}]", " ", text):
            if char.isprintable():
                counts[char] = counts.get(char, 0) + 1
    return counts

# Fallback faces whose metrics are matched to each face: (family suffix, local() names, file).
# Windows files are read from this machine; Roboto (Android) from the archive scripts/fonts/build.py
# caches; the Linux Arabic faces from FONT_CACHE ("cache:" paths, downloaded by hand, see
# LINUX_ARABIC). macOS (Helvetica, Geeza Pro) and Android Arabic (Noto Naskh Arabic) are not
# measured.
FALLBACKS = {
    ("latin", 400): [
        ("Fallback", ["Arial", "ArialMT", "Liberation Sans"], "C:/Windows/Fonts/arial.ttf"),
        ("Fallback Roboto", ["Roboto", "Roboto-Regular"], "zip:Roboto-Regular.ttf"),
    ],
    ("latin", 700): [
        ("Fallback", ["Arial Bold", "Arial-BoldMT", "Liberation Sans Bold"],
         "C:/Windows/Fonts/arialbd.ttf"),
        ("Fallback Roboto", ["Roboto Bold", "Roboto-Bold"], "zip:Roboto-Bold.ttf"),
    ],
    ("arabic", 400): [
        ("Fallback", ["Segoe UI", "SegoeUI"], "C:/Windows/Fonts/segoeui.ttf"),
        ("Fallback Arial", ["Arial", "ArialMT"], "C:/Windows/Fonts/arial.ttf"),
        ("Fallback Noto", ["Noto Sans Arabic", "Noto Sans Arabic Regular", "NotoSansArabic-Regular"],
         "cache:NotoSansArabic-Regular.ttf"),
        ("Fallback DejaVu", ["DejaVu Sans", "DejaVuSans"], "cache:DejaVuSans.ttf"),
        ("Fallback FreeSerif", ["FreeSerif"], "cache:FreeSerif.ttf"),
    ],
    ("arabic", 600): [
        ("Fallback", ["Segoe UI Bold", "SegoeUI-Bold"], "C:/Windows/Fonts/segoeuib.ttf"),
        ("Fallback Arial", ["Arial Bold", "Arial-BoldMT"], "C:/Windows/Fonts/arialbd.ttf"),
        ("Fallback Noto", ["Noto Sans Arabic Bold", "NotoSansArabic-Bold"],
         "cache:NotoSansArabic-Bold.ttf"),
        ("Fallback DejaVu", ["DejaVu Sans Bold", "DejaVuSans-Bold"], "cache:DejaVuSans-Bold.ttf"),
        ("Fallback FreeSerif", ["FreeSerif Bold", "FreeSerifBold"], "cache:FreeSerifBold.ttf"),
    ],
}  # fmt: skip


def check_family(family: str) -> str:
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9 ]{1,40}", family):
        sys.exit(f'Family "{family}" must be ASCII letters, digits and spaces')
    lowered = family.lower()
    if RESERVED in lowered or "ibm" in lowered:
        sys.exit(f'Family "{family}" uses the Reserved Font Name or the copyright holder\'s name')
    return family


def slug(family: str) -> str:
    return re.sub(r"\s+", "-", family.strip().lower())


def load_fallback(path: str) -> TTFont | None:
    if path.startswith("cache:"):
        file = FONT_CACHE / path[6:]
        return TTFont(file) if file.exists() else None
    if path.startswith("zip:"):
        if not ROBOTO_ZIP.exists():
            return None
        import zipfile

        with zipfile.ZipFile(ROBOTO_ZIP) as archive:
            names = [n for n in archive.namelist() if n.endswith(path[4:]) and "__MACOSX" not in n]
            return TTFont(io.BytesIO(archive.read(names[0]))) if names else None
    return TTFont(path) if Path(path).exists() else None


# The Arabic fallbacks' size-adjust, matched on the site's own joined Arabic text by
# scripts/fonts/arabic_metrics.ts (`pnpm fonts:arabic-metrics`, Chromium measureText of the shaped
# words). LETTERS_AR averages isolated forms, and the site's joined text ran 4-10% wider in the
# fallbacks than that predicted (/ar/business/ font-swap CLS 0.023).
ARABIC_JOINED = json.loads((ROOT / "scripts/fonts/arabic-joined-metrics.json").read_text("utf-8"))


def overrides(reference: TTFont, fallback: TTFont, letters, joined: str | None = None) -> dict:
    # Only characters both fonts have, so the two averages weigh the same text.
    both = set(reference.getBestCmap()) & set(fallback.getBestCmap())
    if isinstance(letters, dict):
        letters = {c: w for c, w in letters.items() if ord(c) in both}
    else:
        letters = "".join(c for c in letters if ord(c) in both)
    size_adjust = avg_width(reference, letters) / avg_width(fallback, letters)
    if joined is not None:
        size_adjust = float(joined.rstrip("%")) / 100
    hhea, upm = reference["hhea"], reference["head"].unitsPerEm
    return {
        "size-adjust": f"{size_adjust * 100:.2f}%",
        "ascent-override": f"{hhea.ascent / upm / size_adjust * 100:.2f}%",
        "descent-override": f"{-hhea.descent / upm / size_adjust * 100:.2f}%",
        "line-gap-override": f"{hhea.lineGap / upm / size_adjust * 100:.2f}%",
    }


def face(family: str, weight: str, src: str, unicode_range: str, extra: dict | None = None) -> str:
    lines = [
        "@font-face {",
        f'  font-family: "{family}";',
        "  font-style: normal;",
        f"  font-weight: {weight};",
    ]
    if extra is None:
        lines.append("  font-display: swap;")
    lines.append(f"  src: {src};")
    for key, value in (extra or {}).items():
        lines.append(f"  {key}: {value};")
    lines.append(f"  unicode-range: {unicode_range};")
    lines.append("}")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--family", default=PLACEHOLDER)
    parser.add_argument("--arabic-family", help='default: "<family> Arabic"')
    parser.add_argument("--out", default=str(Path(tempfile.gettempdir()) / "avelqor-plex-build"))
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    family = check_family(args.family)
    arabic_family = check_family(args.arabic_family or f"{family} Arabic")
    if arabic_family == family:
        sys.exit("The Arabic family needs its own name")
    out = Path(args.out)
    (out / "fonts").mkdir(parents=True, exist_ok=True)

    plex, ar400, ar600 = fetch("plex"), fetch("ar400"), fetch("ar600")
    sources = {
        "latin": build(plex, LATIN_RANGE, LATIN_FEATURES, family, {"wdth": 100, "wght": LATIN_WEIGHTS}),
        "arabic-400": build(ar400, ARABIC_RANGE, ARABIC_FEATURES, arabic_family),
        "arabic-600": build(ar600, ARABIC_RANGE, ARABIC_FEATURES, arabic_family),
    }  # fmt: skip

    report = {"family": family, "placeholder": family == PLACEHOLDER, "sourceCommit": COMMIT,
              "files": {}, "coverage": {}, "fallbacks": {}}  # fmt: skip
    urls, fonts = {}, {}
    for key, data in sources.items():
        # avelqor-sans-latin.<hash8>.woff2, avelqor-arabic-400.<hash8>.woff2
        stem = f"{slug(family)}-latin" if key == "latin" else f"{slug(arabic_family)}-{key[7:]}"
        name = f"{stem}.{hashlib.sha256(data).hexdigest()[:8]}.woff2"
        (out / "fonts" / name).write_bytes(data)
        font = TTFont(io.BytesIO(data))
        fonts[key], urls[key] = font, f"/fonts/{name}"
        cmap = sorted(font.getBestCmap())
        names = {r.nameID: r.toUnicode() for r in font["name"].names if r.platformID == 3}
        report["files"][key] = {
            "file": name,
            "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "codepoints": len(cmap),
            "unicodeRange": ranges(cmap),
            "features": features(font),
            "missingShaping": [] if key == "latin" else
                sorted(set(REQUIRED_SHAPING) - set(features(font))),
            "weightRange": [a.minValue for a in font["fvar"].axes if a.axisTag == "wght"] +
                [a.maxValue for a in font["fvar"].axes if a.axisTag == "wght"]
                if "fvar" in font else [font["OS/2"].usWeightClass],
            "names": {str(k): v for k, v in sorted(names.items())},
            "reservedNameInNames": any(RESERVED in v.lower() for v in names.values()),
        }  # fmt: skip

    union = set(fonts["latin"].getBestCmap()) | set(fonts["arabic-400"].getBestCmap())
    for label, text in COVERAGE.items():
        missing = [f"U+{ord(c):04X}" for c in text if c != " " and ord(c) not in union]
        report["coverage"][label] = "ok" if not missing else f"missing {missing}"
    for key in ("arabic-400", "arabic-600"):
        if set(fonts[key].getBestCmap()) != set(fonts["arabic-400"].getBestCmap()):
            sys.exit("The Arabic 400 and 600 files cover different code points")

    references = {
        ("latin", 400): instancer.instantiateVariableFont(
            TTFont(io.BytesIO(plex)), {"wdth": 100, "wght": 400}),
        ("latin", 700): instancer.instantiateVariableFont(
            TTFont(io.BytesIO(plex)), {"wdth": 100, "wght": 700}),
        ("arabic", 400): TTFont(io.BytesIO(ar400)),
        ("arabic", 600): TTFont(io.BytesIO(ar600)),
    }  # fmt: skip

    latin_range = report["files"]["latin"]["unicodeRange"]
    arabic_range = report["files"]["arabic-400"]["unicodeRange"]
    css = [
        "/*",
        f" * {family} (Latin, variable wght 400-700) and {arabic_family} (400, 600): renamed",
        " * subsets of IBM Plex Sans 3.201 and IBM Plex Sans Arabic 1.101 under OFL 1.1",
        f" * (google/fonts {COMMIT[:12]}). Generated by scripts/fonts/build_plex.py; do not edit,",
        " * change the script and rerun it. unicode-range is each file's own cmap. Fallback faces",
        " * are metric-matched per weight on the site's own English text (Latin) and on its own joined",
        " * Arabic text (Arabic, scripts/fonts/arabic_metrics.ts).",
        " */",
        "",
        face(family, "400 700", f'url("{urls["latin"]}") format("woff2")', latin_range),
        "",
        face(arabic_family, "400", f'url("{urls["arabic-400"]}") format("woff2")', arabic_range),
        "",
        face(arabic_family, "600", f'url("{urls["arabic-600"]}") format("woff2")', arabic_range),
    ]
    fallback_families = []
    latin_letters = site_letters()
    report["latinMetricCorpusCharacters"] = sum(latin_letters.values())
    for (script, weight), entries in FALLBACKS.items():
        letters = latin_letters if script == "latin" else LETTERS_AR
        base = family if script == "latin" else arabic_family
        for suffix, local_names, path in entries:
            fb = load_fallback(path)
            label = f"{base} {suffix}"
            if fb is None:
                report["fallbacks"][f"{label} {weight}"] = "not measured: font not on this machine"
                continue
            joined = ARABIC_JOINED["faces"].get(f"{label} {weight}") if script == "arabic" else None
            metrics = overrides(references[(script, weight)], fb, letters,
                                joined["sizeAdjust"] if isinstance(joined, dict) else None)
            report["fallbacks"][f"{label} {weight}"] = metrics
            if label not in fallback_families:
                fallback_families.append(label)
            src = ", ".join(f'local("{n}")' for n in local_names)
            css += ["", face(label, str(weight), src,
                             latin_range if script == "latin" else arabic_range, metrics)]
    # Every weight the site uses maps to a real face (Latin 400-700 variable, Arabic 400/600), so
    # nothing is synthesized; this makes that explicit for fallbacks and missing faces too.
    stack = ", ".join(f'"{f}"' for f in [family, arabic_family, *fallback_families])
    css += ["", ":root {", "  font-synthesis-weight: none;", "}", ""]
    (out / "fonts.css").write_text("\n".join(css), encoding="utf-8", newline="\n")
    (out / "fonts.ts").write_text(
        "// Generated by scripts/fonts/build_plex.py. Do not edit; change the script and rerun it.\n"
        "// The content-hashed Latin file of src/styles/fonts.css, which BaseLayout preloads on\n"
        "// every page (it holds the Latin UI and the author name).\n\n"
        f'export const latinFontUrl = "{urls["latin"]}";\n\n'
        "// The Arabic 400 file, which BaseLayout preloads on Arabic pages only: font-swap CLS on /ar/\n"
        "// measured above 0.005 on the Linux CI runner without it.\n"
        f'export const arabicFontUrl = "{urls["arabic-400"]}";\n',
        encoding="utf-8",
        newline="\n",
    )
    (out / "fonts" / "OFL.txt").write_bytes(fetch("ofl-plex"))
    report["fontStack"] = stack
    report["pageBytes"] = {
        "English page": report["files"]["latin"]["bytes"],
        "Arabic page, 400 only": report["files"]["latin"]["bytes"] + report["files"]["arabic-400"]["bytes"],
        "Arabic page, 400 and 600": sum(f["bytes"] for f in report["files"].values()),
    }  # fmt: skip
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), "utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if any(f["reservedNameInNames"] for f in report["files"].values()):
        sys.exit("Reserved Font Name found in an output's name table")
    print(f"\nWritten to {out}")


if __name__ == "__main__":
    main()
