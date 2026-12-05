"""Candidate check: builds IBM Plex Sans / IBM Plex Sans Arabic subsets into a temporary
folder and measures them against the typography checks. Nothing is written to public/ or src/.

Licensing finding (2026-11-08): both fonts are OFL 1.1 with Reserved Font Name "Plex". A subset is
a Modified Version (OFL-FAQ 2.6) and may not use the RFN (licence condition 3, OFL-FAQ 5.4) unless
IBM grants written permission (OFL-FAQ 5.8). Shipping our own subsets therefore needs either a
renamed family or IBM's permission; the site ships a renamed family. The candidates here are renamed to
"AQ Candidate Sans" / "AQ Candidate Sans Arabic" (name IDs 1-4, 6, 16, 17, 25 and the variable
font's instance PostScript names) so that even the scratch files carry no RFN; rename() fails if
any record still holds it. The name is a placeholder, not a proposal. (Before 2026-11-09 the
instance PostScript names kept "IBMPlexSans-…" and the 600 file was labelled Regular.)

Usage: python scripts/fonts/plex_check.py [--out DIR] [--json FILE]
"""

import argparse
import hashlib
import io
import json
import sys
import tempfile
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

COMMIT = "86aced91de05cd4f96a06838124cca45be337b2b"
BASE = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl"
SOURCES = {
    "plex": (f"{BASE}/ibmplexsans/IBMPlexSans%5Bwdth,wght%5D.ttf",
             "3b031aa4216174205bd8471f88a49b91f093169e9e87bd5262242bc5967fe2e3"),
    "ar400": (f"{BASE}/ibmplexsansarabic/IBMPlexSansArabic-Regular.ttf",
              "6f611412270a132bbac838da9259d4c68569b4175f3b3b8fa3fa36a30b56dab9"),
    "ar600": (f"{BASE}/ibmplexsansarabic/IBMPlexSansArabic-SemiBold.ttf",
              "597bd5502e5997be4414e4c9c88834b30ff3784250c84f20bce2b20e53ebd467"),
    "ofl-plex": (f"{BASE}/ibmplexsans/OFL.txt",
                 "7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da"),
    "ofl-ar": (f"{BASE}/ibmplexsansarabic/OFL.txt",
               "7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da"),
}  # fmt: skip

# Latin: Google's "latin" range, the Turkish letters İ ı Ğ ğ Ş ş (as in the Inter file), ₺ U+20BA
# and the non-breaking hyphen U+2011 (in U+2000-206F). « » are in Latin-1.
LATIN_RANGE = (
    "U+0000-00FF, U+011E-011F, U+0130-0131, U+0152-0153, U+015E-015F, U+02BB-02BC, U+02C6, "
    "U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+20BA, U+2122, U+2191, "
    "U+2193, U+2212, U+2215, U+FEFF, U+FFFD"
)
# Arabic: the Arabic blocks and presentation forms, ZWNJ/ZWJ/LRM/RLM, and « » (Google's arabic
# subset drops them). Western digits and Latin come from the Latin file (first in the stack).
ARABIC_RANGE = (
    "U+00AB, U+00BB, U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, "
    "U+08E3-08FF, U+200C-200F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC"
)

LATIN_FEATURES = ["calt", "ccmp", "kern", "liga", "locl", "mark", "mkmk", "tnum", "zero"]
ARABIC_FEATURES = ["calt", "ccmp", "curs", "fina", "init", "isol", "kern", "liga", "locl",
                   "mark", "medi", "mkmk", "rlig"]  # fmt: skip
REQUIRED_SHAPING = ["init", "medi", "fina", "isol", "rlig", "mark", "mkmk"]
NAME_IDS = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]

COVERAGE = {
    "Turkish letters": "İıĞğŞşÇçÖöÜü",
    "Turkish lira": "₺",
    "Author name": "Suliaman İbrahim",
    "Non-breaking hyphen U+2011": "\u2011",
    "Western digits": "0123456789",
    "Arabic letters": "ابتثجحخدذرزسشصضطظعغفقكلمنهوي",
    "Arabic harakat": "\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652",
    "Arabic punctuation": "،؛؟«»",
}

# Fallback faces measured against the candidate (local fonts on this machine).
FALLBACKS = {
    "latin": [("Arial", "C:/Windows/Fonts/arial.ttf")],
    "arabic": [("Segoe UI", "C:/Windows/Fonts/segoeui.ttf"), ("Arial", "C:/Windows/Fonts/arial.ttf")],
}  # fmt: skip
LETTERS_EN = {
    " ": 0.1818, "e": 0.1033, "t": 0.0738, "a": 0.0661, "o": 0.0610, "i": 0.0567, "n": 0.0563,
    "s": 0.0525, "r": 0.0496, "h": 0.0444, "l": 0.0329, "d": 0.0313, "c": 0.0257, "u": 0.0225,
    "m": 0.0201, "f": 0.0181, "p": 0.0172, "g": 0.0158, "w": 0.0153, "y": 0.0144, "b": 0.0122,
    "v": 0.0083, "k": 0.0060, "x": 0.0015, "j": 0.0010, "q": 0.0009, "z": 0.0007,
}  # fmt: skip
# Unweighted Arabic letters plus space for the Arabic average width (no frequency table at hand).
LETTERS_AR = " ابتثجحخدذرزسشصضطظعغفقكلمنهوي"


