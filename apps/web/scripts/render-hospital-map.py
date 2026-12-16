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


def streets(roads, buildings):
    # One transparent street layer stays fixed while the water underneath changes.
    image = Image.new("RGBA", (SIZE, SIZE))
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
    return image


def export(image, name, size):
    for suffix, width in [("", size), ("-small", size // 2)]:
        target = WEB / "public" / "map" / f"hospital-{name}{suffix}.webp"
        layer = image.resize((width, width), Image.Resampling.LANCZOS)
        if name == "streets" and suffix:
            # Three coverage levels retain soft street edges without a large lossless alpha plane.
            layer.putalpha(layer.getchannel("A").point(lambda a: 127.5 * round(a / 127.5)))
        layer.save(target, quality=78, method=6)


def travel(path):
    return dict(seconds=path["time_s"], meters=path["length_m"], points=route_points(path["coords"]))


def main():
    engine = get_engine(REGION)
    preset = engine.public_meta()["presets"][PRESET]
    controls = {k: preset[k] for k in ("rain", "duration", "surge", "clog")}
    sample = dict(region=REGION, preset=PRESET, **TRIP, **controls)
    for mode, params in [("flooded", controls), ("clear-drains", {**controls, "clog": 0.0})]:
        result = engine.simulate(**params, **TRIP, overlay=False)
        route = result["route"]
        if not route["dry"] or not route["current"] or not route["blocked"]:
            raise ValueError(f"Expected a detour in {mode}. Review the example before exporting.")
        if mode == "flooded":
            sample.update(origin=route["dest"]["name"], destination=route["hospital"]["name"],
                          buildings=result["stats"]["buildings"]["total"], dry=travel(route["dry"]))
        elif sample["dry"] != travel(route["dry"]):
            raise ValueError("The two storms must share a dry baseline.")
        sample[mode] = dict(**travel(route["current"]),
                            blocked=[route_points(path) for path in route["blocked"]],
                            newlyCutOff=result["stats"]["access"]["newly_cut_off"])
        # Fine street geometry sits over a much coarser modeled depth grid.
        export(ground(engine, engine.predict(Scenario.make(**params))[2]), mode, 900)
    static = engine.region.out_dir / "static"
    roads = json.loads((static / "roads.json").read_bytes())
    buildings = json.loads((static / "buildings.json").read_bytes())
    export(ground(engine, None), "dry", 900)
    export(streets(roads, buildings), "streets", SIZE)
    (WEB / "src/features/landing/hospital.json").write_text(json.dumps(sample, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
