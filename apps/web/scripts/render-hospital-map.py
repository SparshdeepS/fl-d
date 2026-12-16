"""Plot the bundled hospital example from the prepared AquaGrid region.

From the repository root:
PYTHONPATH=simulator/backend simulator/.venv/bin/python apps/web/scripts/render-hospital-map.py
"""
import json
from math import cos, radians, sin
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import map_coordinates

from aquagrid.engine import Scenario, get_engine

WEB = Path(__file__).resolve().parents[1]
REGION = "medical-center-brays"
PRESET = "taxday"
TRIP = dict(hospital="red-duke-trauma-institute", dest="museum-district", vehicle="ambulance")
# Local oblique projection, in a 1000-unit square shared with the SVG route.
LON, LAT = -95.3917, 29.7207
ANGLE = radians(10)
C, S = cos(ANGLE), sin(ANGLE)
SCALE = 0.45
PITCH = 0.77
SIZE = 1800


def project(lon, lat):
    x = (lon - LON) * 111320 * cos(radians(LAT))
    y = (LAT - lat) * 110850
    return 500 + SCALE * (C * x - S * y), 500 + SCALE * PITCH * (S * x + C * y)


def route_points(coords):
    # The hospital is the graph source. Draw from the neighborhood to the hospital.
    return [[round(x, 1), round(y, 1)] for x, y in (project(*p) for p in reversed(coords))]


def ground(engine, depth):
    west, south, east, north = engine.meta["grid"]["bounds"]
    pixels = (np.arange(SIZE, dtype=np.float32) + 0.5) * (1000 / SIZE) - 500
    x = pixels / SCALE
    y = pixels[:, None] / (SCALE * PITCH)
    lon = LON + (C * x + S * y) / (111320 * cos(radians(LAT)))
    lat = LAT - (C * y - S * x) / 110850
    grid = engine.grid
    sample = [(north - lat) * grid.height / (north - south) - 0.5,
              (lon - west) * grid.width / (east - west) - 0.5]
    with np.load(engine.region.out_dir / "rasters.npz") as data:
        water = map_coordinates(data["water"].astype(float), sample, order=1)
        density = map_coordinates(data["imperv"], sample, order=1).clip(0, 1)
    rgb = np.array([21, 47, 47]) + density[:, :, None] * [5, -7, 5]
    rgb[water > 0.45] = [29, 84, 105]
    if depth is not None:
        mask = np.zeros((grid.height, grid.width), dtype=np.float32)
        mask[engine.cell_rc] = depth
        meters = map_coordinates(mask, sample, order=1).clip(0, 1.2)
        for threshold, color in [(0.03, [30, 69, 89]), (0.08, [31, 87, 115]),
                                 (0.15, [31, 107, 148]), (0.3, [28, 132, 177]), (0.6, [42, 157, 192])]:
            rgb[meters >= threshold] = color
    return Image.fromarray(rgb.astype(np.uint8))


def plot(engine, depth, roads, buildings, name):
    image = ground(engine, depth)
    draw = ImageDraw.Draw(image)
    ratio = SIZE / 1000

    def screen(coords):
        return [(round(x * ratio), round(y * ratio)) for x, y in (project(*p) for p in coords)]

    for path, kind in zip(roads["paths"], roads["cls"]):
        points = screen(path)
        width = (10, 9, 8, 6, 4, 3, 2, 2)[kind]
        draw.line(points, fill=(84, 111, 123) if kind <= 4 else (55, 81, 96), width=width, joint="curve")
    blocks = []
    for poly, height in zip(buildings["polys"], buildings["h"]):
        pts = screen(poly)
        x, y = pts[0]
        if -200 < x < SIZE + 200 and -200 < y < SIZE + 200:
            blocks.append((y, pts, max(2, round(height * ratio * SCALE * 0.7))))
    for _, base, h in sorted(blocks):
        roof = [(x, y - h) for x, y in base]
        for a, b, c, d in zip(base, base[1:], roof[1:], roof):
            shade = (45, 66, 79) if a[1] > b[1] else (69, 93, 105)
            draw.polygon([a, b, c, d], fill=shade)
        brightness = min(48, h)
        draw.polygon(roof, fill=(108 + brightness, 135 + brightness, 143 + brightness),
                     outline=(145, 167, 174))
    directory = WEB / "public" / "map"
    image.save(directory / f"hospital-{name}.webp", quality=78, method=6)
    phone = image.resize((900, 900), Image.Resampling.LANCZOS)
    phone.save(directory / f"hospital-{name}-small.webp", quality=80, method=6)


def main():
    engine = get_engine(REGION)
    preset = engine.public_meta()["presets"][PRESET]
    controls = {k: preset[k] for k in ("rain", "duration", "surge", "clog")}
    result = engine.simulate(**controls, **TRIP, overlay=False)
    route = result["route"]
    if not route["dry"] or not route["current"] or not route["blocked"]:
        raise ValueError("Select a hospital route with a modeled detour before updating the example.")
    sample = dict(region=REGION, preset=PRESET, **TRIP, **controls,
                  origin=route["dest"]["name"], destination=route["hospital"]["name"],
                  blocked=[route_points(path) for path in route["blocked"]])
    for mode, key in [("dry", "dry"), ("flooded", "current")]:
        path = route[key]
        sample[mode] = dict(seconds=path["time_s"], meters=path["length_m"], points=route_points(path["coords"]))
    static = engine.region.out_dir / "static"
    roads = json.loads((static / "roads.json").read_bytes())
    buildings = json.loads((static / "buildings.json").read_bytes())
    plot(engine, None, roads, buildings, "dry")
    plot(engine, engine.predict(Scenario.make(**controls))[2], roads, buildings, "flooded")
    (WEB / "src/features/landing/hospital.json").write_text(json.dumps(sample, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
