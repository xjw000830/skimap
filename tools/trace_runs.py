"""Runs that OpenStreetMap lacks, placed by hand from the resort's painted map (data/trace_spec.json).

A painted map is a drawing, not a measured map: one fit of the whole painting to the ground is off by about
100 m, and runs are 50-100 m apart. So each run is described the way the painting shows it,
relative to runs and lifts that OSM has:
    osm:     a way that OSM has, but not as a downhill run: {"osm": "way/<id>"} (a hike-back trail).
    along:   beside a lift or run: {"along": name, "side": "left"|"right" (looking uphill), "offset": m,
             "frac": [a, b]} = the part from a to b of its length, counted from its bottom end.
             "start_near": name orients a traverse instead: frac counted from the end nearer to that feature.
             A frac value may be a name: where that run crosses the base line.
    between: between two runs: {"between": [A, B], "f": 0..1 (0 = on A, 1 = on B), "frac": [a, b]} = the part
             of B from a to b (counted from its top), each point moved a share f of the way from A to B.
    fall:    straight down the slope: {"fall": {"from": name, "at": t, "shift": [east, north] m}, "length": m}
             starts at the point at share t of that run's length (from its top), moved by shift, and follows
             the steepest descent of the terrain.
    around:  a learning area: {"around": [lift names], "pad": m} = the lifts widened by pad, as one outline.
    region:  a zone closed in by runs: {"region": [names], "links": [[a, b], ...], "down": name, "part": [a, b],
             "inset": m}. The runs and the straight links (a = "name@top" / "name@bottom" for an end, or a name for
             the point nearest the other end) close in an area; the biggest closed area is taken. "down" + "part"
             keep the share a to b of it, counted down that run's direction (top to bottom); "inset" keeps
             the zone that far inside the runs.
Options: "show": true = draw it grey even though the resort's list does not have it; "difficulty": sign to use then.
         "from" / "to": name = the run starts / ends on that run (the nearest point is added at that end).
         "zone": m = a zone, not a line: the line widened by m each side (glades the painting draws as zones).
Output: data/traced_<key>.json, read by tools/edit_geo.py like OSM features (osm id "traced/<name>").

Usage: python3 tools/trace_runs.py <resort> [...]
"""
import json, re, sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, substring, unary_union

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "tools"))
from fetch_osm import overpass
from terrain import STEP, Ground

DIFF = {"green": "easy", "blue": "intermediate", "blueblack": "intermediate", "black": "advanced", "double": "expert"}


