"""Generates the image format converter fixtures in this folder.

Local tool only: the outputs are committed, tests read the committed bytes and CI never runs
Python. Pixels are a geometric pattern; metadata is written through Pillow's own writers, so the
files carry the EXIF, GPS and text a converter must drop. Usage and the file list:
tests/fixtures/images/README.md.

    python tests/fixtures/images/converters/generate.py
"""

import io
from pathlib import Path

from PIL import Image, ImageDraw, features
from PIL.PngImagePlugin import PngInfo

OUT = Path(__file__).resolve().parent
W, H = 160, 120

# A public landmark (Galata Tower, Istanbul), approximate.
GPS = {1: "N", 2: (41.0, 1.0, 32.0), 3: "E", 4: (28.0, 58.0, 27.0)}


def exif(orientation: int | None = None) -> Image.Exif:
    data = Image.Exif()
    data[0x010F] = "Avelqor"  # Make
    data[0x0110] = "Synthetic Fixture"  # Model
    data[0x0131] = "avelqor-fixture-generator 1"  # Software
    data[0x0132] = "2026:11:15 12:00:00"  # DateTime
    data[0x013B] = "Avelqor Studio"  # Artist
    if orientation is not None:
        data[0x0112] = orientation
    data.get_ifd(0x8825).update(GPS)
    return data


