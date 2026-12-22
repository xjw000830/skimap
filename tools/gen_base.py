"""Base-area shapes for the 3D map: ski area boundary, parking lots, buildings and roads (used by tools/gen_3d.py).

Input: data/base_<resort>.json (tools/fetch_base.py). shapes() returns, in metres (x = east, y = north):
    boundary, roads:  [line, ...]   a point every 5 m
    road_class: [class of each road]   0 motorway/trunk, 1 primary/secondary, 2 other roads, 3 service roads
    tunnels:   [{"p": line, "c": class, "a": start is a portal, "b": end is a portal, "L": metres}, ...]
               road tunnels (inside the map); a = false where the tunnel leaves the map at its start
    parking:   [{"p": outline, "rows": [line, ...], "name", "area": m2, "at": [x, y]}, ...]   outline and rows: a point every 5 m
               rows of cars (lines along the lot's long side every 16 m), OSM name (or null), area, label point
               "deck": 1 = a garage: only its sign is drawn, the garage itself is one of the buildings
    buildings: [{"h0": lowest ground, "hm": middle between lowest and highest ground, "h": height, "k": kind, "p": outline,
                 "holes": [courtyard, ...], "a": angle, "w": wings}, ...]   see tools/houses.py
Left out: service roads over 150 m from a building or parking lot (mostly cat tracks on the ski runs, which the
run lines already show); small roads and buildings over NEAR m from every run, lift and main parking lot (the town further
away); and buildings in the last EDGE m of the map, where the ground has faded out.
"""
import json

import numpy as np
from shapely import prepare
from shapely.geometry import LineString, Polygon
from shapely.ops import unary_union

import houses
from terrain import ROOT, resample

NEAR = 500
EDGE = 60
BIG_LOT = 4000         # m2: a main parking lot; the village around it is drawn too
MAIN = ("motorway", "trunk", "primary", "secondary")
CLASS = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 1, "service": 3}      # else 2


def shapes(key, g, ski):
    """ski = the runs and lifts, as lines in metres."""
    f = ROOT / "data" / f"base_{key}.json"
    if not f.exists():
        return None
    b = json.loads(f.read_text())
    big = [Polygon(xy).buffer(0) for xy in (g.xy(pk["ring"]) for pk in b["parking"]) if len(xy) > 3 and g.inside(xy).all()]
    base_ = unary_union([LineString(p).buffer(NEAR) for p in ski])
    zone = unary_union([base_] + [P.buffer(NEAR / 2) for P in big if P.area > BIG_LOT and P.distance(base_) < NEAR])

    def line(ll):
        xy = resample(g.xy(ll)); xy = xy[g.inside(xy)]
        return xy if len(xy) > 1 else None

    out = {"boundary": [p for p in map(line, b["boundary"]) if p is not None], "roads": [], "road_class": [], "parking": [], "buildings": [], "tunnels": []}
    built = []; garages = []
    for pk in b["parking"]:
        if pk.get("type") == "underground": continue
        if pk.get("type") == "multi-storey": garages.append(pk); continue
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
    prepare(zone); edge = lambda xy: min(xy[:, 0].min() - g.x0, g.x1 - xy[:, 0].max(), xy[:, 1].min() - g.y0, g.y1 - xy[:, 1].max())
    for bd in b["buildings"]:
        xy = g.xy(bd["ring"])
        if len(xy) < 4 or edge(xy) < EDGE: continue
        P = Polygon(xy, [g.xy(q) for q in bd.get("holes", [])])
        if not P.is_valid or P.area < 12 or not zone.intersects(P): continue
        built.append(Polygon(xy))
        kind, h, a, w = houses.model(bd, xy, P.area); hs = g.h(resample(xy))
        out["buildings"].append({"h0": round(float(hs.min()), 1), "hm": round(float(hs.min() + hs.max()) / 2, 1), "h": h, "k": kind, "p": xy[:-1],
                                 "holes": [np.array(q.coords)[:-1] for q in P.interiors], "a": round(a, 3), "w": w})
        if kind == houses.GARAGE:
            at = P.representative_point()
            out["parking"].append({"p": resample(xy), "rows": [], "name": bd["park"] or None, "area": round(P.area), "at": [round(at.x, 1), round(at.y, 1)], "deck": 1})
    # a multi-storey garage that is mapped as a lot: a garage building, or only its sign where houses stand on it already
    for pk in garages:
        xy = g.xy(pk["ring"]); P = Polygon(xy).buffer(0)
        if edge(xy) < EDGE or P.geom_type != "Polygon" or not zone.intersects(P): continue
        over = sum(P.intersection(q.buffer(0)).area for q in built if q.intersects(P)); at = P.representative_point()
        if over < 0.4 * P.area:
            hs = g.h(resample(xy)); built.append(P)
            out["buildings"].append({"h0": round(float(hs.min()), 1), "hm": round(float(hs.min() + hs.max()) / 2, 1), "h": houses.GARAGE_H, "k": houses.GARAGE,
                                     "p": np.array(P.exterior.coords)[:-1], "holes": [], "a": 0.0, "w": []})
        out["parking"].append({"p": resample(xy), "rows": [], "name": pk.get("name"), "area": round(P.area), "at": [round(at.x, 1), round(at.y, 1)], "deck": 1})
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
