#!/usr/bin/env python3
"""Prepare the NearKart Rider launcher icon from the original supplied artwork."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "Screenshot_20261207_175938_Claude.jpg"
OUTPUT = ROOT / "nearkart-rider-icon.png"

with Image.open(SOURCE) as source:
    source = source.convert("RGB")
    width, height = source.size
    if width < 800 or height < width:
        raise ValueError(f"Unexpected source dimensions: {source.size}")

    # The original image is 1080x1118. Use width-based coordinates so the
    # square blue icon is cropped without including the pale canvas below it.
    left = round(width * 0.125)
    top = round(width * 0.145)
    right = round(width * 0.879)
    side = right - left
    artwork = source.crop((left, top, right, top + side))

size = 1024
artwork = artwork.resize((size, size), Image.Resampling.LANCZOS)

# Antialiased rounded transparency removes the pale/white outer frame.
scale = 4
mask_large = Image.new("L", (size * scale, size * scale), 0)
radius = round(size * 0.18) * scale
ImageDraw.Draw(mask_large).rounded_rectangle(
    (0, 0, size * scale - 1, size * scale - 1), radius=radius, fill=255
)
mask = mask_large.resize((size, size), Image.Resampling.LANCZOS)

result = artwork.convert("RGBA")
result.putalpha(mask)
result.save(OUTPUT, format="PNG", optimize=True)
print(f"Prepared {OUTPUT} ({size}x{size} RGBA)")
