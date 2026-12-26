"""Build the two images that start the landing globe from files already in the project.

earth-natural.webp joins Cesium's bundled Natural Earth II tiles. houston-preview.webp
is a small copy of houston-usgs.webp, shown while the full aerial photo loads.

From the repository root, with Pillow installed:
python3 apps/web/scripts/build-earth-textures.py
"""
from pathlib import Path

from PIL import Image

WEB = Path(__file__).resolve().parents[1]
TILES = WEB / "node_modules/cesium/Build/Cesium/Assets/Textures/NaturalEarthII/2"
MAP = WEB / "public/map"

world = Image.new("RGB", (2048, 1024))
for column in range(8):
    for row in range(4):
        # TMS rows count up from the south pole.
        with Image.open(TILES / str(column) / f"{row}.jpg") as tile:
            world.paste(tile, (column * 256, (3 - row) * 256))
world.save(MAP / "earth-natural.webp", quality=70, method=6)

with Image.open(MAP / "houston-usgs.webp") as aerial:
    aerial.resize((800, 633), Image.LANCZOS).save(MAP / "houston-preview.webp", quality=60, method=6)

for name in ("earth-natural.webp", "houston-preview.webp"):
    print(f"{name}: {(MAP / name).stat().st_size:,} bytes")
