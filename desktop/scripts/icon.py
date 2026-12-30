"""Builds the desktop app's icons from the official ANXHIFY brand assets.

    build/icon.png        1024 px, the app icon (electron-builder turns it into
                          the .ico, .icns and the Linux sizes)
    build/tray.png        the Windows/Linux system-tray glyph, white on
    build/tray@2x.png     transparent so it reads on the dark taskbar
    build/tray@3x.png

Run from desktop/:  python scripts/icon.py
Source: F:/ACCIO/ANXHIFY/brand-assets (or $ANXHIFY_BRAND_ASSETS), falling back
to the copy checked in under app/public/brand.
"""

from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent.parent
BUILD = HERE / "build"


def source(name: str) -> Path:
    import os

    roots = [
        os.environ.get("ANXHIFY_BRAND_ASSETS", ""),
        r"F:/ACCIO/ANXHIFY/brand-assets",
        str(HERE.parent / "app" / "public" / "brand"),
    ]
    for root in roots:
        if root and (Path(root) / name).exists():
            return Path(root) / name
    raise SystemExit(f"ANXHIFY brand asset not found: {name}")


def rounded(icon: Image.Image, radius_ratio: float = 0.22) -> Image.Image:
    """Clip the square to the rounded square Windows/macOS draw app icons as."""
    icon = icon.convert("RGBA")
    w, h = icon.size
    radius = int(min(w, h) * radius_ratio)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(icon, (0, 0), mask)
    return out


def tray_glyph(size: int) -> Image.Image:
    """The monogram alone, white on transparent, cropped tight with a margin."""
    glyph = Image.open(source("web-app-manifest-512x512.png")).convert("L")
    alpha = glyph.point(lambda v: max(0, 255 - v))
    box = alpha.point(lambda v: 255 if v > 24 else 0).getbbox()
    if box:
        alpha = alpha.crop(box)
    pad = int(min(alpha.size) * 0.08)
    canvas = Image.new("L", (alpha.width + 2 * pad, alpha.height + 2 * pad), 0)
    canvas.paste(alpha, (pad, pad))
    side = max(canvas.size)
    square = Image.new("L", (side, side), 0)
    square.paste(canvas, ((side - canvas.width) // 2, (side - canvas.height) // 2))
    white = Image.new("RGBA", square.size, (255, 255, 255, 0))
    white.putalpha(square)
    return white.resize((size, size), Image.LANCZOS)


def main() -> None:
    BUILD.mkdir(exist_ok=True)
    icon = Image.open(source("web-app-manifest-512x512.png")).convert("RGBA")
    icon = rounded(icon).resize((1024, 1024), Image.LANCZOS)
    icon.save(BUILD / "icon.png")
    print("build/icon.png")

    for scale, suffix in ((1, ""), (2, "@2x"), (3, "@3x")):
        tray_glyph(16 * scale).save(BUILD / f"tray{suffix}.png")
        print(f"build/tray{suffix}.png")


if __name__ == "__main__":
    main()
