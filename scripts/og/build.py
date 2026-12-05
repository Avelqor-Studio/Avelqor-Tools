"""Default social image: one generic light image,
1200x630, for every page until per-hub images exist.

Composition: the supplied Brand v2 export `01-Primary-Logo/Transparent/logo-full-light.png` (its
SHA-256 is checked against docs/brand/v2.sha256), only resized (premultiplied-alpha Lanczos, as the
header derivatives), centered on the light page color #F3F5F4 (`--paper`). No
recolor, tint, filter, crop or text. Writes
public/og/default-1200x630.png; the site build never runs Python. The brand kit it reads from
`Brand/` is not part of this repository: place the kit there before running it.

    python scripts/og/build.py
"""

import hashlib
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = "01-Primary-Logo/Transparent/logo-full-light.png"
OUT = ROOT / "public/og/default-1200x630.png"
SIZE = (1200, 630)
PAPER = (0xF3, 0xF5, 0xF4, 255)
# The logo's width on the card: 70% of 1200 px, centered both ways.
LOGO_WIDTH = 840


def main() -> None:
    source = ROOT / "Brand" / SOURCE
    data = source.read_bytes()
    listed = next(
        line.split()[0]
        for line in (ROOT / "docs/brand/v2.sha256").read_text(encoding="utf-8").splitlines()
        if line.endswith(f"*./{SOURCE}")
    )
    if hashlib.sha256(data).hexdigest() != listed:
        raise SystemExit(f"{SOURCE} does not match docs/brand/v2.sha256")
    logo = Image.open(source)
    if logo.mode != "RGBA":
        raise SystemExit(f"{SOURCE} is {logo.mode}, expected RGBA")
    height = round(logo.height * LOGO_WIDTH / logo.width)
    resized = logo.convert("RGBa").resize((LOGO_WIDTH, height), Image.Resampling.LANCZOS)
    resized = resized.convert("RGBA")
    card = Image.new("RGBA", SIZE, PAPER)
    card.alpha_composite(resized, ((SIZE[0] - LOGO_WIDTH) // 2, (SIZE[1] - height) // 2))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    card.convert("RGB").save(OUT, "PNG", optimize=True)
    print(f"{OUT.relative_to(ROOT)}: {SIZE[0]}x{SIZE[1]}, logo {LOGO_WIDTH}x{height}, {OUT.stat().st_size} B")


if __name__ == "__main__":
    main()
