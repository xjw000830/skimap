"""Base-area shapes for the 3D map: ski area boundary, parking lots, buildings and roads (used by tools/gen_3d.py).

Input: data/base_<resort>.json (tools/fetch_base.py) and data/lots.json (the right names of parking lots). shapes() returns, in metres (x = east, y = north):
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

from itertools import combinations

import numpy as np
from shapely import prepare
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import split, unary_union

import houses
from edit_geo import own_outline
from terrain import ROOT, resample

NEAR = 500
EDGE = 60
BIG_LOT = 4000         # m2: a main parking lot; the village around it is drawn too
MAIN = ("motorway", "trunk", "primary", "secondary")
CLASS = {"motorway": 0, "trunk": 0, "primary": 1, "secondary": 1, "service": 3}      # else 2


def right_names(key, g, b):
    """Corrects the parking lots in b with data/lots.json (what its parts mean: "_doc" there)."""
    fix = json.loads((ROOT / "data" / "lots.json").read_text()).get(key, {})
    names, at = fix.get("names", {}), [(Point(g.xy([[la, lo]])[0]), n) for la, lo, n in fix.get("at", [])]
    found = {pk["name"] for pk in b["parking"]} | {bd.get("park") for bd in b["buildings"]}; used = set(); lots = []
    for pk in b["parking"]:
        pk["name"] = names.get(pk["name"], pk["name"]) or None
        P = Polygon(pk["ring"]) if len(pk["ring"]) > 3 else None
        here = [(q, n) for q, n in at if P and Polygon(g.xy(pk["ring"])).buffer(0).contains(q)]; used |= {n for _, n in here}
        if len(here) > 1:                                              # one shape, several lots: cut half way between the points
            k = g.xy([[0, 0], [1, 1]]); one = k[1] - k[0]; o = k[0]    # metres of 1 degree, and the place of 0, 0
            parts = [Polygon(g.xy(pk["ring"]))]
            for (p, _), (q, _) in combinations(here, 2):
                m, v = np.array([p.x + q.x, p.y + q.y]) / 2, np.array([p.y - q.y, q.x - p.x]) * 50
                parts = [x for part in parts for x in split(part, LineString([m - v, m + v])).geoms]
            named = [(min(here, key=lambda h: x.distance(h[0]))[1], x) for x in parts]       # each piece belongs to the nearest point
            if len(here) > 2:                                          # several cuts make small pieces: join those of one lot; only the largest has the name
                joined = [(n, unary_union([x for m, x in named if m == n])) for _, n in here]
                named = [(n if i == 0 else None, x) for n, u in joined for i, x in enumerate(sorted(getattr(u, "geoms", [u]), key=lambda x: -x.area))]
            for n, part in named:
                lots.append({**pk, "name": n, "ring": [[(y - o[1]) / one[1], (x - o[0]) / one[0]] for x, y in part.exterior.coords]})
            continue
        if here: pk["name"] = here[0][1]
        lots.append(pk)
    for bd in b["buildings"]:
        if "park" in bd:
            bd["park"] = names.get(bd["park"], bd["park"])
            for q, n in at:
                if Polygon(g.xy(bd["ring"])).buffer(0).contains(q): bd["park"] = n; used.add(n)
    drop = [Point(g.xy([q])[0]) for q in fix.get("drop", [])]           # summer lots: in winter they lie under the snow of a run
    lots = [pk for pk in lots if len(pk["ring"]) < 4 or not any(Polygon(g.xy(pk["ring"])).buffer(3).contains(q) for q in drop)]
    b["parking"] = lots + [{"type": None, **x} for x in fix.get("add", [])]
    for x in [n for n in names if n not in found] + [n for _, n in at if n not in used]: print(f"  data/lots.json: {key}: no lot for {x!r}")


def shapes(key, g, ski):
    """ski = the runs and lifts, as lines in metres."""
    f = ROOT / "data" / f"base_{key}.json"
    if not f.exists():
        return None
    b = json.loads(f.read_text())
    right_names(key, g, b)
    big = [Polygon(xy).buffer(0) for xy in (g.xy(pk["ring"]) for pk in b["parking"]) if len(xy) > 3 and g.inside(xy).all()]
    base_ = unary_union([LineString(p).buffer(NEAR) for p in ski])
    zone = unary_union([base_] + [P.buffer(NEAR / 2) for P in big if P.area > BIG_LOT and P.distance(base_) < NEAR])

    def line(ll):
        xy = resample(g.xy(ll)); xy = xy[g.inside(xy)]
        return xy if len(xy) > 1 else None

    out = {"boundary": [p for p in map(line, own_outline(key)[0]) if p is not None], "roads": [], "road_class": [], "parking": [], "buildings": [], "tunnels": []}
    built = []; garages = []
    # a garage that is mapped twice, as a lot and as a house (Vail, Lionshead): one garage, with the courtyards of the house
    for bd in b["buildings"]:
        for pk in b["parking"] if bd["type"] == "garages" and "park" not in bd else []:
            if pk.get("type") != "multi-storey": continue
            P, Q = Polygon(g.xy(bd["ring"])).buffer(0), Polygon(g.xy(pk["ring"])).buffer(0)
            if P.intersection(Q).area > 0.9 * max(P.area, Q.area): bd["park"] = pk["name"] or ""; b["parking"].remove(pk); break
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