class Tracer:
    def __init__(self, key):
        self.g = Ground(key)
        self.geo = json.loads((ROOT / "data" / f"osm_{key}.json").read_text())

    def line(self, name, top_first=True):
        """Longest OSM line with this name, top end first (or bottom end first)."""
        ls = [LineString(self.g.xy(ln)) for f in self.geo if f["name"] == name and not f.get("area") for ln in f["lines"] if len(ln) > 1]
        if not ls:
            raise KeyError(f"no OSM line named {name!r}")
        L = max(ls, key=lambda l: l.length)
        h0, h1 = self.g.h(np.array([L.coords[0], L.coords[-1]]))
        if (h0 < h1) == top_first:
            L = LineString(L.coords[::-1])
        return L

    def frac(self, base, v):
        if isinstance(v, str):                       # where the named run crosses the base line
            x = base.intersection(self.line(v))
            pts = [x] if x.geom_type == "Point" else [p for p in getattr(x, "geoms", []) if p.geom_type == "Point"]
            if not pts:
                pts = [base.interpolate(base.project(self.line(v).interpolate(self.line(v).project(base.centroid))))]
            return base.project(pts[0]) / base.length
        return v

    def build(self, s):
        g = self.g
        if "along" in s:
            base = self.line(s["along"], top_first=False)
            if "start_near" in s:
                o = self.line(s["start_near"])
                if Point(base.coords[-1]).distance(o) < Point(base.coords[0]).distance(o):
                    base = LineString(base.coords[::-1])
            a, b = (self.frac(base, v) for v in s.get("frac", [0, 1]))
            part = substring(base, a * base.length, b * base.length)
            off = s.get("offset", 0) * (1 if s.get("side", "left") == "left" else -1)
            ln = part.offset_curve(off) if off else part
            xy = np.array(ln.coords)
        elif "osm" in s:
            way = overpass(f"[out:json]; way({s['osm'].split('/')[1]}); out geom;")["elements"][0]
            xy = g.xy([[q["lat"], q["lon"]] for q in way["geometry"]])
        elif "between" in s:
            A, B = self.line(s["between"][0]), self.line(s["between"][1])
            a, b = s.get("frac", [0, 1]); f = s.get("f", 0.5)
            pts = []
            for t in np.linspace(a, b, 40):
                pb = B.interpolate(t * B.length); pa = A.interpolate(A.project(pb))
                pts.append(np.array(pa.coords[0]) + f * (np.array(pb.coords[0]) - np.array(pa.coords[0])))
            xy = np.array(pts)
        elif "fall" in s:
            fl = s["fall"]; L = self.line(fl["from"])
            p = np.array(L.interpolate(fl.get("at", 0) * L.length).coords[0]) + np.array(fl.get("shift", [0, 0]))
            Hs = ndimage.gaussian_filter(g.H, 3)
            gy, gx = np.gradient(Hs, STEP)            # rows go south: d/dy(north) = -gy
            pts = [p.copy()]
            for _ in range(int(s["length"] / 5)):
                r, c = (g.y1 - p[1]) / STEP, (p[0] - g.x0) / STEP
                d = -np.array([ndimage.map_coordinates(gx, [[r], [c]], order=1)[0], -ndimage.map_coordinates(gy, [[r], [c]], order=1)[0]])
                n = np.hypot(*d)
                if n < 1e-3:
                    break
                p = p + 5 * d / n; pts.append(p.copy())
            xy = np.array(pts)
        elif "around" in s:
            u = unary_union([self.line(n) for n in s["around"]]).buffer(s.get("pad", 25)).convex_hull
            xy = np.array(u.exterior.coords)
        elif "region" in s:
            def ext(l, d):                             # a line made longer at both ends, so lines that nearly meet cross
                c = np.array(l.coords)
                u0 = (c[0] - c[1]) / np.linalg.norm(c[0] - c[1]); u1 = (c[-1] - c[-2]) / np.linalg.norm(c[-1] - c[-2])
                return LineString([c[0] + u0 * d, *c, c[-1] + u1 * d])
            def end(n):
                name, _, which = n.partition("@")
                return np.array(self.line(name, top_first=which != "bottom").coords[0])
            ls = [ext(self.line(n), 60) for n in s["region"]]
            for a, b in s["links"]:
                pa = end(a) if "@" in a else None
                pb = end(b) if "@" in b else None
                if pa is None: o = self.line(a); pa = np.array(o.interpolate(o.project(Point(pb))).coords[0])
                if pb is None: o = self.line(b); pb = np.array(o.interpolate(o.project(Point(pa))).coords[0])
                ls.append(ext(LineString([pa, pb]), 30))
            faces = [f for f in polygonize(unary_union(ls)) if f.area < 3e6]
            if not faces:
                raise ValueError(f"{s['name']}: the runs and links close no area")
            poly = max(faces, key=lambda f: f.area)
            if "down" in s:                             # keep a share of it, counted down that run
                A = self.line(s["down"]); c = np.array(A.coords)
                u = (c[-1] - c[0]) / np.linalg.norm(c[-1] - c[0])
                pc = np.array(poly.exterior.coords) @ u
                lo, hi = pc.min(), pc.max(); a, b = s.get("part", [0, 1])
                v = np.array([-u[1], u[0]]) * 1e4; c0 = (lo + a * (hi - lo)) * u; c1 = (lo + b * (hi - lo)) * u
                poly = poly.intersection(Polygon([c0 - v, c0 + v, c1 + v, c1 - v]))
            poly = poly.buffer(-s.get("inset", 0))
            if poly.geom_type != "Polygon":
                poly = max(poly.geoms, key=lambda q: q.area)
            xy = np.array(poly.simplify(3).exterior.coords)
        else:
            raise ValueError(s)
        if s.get("from"):
            o = self.line(s["from"]); xy = np.vstack([o.interpolate(o.project(Point(xy[0]))).coords[0], xy])
        if s.get("to"):
            o = self.line(s["to"]); xy = np.vstack([xy, o.interpolate(o.project(Point(xy[-1]))).coords[0]])
        area = "around" in s or "zone" in s or "region" in s
        if "zone" in s:
            xy = np.array(LineString(xy).buffer(s["zone"], quad_segs=6).simplify(2).exterior.coords)
        return xy, area


def main(key):
    spec = json.loads((ROOT / "data" / "trace_spec.json").read_text()).get(key, [])
    items = {it["name"]: it for it in json.loads((ROOT / "data" / f"live_{key}.json").read_text())["items"]}
    t = Tracer(key); out = []
    for s in spec:
        it = items.get(s["name"], {})
        xy, area = t.build(s)
        f = {"osm": "traced/" + re.sub(r"[^a-z0-9]+", "-", s["name"].lower()).strip("-"), "name": s["name"],
             "kind": it.get("kind", "run"), "difficulty": DIFF.get(it.get("difficulty")), "area": area,
             "traced": True, "lines": [t.g.ll(xy).round(7).tolist()]}
        if s.get("show"):
            f["show"] = True
        if s.get("difficulty"):
            f["difficulty"] = DIFF.get(s["difficulty"], s["difficulty"])
        if f["kind"] == "lift":
            f["lift_type"] = (it.get("type") or "").lower() or None
        out.append(f)
        L = LineString(xy).length
        print(f"  {s['name']}: {'zone' if area else 'line'}, {L:.0f} m{' (outline)' if area else ''}")
    (ROOT / "data" / f"traced_{key}.json").write_text(json.dumps(out, separators=(",", ":")))
    print(f"{key}: {len(out)} traced -> data/traced_{key}.json")


if __name__ == "__main__":
    for k in sys.argv[1:]:
        main(k)
