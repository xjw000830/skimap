"""Base-area shapes for the 3D map: ski area boundary, parking lots, buildings and roads (used by tools/gen_3d.py).

Input: data/base_<resort>.json (tools/fetch_base.py). shapes() returns, in metres (x = east, y = north):
    boundary, roads:  [line, ...]   a point every 5 m
    road_class: [class of each road]   0 motorway/trunk, 1 primary/secondary, 2 other roads, 3 service roads
    tunnels:   [{"p": line, "c": class, "a": start is a portal, "b": end is a portal, "L": metres}, ...]
               road tunnels (inside the map); a = false where the tunnel leaves the map at its start
    parking:   [{"p": outline, "rows": [line, ...], "name", "area": m2, "at": [x, y]}, ...]   outline and rows: a point every 5 m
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
CLASS = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 1, "service": 3}      # else 2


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

    out = {"boundary": [p for p in map(line, b["boundary"]) if p is not None], "roads": [], "road_class": [], "parking": [], "buildings": [], "tunnels": []}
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
            rows += [resample(np.array(q.coords)) for q in getattr(seg, "geoms", [seg]) if q.geom_type == "LineString" and q.length > 12]
        at = c if P.contains(P.centroid) else np.array(P.representative_point().coords[0])
        # a point every 5 m on the outline and the rows: the page sets each point on the ground, and a long straight
        # piece between two points would pass under a hump of the lot and show as a broken line
        out["parking"].append({"p": resample(xy), "rows": rows, "name": pk.get("name"), "area": round(P.area), "at": at.round(1).tolist()})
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
        if p is not None: out["roads"].append(p); out["road_class"].append(CLASS.get(rd["kind"], 2))
    for tn in b.get("tunnels", []):
        xy = resample(g.xy(tn["line"])); ins = g.inside(xy)
        if ins.sum() < 2: continue
        out["tunnels"].append({"p": xy[ins], "c": CLASS.get(tn["kind"], 2), "a": bool(ins[0]), "b": bool(ins[-1]),
                               "L": round(float(LineString(xy).length))})
    # OpenStreetMap may cut one tunnel into several pieces: an end that meets another piece is not a portal
    ends = [(i, e, t["p"][0 if e == "a" else -1]) for i, t in enumerate(out["tunnels"]) for e in "ab"]
    for i, e, q in ends:
        if any(j != i and np.hypot(*(q - r)) < 15 for j, _, r in ends): out["tunnels"][i][e] = False
    return out
