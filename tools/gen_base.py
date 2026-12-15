"""Base-area shapes for the 3D map: ski area boundary, parking lots, buildings and roads (used by tools/gen_3d.py).

Input: data/base_<resort>.json (tools/fetch_base.py). shapes() returns, in metres (x = east, y = north):
    boundary, roads:  [line, ...]   a point every 5 m
    parking:   [{"p": outline, "rows": [line, ...], "name", "area": m2, "at": [x, y]}, ...]
               rows of cars (lines along the lot's long side every 16 m), OSM name (or null), area, label point
    buildings: [[base_h, height, outline], ...]   base_h = lowest ground under the outline
Left out: service roads over 150 m from a building or parking lot (mostly cat tracks on the ski runs, which the
run lines already show); and, where a town is near (Steamboat), small roads and buildings over NEAR m from every
run and lift.
"""
import json

import numpy as np
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

from terrain import ROOT, resample

NEAR = 350
MAIN = ("motorway", "trunk", "primary", "secondary")


def shapes(key, g, ski):
    """ski = the runs and lifts, as lines in metres."""
    f = ROOT / "data" / f"base_{key}.json"
    if not f.exists():
        return None
    b = json.loads(f.read_text())
    zone = unary_union([LineString(p).buffer(NEAR) for p in ski])

    def line(ll):
        xy = resample(g.xy(ll)); xy = xy[g.inside(xy)]
        return xy if len(xy) > 1 else None

    out = {"boundary": [p for p in map(line, b["boundary"]) if p is not None], "roads": [], "parking": [], "buildings": []}
    built = []
    for pk in b["parking"]:
        xy = g.xy(pk["ring"])
        if not g.inside(xy).all() or len(xy) < 4: continue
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
            rows += [np.array(q.coords) for q in getattr(seg, "geoms", [seg]) if q.geom_type == "LineString" and q.length > 12]
        at = c if P.contains(P.centroid) else np.array(P.representative_point().coords[0])
        out["parking"].append({"p": xy, "rows": rows, "name": pk.get("name"), "area": round(P.area), "at": at.round(1).tolist()})
    for bd in b["buildings"]:
        xy = g.xy(bd["ring"])
        if not g.inside(xy).all() or len(xy) < 4 or not zone.intersects(Polygon(xy)): continue
        built.append(Polygon(xy))
        out["buildings"].append([round(float(g.h(xy).min()), 1), bd["h"], xy[:-1]])
    near = unary_union([p.buffer(150) for p in built if p.is_valid])
    for rd in b["roads"]:
        xy = g.xy(rd["line"])
        if len(xy) < 2 or (rd["kind"] == "service" and not near.intersects(LineString(xy))): continue
        if rd["kind"] not in MAIN and not zone.intersects(LineString(xy)): continue
        p = line(rd["line"])
        if p is not None: out["roads"].append(p)
    return out