def pattern(fill: tuple[int, int, int], alpha: bool = False, w: int = W, h: int = H) -> Image.Image:
    """Solid background, a dark bar along the top edge (shows orientation) and a white disc.
    With alpha, the left quarter is fully transparent."""
    image = Image.new("RGBA", (w, h), (*fill, 255))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, w - 1, h // 8), fill=(20, 20, 20, 255))
    draw.ellipse((w // 3, h // 3, w // 3 + h // 3, 2 * h // 3), fill=(255, 255, 255, 255))
    if alpha:
        draw.rectangle((0, 0, w // 4 - 1, h - 1), fill=(0, 0, 0, 0))
    return image if alpha else image.convert("RGB")


def landscape() -> Image.Image:
    """An 800 × 600 photo-like scene: a sky gradient, a sun, two hills, seeded noise, a slight blur."""
    import random

    from PIL import ImageFilter

    w, h = 800, 600
    image = Image.new("RGB", (w, h))
    pixels = image.load()
    rnd = random.Random(7)
    for y in range(h):
        t = y / h
        if y < h * 0.6:
            base = (int(70 + 120 * t), int(130 + 90 * t), int(200 + 40 * t))
        else:
            base = (int(60 + 40 * t), int(120 - 30 * t), int(50 + 10 * t))
        for x in range(w):
            n = rnd.randint(-5, 5)
            pixels[x, y] = tuple(max(0, min(255, c + n)) for c in base)
    draw = ImageDraw.Draw(image)
    draw.ellipse((560, 70, 680, 190), fill=(250, 220, 120))
    draw.polygon([(0, 380), (180, 250), (360, 370), (540, 240), (800, 390), (800, 600), (0, 600)],
                 fill=(70, 110, 70))
    draw.polygon([(0, 470), (260, 380), (520, 470), (800, 420), (800, 600), (0, 600)],
                 fill=(90, 140, 80))
    return image.filter(ImageFilter.GaussianBlur(0.6))


TEAL = (16, 112, 128)
RED = (200, 40, 40)
GREEN = (40, 160, 70)
BLUE = (40, 70, 200)


def save(name: str, image: Image.Image, **options) -> None:
    buffer = io.BytesIO()
    image.save(buffer, **options)
    (OUT / name).write_bytes(buffer.getvalue())


def main() -> None:
    assert features.check("avif") and features.check_codec("libtiff") and features.check("webp")

    # PNG with transparency and text chunks; JPG with EXIF and GPS.
    info = PngInfo()
    info.add_text("Author", "Avelqor Studio")
    info.add_itxt("Description", "Synthetic converter fixture", lang="en")
    save("png-alpha-text.png", pattern(TEAL, alpha=True), format="PNG", pnginfo=info)
    save("jpeg-exif-gps.jpg", pattern(TEAL), format="JPEG", quality=90, exif=exif())

    # WebP: still with alpha and EXIF; animated, two frames.
    save("webp-alpha-exif.webp", pattern(TEAL, alpha=True), format="WEBP", lossless=True, exif=exif())
    save(
        "webp-animated.webp",
        pattern(RED),
        format="WEBP",
        save_all=True,
        append_images=[pattern(GREEN)],
        duration=500,
        loop=0,
        quality=80,
    )

    # GIF: still and animated (two frames, NETSCAPE2.0 loop).
    save("gif-still.gif", pattern(TEAL).quantize(64), format="GIF")
    save(
        "gif-animated.gif",
        pattern(RED).quantize(64),
        format="GIF",
        save_all=True,
        append_images=[pattern(GREEN).quantize(64)],
        duration=500,
        loop=0,
    )

    # BMP: 24-bit, bottom-up (Pillow's default).
    save("bmp-24.bmp", pattern(TEAL), format="BMP")

    # AVIF: still with alpha and EXIF; animated, two frames; a 1 × 1 probe for detect.ts.
    save("avif-alpha-exif.avif", pattern(TEAL, alpha=True), format="AVIF", quality=70, exif=exif())
    save(
        "avif-animated.avif",
        pattern(RED),
        format="AVIF",
        save_all=True,
        append_images=[pattern(GREEN)],
        duration=500,
        quality=60,
    )

    # TIFF: three pages (LZW), one file per other compression, 16-bit grey, CMYK, and EXIF + GPS
    # with Orientation 6 (stored sideways: the decoder must turn it upright to 160 × 120).
    pages = [pattern(RED), pattern(GREEN), pattern(BLUE)]
    save("tiff-lzw-3-pages.tiff", pages[0], format="TIFF", compression="tiff_lzw", save_all=True,
         append_images=pages[1:])
    save("tiff-deflate.tiff", pattern(TEAL, alpha=True), format="TIFF", compression="tiff_adobe_deflate")
    save("tiff-jpeg.tiff", pattern(TEAL), format="TIFF", compression="jpeg", quality=90)
    save("tiff-packbits.tiff", pattern(TEAL), format="TIFF", compression="packbits")
    grey16 = pattern(TEAL).convert("L").point(lambda v: v * 257, mode="I").convert("I;16")
    save("tiff-grey-16bit.tiff", grey16, format="TIFF")
    save("tiff-cmyk.tiff", pattern(TEAL).convert("CMYK"), format="TIFF", compression="tiff_lzw")
    sideways = pattern(TEAL).transpose(Image.Transpose.ROTATE_90)  # 120 × 160 stored
    save("tiff-exif-orientation-6.tiff", sideways, format="TIFF", compression="tiff_lzw",
         exif=exif(orientation=6))
    # 1-bit fax compressions: black bar along the top, black disc, white elsewhere.
    fax = Image.new("1", (W, H), 1)
    draw = ImageDraw.Draw(fax)
    draw.rectangle((0, 0, W - 1, H // 8), fill=0)
    draw.ellipse((W // 3, H // 3, W // 3 + H // 3, 2 * H // 3), fill=0)
    save("tiff-g4-1bit.tiff", fax, format="TIFF", compression="group4")
    save("tiff-g3-1bit.tiff", fax, format="TIFF", compression="group3")

    # Photo-like 800 × 600 scenes for the worked examples and size checks: sky, sun and
    # hills with seeded noise; the alpha versions are a rounded card on transparency.
    photo = landscape()
    card = Image.new("L", photo.size, 0)
    ImageDraw.Draw(card).rounded_rectangle((40, 40, 759, 559), radius=120, fill=255)
    photo_alpha = photo.convert("RGBA")
    photo_alpha.putalpha(card)
    info = PngInfo()
    info.add_text("Author", "Avelqor Studio")
    save("photo-alpha.png", photo_alpha, format="PNG", optimize=True, pnginfo=info)
    save("photo.jpg", photo, format="JPEG", quality=90, exif=exif())
    save("photo.webp", photo, format="WEBP", quality=80, exif=exif())
    save("photo-alpha.webp", photo_alpha, format="WEBP", quality=80, exif=exif())
    # The same scenes as AVIF: what phones and websites now save.
    save("photo.avif", photo, format="AVIF", quality=60, exif=exif())
    save("photo-alpha.avif", photo_alpha, format="AVIF", quality=60, exif=exif())
    # A 3-page uncompressed TIFF at 200 × 150, as a scanner writes it (the TIFF to JPG worked example):
    # the scene, the scene mirrored, and the scene in gray, so the pages differ.
    small = photo.resize((200, 150), Image.Resampling.LANCZOS)
    scan = [small, small.transpose(Image.Transpose.FLIP_LEFT_RIGHT), small.convert("L").convert("RGB")]
    save("scan-3-pages.tiff", scan[0], format="TIFF", compression="raw", save_all=True,
         append_images=scan[1:])

    print("\n".join(sorted(p.name for p in OUT.iterdir() if p.suffix != ".py")))


if __name__ == "__main__":
    main()
