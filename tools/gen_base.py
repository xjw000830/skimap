"""Base-area shapes for the 3D map: ski area boundary, parking lots, buildings and roads, on the ground.

Input: data/base_<resort>.json (tools/fetch_base.py) and the terrain of web/gen/<resort>_3d (tools/gen_3d.py).
Output: web/gen/<resort>_3d/base.json, positions in metres (x = east, y = north, h = height above sea):
    boundary:  [[x, y, h, x, y, h, ...], ...]   a point every 5 m, on the ground
    roads:     same
    parking:   [{"p": [x, y, h, ...], "rows": [[x, y, h, ...], ...], "name", "area": m2, "at": [x, y, h]}, ...]
               outline (closed, h = ground at each point), rows of cars (lines along the lot's long side every 16 m),
               OSM name (or null), area and a label point inside the lot
    buildings: [[base_h, height, x, y, x, y, ...], ...]   base_h = lowest ground under the outline
Service roads are kept only within 150 m of a building or parking lot (the others are mostly cat tracks
on the ski runs, which the run lines already show).

Usage: python3 tools/gen_base.py <resort> [...]
"""
import json, sys
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "tools"))
from terrain import Ground
from gen_3d import resample, LINE_STEP


def main(key):
    b = json.loads((ROOT / "data" / f"base_{key}.json").read_text())
    g = Ground(key); m = g.m
    inbox = lambda xy: (xy[:, 0] > m["x0"]) & (xy[:, 0] < m["x1"]) & (xy[:, 1] > m["y0"]) & (xy[:, 1] < m["y1"])

    def on_ground(ll):
        xy = resample(g.xy(ll), LINE_STEP)
        xy = xy[inbox(xy)]
        return np.round(np.column_stack([xy, g.h(xy)]), 1).ravel().tolist() if len(xy) > 1 else None

    out = {"boundary": [], "roads": [], "parking": [], "buildings": []}
    for r in b["boundary"]:
        p = on_ground(r)
        if p: out["boundary"].append(p)
    built = []
    for pk in b["parking"]:
        r, name = (pk["ring"], pk.get("name")) if isinstance(pk, dict) else (pk, None)
        xy = g.xy(r)
        if not inbox(xy).all() or len(xy) < 4: continue
        P = Polygon(xy)
        if not P.is_valid: P = P.buffer(0)
        if P.geom_type != "Polygon" or P.area < 50: continue
        built.append(P)
        # rows of parked cars, as painted maps draw them: lines along the lot's long side every 16 m
        rect = np.array(P.minimum_rotated_rectangle.exterior.coords)
        e1, e2 = rect[1] - rect[0], rect[2] - rect[1]
        along, across = (e1, e2) if np.hypot(*e1) >= np.hypot(*e2) else (e2, e1)
        u = along / np.hypot(*along); n = across / np.hypot(*across); W = np.hypot(*across)
        c = np.array(P.centroid.coords[0]); rows = []
        inner = P.buffer(-3)
        for d in np.arange(-W / 2 + 8, W / 2 - 4, 16):
            seg = inner.intersection(LineString([c + n * d - u * 2000, c + n * d + u * 2000]))
            for s_ in getattr(seg, "geoms", [seg]):
                if s_.geom_type == "LineString" and s_.length > 12:
                    q = np.array(s_.coords); rows.append(np.round(np.column_stack([q, g.h(q) + 0.3]), 1).ravel().tolist())
        lp = np.array(P.representative_point().coords[0]) if not P.contains(Polygon(P.exterior).centroid) else c
        out["parking"].append({"p": np.round(np.column_stack([xy, g.h(xy) + 0.3]), 1).ravel().tolist(), "rows": rows,
                               "name": name, "area": round(P.area), "at": [round(lp[0], 1), round(lp[1], 1), round(float(g.h(lp[None])[0]), 1)]})
    for bd in b["buildings"]:
        xy = g.xy(bd["ring"])
        if not inbox(xy).all() or len(xy) < 4: continue
        built.append(Polygon(xy))
        out["buildings"].append([round(float(g.h(xy).min()), 1), bd["h"]] + np.round(xy[:-1], 1).ravel().tolist())
    near = unary_union([p.buffer(150) for p in built if p.is_valid]) if built else None
    for rd in b["roads"]:
        xy = g.xy(rd["line"])
        if len(xy) < 2: continue
        if rd["kind"] == "service" and (near is None or not near.intersects(LineString(xy))):
            continue
        p = on_ground(rd["line"])
        if p: out["roads"].append(p)
    (ROOT / "web" / "gen" / f"{key}_3d" / "base.json").write_text(json.dumps(out, separators=(",", ":")))
    print(f"{key}: " + ", ".join(f"{len(v)} {k}" for k, v in out.items()))


if __name__ == "__main__":
    for k in sys.argv[1:]:
        main(k)