def fetch(key: str) -> bytes:
    url, sha = SOURCES[key]
    cache = Path(tempfile.gettempdir()) / "avelqor-fonts" / f"plex-{key}"
    data = cache.read_bytes() if cache.exists() else urllib.request.urlopen(url).read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != sha:
        sys.exit(f"Checksum mismatch for {key}: {digest} != {sha}")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_bytes(data)
    return data


RIBBI = ("Regular", "Bold", "Italic", "Bold Italic")
# Reserved Font Name (OFL condition 3): no name record of a Modified Version may contain it.
RESERVED = "plex"


def rename(font: TTFont, family: str) -> None:
    """Renames a subset completely: the family and style records (IDs 1-4, 6, 16, 17, 25) and the
    PostScript names of a variable font's named instances (fvar), which also carry the original
    family. Raises if any name record still contains the Reserved Font Name afterwards."""
    name = font["name"]
    sub = (name.getDebugName(17) or name.getDebugName(2) or "Regular").strip()
    ps_family = family.replace(" ", "")
    ps_sub = sub.replace(" ", "")
    values = {
        1: family if sub in RIBBI else f"{family} {sub}",
        2: sub if sub in RIBBI else "Regular",
        3: f"{ps_family}-{ps_sub}",
        4: family if sub == "Regular" else f"{family} {sub}",
        6: f"{ps_family}-{ps_sub}",
        16: family,
        17: sub,
        25: ps_family,
    }
    for record in name.names:
        if record.nameID in values:
            record.string = values[record.nameID]
    if "fvar" in font:
        for instance in font["fvar"].instances:
            if instance.postscriptNameID not in (None, 0xFFFF):
                style = (name.getDebugName(instance.subfamilyNameID) or "").replace(" ", "")
                name.setName(f"{ps_family}-{style}", instance.postscriptNameID, 3, 1, 0x409)
                for record in name.names:
                    if record.nameID == instance.postscriptNameID:
                        record.string = f"{ps_family}-{style}"
    left = [(r.nameID, r.toUnicode()) for r in name.names if RESERVED in r.toUnicode().lower()]
    if left:
        sys.exit(f"Reserved Font Name left in name records: {left}")


def build(source: bytes, unicodes: str, features: list[str], family: str, limits=None) -> bytes:
    font = TTFont(io.BytesIO(source))
    # fontTools stamps the current time into head.modified on save, which changes the bytes (and,
    # through brotli, the size) of every build. Keep the source's timestamp so the same inputs give
    # the same file and the same hashed filename.
    modified = font["head"].modified
    if limits:
        # Save and reload the instance: subsetting a lazily loaded instance fails.
        instance = io.BytesIO()
        instancer.instantiateVariableFont(font, limits).save(instance)
        font = TTFont(io.BytesIO(instance.getvalue()))
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = features
    options.name_IDs = NAME_IDS
    sub = subset.Subsetter(options)
    sub.populate(unicodes=subset.parse_unicodes(unicodes.replace(" ", "")))
    sub.subset(font)
    rename(font, family)
    font.flavor = "woff2"
    font["head"].modified = modified
    font.recalcTimestamp = False
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()


def features(font: TTFont) -> list[str]:
    tags = set()
    for table in ("GSUB", "GPOS"):
        if table in font:
            tags |= {r.FeatureTag for r in font[table].table.FeatureList.FeatureRecord}
    return sorted(tags)


def ranges(codepoints: list[int]) -> str:
    out, start, prev = [], None, None
    for cp in sorted(codepoints):
        if start is None:
            start = prev = cp
        elif cp == prev + 1:
            prev = cp
        else:
            out.append((start, prev))
            start = prev = cp
    if start is not None:
        out.append((start, prev))
    return ", ".join(f"U+{a:04X}" if a == b else f"U+{a:04X}-{b:04X}" for a, b in out)


