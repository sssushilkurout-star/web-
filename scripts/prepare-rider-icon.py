#!/usr/bin/env python3
"""Prepare the NearKart Rider launcher icon from the original supplied artwork.

The source image is the original 1080x1080 icon artwork. Crop only the blue
rounded-square icon, discard the pale outer canvas, and write a plain RGBA PNG
that Expo's Android image tooling can decode.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Screenshot_20261207_175938_Claude.jpg"
OUTPUT = ROOT / "nearkart-rider-icon.png"

with Image.open(SOURCE) as source:
    source = source.convert("RGB")
    width, height = source.size
    if width != height or width < 800:
        raise ValueError(f"Unexpected source dimensions: {source.size}")

    # The blue artwork occupies this area in the supplied original image.
    # Proportions keep the crop correct if the source is stored at another size.
    left = round(width * 0.125)
    top = round(height * 0.145)
    right = round(width * 0.879)
    bottom = round(height * 0.900)
    artwork = source.crop((left, top, right, bottom))

size = 1024
artwork = artwork.resize((size, size), Image.Resampling.LANCZOS)

# Remove the pale screenshot canvas around the blue rounded-square artwork.
mask = Image.new("L", (size, size), 0)
radius = round(size * 0.18)
ImageDraw.Draw(mask).rounded_rectangle(
    (0, 0, size - 1, size - 1), radius=radius, fill=255
)
mask = mask.filter(Image.Resampling.BICUBIC if hasattr(Image, "Resampling") else ImageFilter.BICUBIC)

result = artwork.convert("RGBA")
result.putalpha(mask)
# Explicit PNG output produces standard IHDR/IDAT/IEND chunks only.
result.save(OUTPUT, format="PNG", optimize=True)
print(f"Prepared {OUTPUT} ({size}x{size} RGBA)")
