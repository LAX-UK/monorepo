"""Regenerates og-fonts/montserrat-latin-600.ttf: the face of the LAX social card (src/og-image.ts).

`next/og` (Satori) reads neither WOFF2 nor variable fonts, so the card needs a static TrueType
instance of the Montserrat we already ship. It is cut from fonts/montserrat-latin-wght-normal.woff2
at weight 600 and keeps that file's latin subset. Licence: fonts/OFL-montserrat.txt. It sits
outside fonts/, which hosted sign-in mirrors file for file and does not need it.

    python3 -m venv /tmp/lax-glyphs && /tmp/lax-glyphs/bin/pip install fonttools brotli
    /tmp/lax-glyphs/bin/python packages/branding/scripts/instance-og-font.py
"""

from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FONTS = Path(__file__).resolve().parent.parent / "fonts"
SOURCE = FONTS / "montserrat-latin-wght-normal.woff2"
TARGET = FONTS.parent / "og-fonts" / "montserrat-latin-600.ttf"
WEIGHT = 600


def main() -> None:
    font = instantiateVariableFont(TTFont(SOURCE), {"wght": WEIGHT})
    font.flavor = None
    font.save(TARGET)
    print(f"wrote {TARGET.relative_to(FONTS.parent)}")


if __name__ == "__main__":
    main()