def avg_width(font: TTFont, letters) -> float:
    cmap, hmtx = font.getBestCmap(), font["hmtx"]
    weights = letters if isinstance(letters, dict) else {c: 1 for c in letters}
    pairs = [(hmtx[cmap[ord(c)]][0], w) for c, w in weights.items() if ord(c) in cmap]
    return sum(a * w for a, w in pairs) / sum(w for _, w in pairs) / font["head"].unitsPerEm


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(Path(tempfile.gettempdir()) / "avelqor-plex-candidates"))
    parser.add_argument("--json")
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    plex, ar400, ar600 = fetch("plex"), fetch("ar400"), fetch("ar600")
    ofl_same = fetch("ofl-plex") == fetch("ofl-ar")
    files = {
        "latin-400-700": build(plex, LATIN_RANGE, LATIN_FEATURES, "AQ Candidate Sans",
                               {"wdth": 100, "wght": (400, 700)}),
        "arabic-400": build(ar400, ARABIC_RANGE, ARABIC_FEATURES, "AQ Candidate Sans Arabic"),
        "arabic-600": build(ar600, ARABIC_RANGE, ARABIC_FEATURES, "AQ Candidate Sans Arabic"),
    }  # fmt: skip
    report = {"commit": COMMIT, "oflTextsIdentical": ofl_same, "files": {}, "coverage": {}}
    fonts = {}
    for name, data in files.items():
        (out / f"candidate-{name}.woff2").write_bytes(data)
        font = TTFont(io.BytesIO(data))
        fonts[name] = font
        cps = sorted(font.getBestCmap())
        declared = set(subset.parse_unicodes((LATIN_RANGE if name.startswith("latin") else ARABIC_RANGE).replace(" ", "")))
        report["files"][name] = {
            "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "codepoints": len(cps),
            "cmapRanges": ranges(cps),
            "declaredButMissing": ranges(sorted(declared - set(cps))),
            "outsideDeclared": ranges(sorted(set(cps) - declared)),
            "features": features(font),
            "missingShaping": [] if name.startswith("latin") else
                sorted(set(REQUIRED_SHAPING) - set(features(font))),
        }  # fmt: skip
    union = set(fonts["latin-400-700"].getBestCmap()) | set(fonts["arabic-400"].getBestCmap())
    for label, text in COVERAGE.items():
        missing = [f"U+{ord(c):04X}" for c in text if c != " " and ord(c) not in union]
        report["coverage"][label] = "ok" if not missing else f"missing {missing}"

    # Clipping headroom: tallest and deepest glyph (Arabic with marks) against the line box.
    head = fonts["arabic-600"]["head"]
    upm = head.unitsPerEm
    hhea = fonts["arabic-600"]["hhea"]
    report["arabicMetrics"] = {
        "unitsPerEm": upm, "hheaAscender": hhea.ascent, "hheaDescender": hhea.descent,
        "yMax": head.yMax, "yMin": head.yMin,
        "contentHeightEm": round((hhea.ascent - hhea.descent) / upm, 3),
        "inkHeightEm": round((head.yMax - head.yMin) / upm, 3),
    }  # fmt: skip
    lh = {}
    for line_height in (1.5, 1.6):
        for px in (14, 16, 20):
            half_leading = (line_height * upm - (hhea.ascent - hhea.descent)) / 2
            top = hhea.ascent + half_leading - head.yMax
            bottom = -hhea.descent + half_leading + head.yMin
            lh[f"{line_height}@{px}px"] = {
                "spaceAboveInkPx": round(top / upm * px, 2),
                "spaceBelowInkPx": round(bottom / upm * px, 2),
            }
    report["arabicLineBox"] = lh

    metrics = {}
    reference = {
        "latin": instancer.instantiateVariableFont(
            TTFont(io.BytesIO(plex)), {"wdth": 100, "wght": 400}),
        "arabic": TTFont(io.BytesIO(ar400)),
    }  # fmt: skip
    for script, faces in FALLBACKS.items():
        ref = reference[script]
        letters = LETTERS_EN if script == "latin" else LETTERS_AR
        ref_width = avg_width(ref, letters)
        rh, rupm = ref["hhea"], ref["head"].unitsPerEm
        for label, path in faces:
            if not Path(path).exists():
                metrics[f"{script}:{label}"] = "not on this machine"
                continue
            fb = TTFont(path)
            size_adjust = ref_width / avg_width(fb, letters)
            metrics[f"{script}:{label}"] = {
                "size-adjust": f"{size_adjust * 100:.2f}%",
                "ascent-override": f"{rh.ascent / rupm / size_adjust * 100:.2f}%",
                "descent-override": f"{-rh.descent / rupm / size_adjust * 100:.2f}%",
                "line-gap-override": f"{rh.lineGap / rupm / size_adjust * 100:.2f}%",
            }
    report["fallbackMetrics"] = metrics
    total = {k: v["bytes"] for k, v in report["files"].items()}
    report["pageBytes"] = {
        "English page (Latin only)": total["latin-400-700"],
        "Arabic page, 400 only": total["latin-400-700"] + total["arabic-400"],
        "Arabic page, 400 and 600": sum(total.values()),
    }
    text = json.dumps(report, ensure_ascii=False, indent=2)
    if args.json:
        Path(args.json).write_text(text, encoding="utf-8")
    print(text)
    print(f"\nCandidates written to {out}")


if __name__ == "__main__":
    main()
