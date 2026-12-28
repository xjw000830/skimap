"""Make the run/lift shapes the page uses (data/geo_<key>.json) from the OpenStreetMap shapes (data/osm_<key>.json).

Edits, in this order:
  0. neighbours: the resorts of Utah lie side by side, so their map areas overlap. A piece inside the outline of another
     ski area, and not inside the resort's own, is left out (outlines: data/base_<key>.json).
  1. drop: OSM pieces the resort map does not show (data/edits.json, by OSM id), e.g. Copper's extra
     "Enchanted Forest" lines: the resort map draws Upper and Lower Enchanted Forest as two zones only.
  2. zone: a glade that OSM has as a line but the resort map draws as a zone becomes an outline: the line
     widened by the given half-width (m), with round ends.
  2b. show: a piece the resort map shows but its status list lacks (Lower Enchanted Forest): drawn grey.
  2c. cut: one OSM piece cut in two at the point nearest to "at"; the halves get the two names.
  3. traced: runs that OSM does not have, traced from the resort's painted map (data/traced_<key>.json).
  4. Upper/Lower split: the resort list has "X (U)" and "X (L)" (or "X" and "X Upper"), each with its own
     status, but OSM has one run "X". The run is cut in two:
       - if OSM has several pieces of X one above the other (their height ranges do not overlap), the higher
         pieces are the upper part;
       - else the longest piece is cut where another run or lift crosses or joins it, at the crossing
         nearest to half its length (only crossings between 20% and 80% count; none: cut at half).
         Other pieces go to the part whose height they are at.
     The two parts get the resort's names, so the matcher finds each one by its exact name.
  5. Upper/Middle/Lower (Vail's Riva Ridge): the same with three to five parts ("Upper Middle" and "Lower Middle" too).
     The run is cut at equal steps of its height; each cut moves to the nearest crossing when one is close.
The resort names come from the last saved status (data/live_<key>.json). Run this again when OSM data,
edits, traced runs or the resort's run list change; then run tools/gen_3d.py.

Usage: python3 tools/edit_geo.py <resort> [...]
"""
import json, re, sys
from pathlib import Path

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring, unary_union

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "tools"))
from resorts import RESORTS
from matcher import match, key as mkey, pos_first, strip_pos
from terrain import Ground

UPPER = re.compile(r"\(U\)|\bUpper\b", re.I)
LOWER = re.compile(r"\(L\)|\bLower\b", re.I)


def pos_of(name):
    return "upper" if UPPER.search(name) else "lower" if LOWER.search(name) else None


def to_zone(line_ll, half_w, g):
    """A line of [lat, lon] widened into a closed ring of [lat, lon]."""
    poly = LineString(g.xy(line_ll)).buffer(half_w, quad_segs=6).simplify(2.0)
    return g.ll(np.array(poly.exterior.coords)).round(7).tolist()


def split_point(main, others, lo=0.2, hi=0.8):
    """Arc length (m) along `main` (LineString, top to bottom) where to cut: the crossing or junction with
    another line nearest to half the length."""
    L = main.length; cands = []
    for o in others:
        if not main.distance(o) < 6:
            continue
        x = main.intersection(o)
        pts = [x] if x.geom_type == "Point" else list(getattr(x, "geoms", []))
        pts = [p for p in pts if p.geom_type == "Point"]
        # junctions: the other line's end (or a vertex) lies on this line
        for c in o.coords:
            if main.distance(Point(c)) < 6:
                pts.append(Point(c))
        cands += [main.project(p) for p in pts]
    cands = [s for s in cands if lo * L <= s <= hi * L]
    return (min(cands, key=lambda s: abs(s - L / 2)), True) if cands else (L / 2, False)


def split_ul(key, geo, items, g):
    m = match(key, items, geo)
    groups = {}
    for i, it in enumerate(items):
        groups.setdefault((it["kind"], strip_pos(pos_first(mkey(it["name"])))), []).append(i)
    replace, report = {}, []
    for ii in groups.values():
        if len(ii) != 2 or not all(m.get(i) for i in ii):
            continue
        shared = sorted(set(m[ii[0]]) & set(m[ii[1]]))
        if not shared or any(j in replace for j in shared):
            continue
        p = [pos_of(items[i]["name"]) for i in ii]
        if p[0] == p[1]:
            continue
        up = ii[0] if p[0] == "upper" or p[1] == "lower" else ii[1]
        lo_ = ii[1] if up == ii[0] else ii[0]
        pieces = []
        for j in shared:
            for ln in geo[j]["lines"]:
                xy = g.xy(ln)
                if g.h(xy[:1])[0] < g.h(xy[-1:])[0]:
                    xy = xy[::-1]                         # top end first
                pieces.append((j, xy, g.h(xy)))
        up_lines, lo_lines, how = [], [], ""
        rng = sorted([(h.max(), h.min(), xy) for _, xy, h in pieces], key=lambda t: -t[0])
        disjoint = len(rng) > 1 and all(rng[k][1] >= rng[k + 1][0] - 5 for k in range(len(rng) - 1))
        if disjoint:
            gaps = [rng[k][1] - rng[k + 1][0] for k in range(len(rng) - 1)]
            c = int(np.argmax(gaps)) + 1
            up_lines = [t[2] for t in rng[:c]]; lo_lines = [t[2] for t in rng[c:]]
            how = f"{len(rng)} OSM pieces one above the other"
        else:
            k = max(range(len(pieces)), key=lambda k: LineString(pieces[k][1]).length)
            main = LineString(pieces[k][1])
            others = [LineString(g.xy(ln)) for j2, f in enumerate(geo) if j2 not in shared and not f.get("area")
                      for ln in f["lines"] if len(ln) > 1]
            s, at_x = split_point(main, others)
            up_lines.append(np.array(substring(main, 0, s).coords)); lo_lines.append(np.array(substring(main, s, main.length).coords))
            hs = g.h(np.array([main.interpolate(s).coords[0]]))[0]
            for k2, (_, xy, h) in enumerate(pieces):
                if k2 != k:
                    (up_lines if h.mean() > hs else lo_lines).append(xy)
            how = f"cut at {s / main.length:.0%} of {main.length:.0f} m" + (" (crossing)" if at_x else " (no crossing: half way)")
        f0 = geo[shared[0]]; oid = "+".join(geo[j]["osm"] for j in shared)
        mk = lambda nm, lines, tag: dict(f0, name=nm, osm=f"{oid}#{tag}", lines=[g.ll(x).round(7).tolist() for x in lines])
        replace[shared[0]] = [mk(items[up]["name"], up_lines, "U"), mk(items[lo_]["name"], lo_lines, "L")]
        for j in shared[1:]:
            replace[j] = []
        report.append(f"  {items[up]['name']} / {items[lo_]['name']}: {how}")
    out = []
    for j, f in enumerate(geo):
        out += replace.get(j, [f])
    return out, report


PARTS = ["upper", "upper middle", "middle", "lower middle", "lower"]
PART = re.compile(r"^(.*?)[\s–-]+(upper middle|lower middle|upper|middle|lower)$|^(upper|middle|lower)\s+(.*)$", re.I)


def part_of(name):
    """'Riva Ridge - Upper' -> ('rivaridge', 0); None when the name has no such word."""
    m = PART.match(name)
    return m and (mkey(m[1] or m[4]), PARTS.index((m[2] or m[3]).lower()))


def split_many(key, geo, items, g):
    """Step 5: several items share one run: cut it by height."""
    m, groups, replace, report = match(key, items, geo), {}, {}, []
    for i, it in enumerate(items):
        p = it["kind"] == "run" and part_of(it["name"])
        if p: groups.setdefault(p[0], []).append((p[1], i))
    for base, ps in groups.items():
        ps.sort(); n = len(ps)
        js = sorted({j for _, i in ps for j in m.get(i, [])} | {j for j, f in enumerate(geo) if f["kind"] == "run" and
                    (mkey(f["name"]) == base or (part_of(f["name"]) or [None])[0] == base)})
        # only when two or more items have no piece of their own
        alone = sum(1 for _, i in ps if m.get(i) and not any(set(m[i]) & set(m.get(k, [])) for _, k in ps if k != i))
        if n < 3 or len({r for r, _ in ps}) < n or n - alone < 2 or not js or any(geo[j].get("area") for j in js):
            continue
        lines = [np.array(LineString(g.xy(ln)).segmentize(5).coords) for j in js for ln in geo[j]["lines"] if len(ln) > 1]
        hs = [g.h(xy) for xy in lines]; top, low = max(h.max() for h in hs), min(h.min() for h in hs)
        others = [LineString(g.xy(ln)) for j, f in enumerate(geo) if j not in js and not f.get("area") for ln in f["lines"] if len(ln) > 1]
        cross = [h[k] for xy, h in zip(lines, hs) for o in others if LineString(xy).distance(o) < 6
                 for k in [int(np.argmin([o.distance(Point(q)) for q in xy]))]]
        cuts = []
        for k in range(1, n):
            want = top - (top - low) * k / n; near = [c for c in cross if abs(c - want) < (top - low) / n * 0.35]
            cuts.append(min(near, key=lambda c: abs(c - want)) if near else want)
        parts = [[] for _ in ps]
        for xy, h in zip(lines, hs):                  # each 5 m step goes to the part of its height; steps of one part join to a line
            of = [sum(x < c for c in cuts) for x in ndimage.uniform_filter1d(h, 9)]; a = 0
            for b in range(1, len(of) + 1):
                if b == len(of) or of[b] != of[a]:
                    seg = xy[a:min(b + 1, len(of))]
                    if len(seg) > 1: parts[of[a]].append(g.ll(seg).round(7).tolist())
                    a = b
        f0, oid = geo[js[0]], "+".join(geo[j]["osm"] for j in js)
        replace[js[0]] = [dict(f0, name=items[i]["name"], osm=f"{oid}#{r}", lines=ls) for (r, i), ls in zip(ps, parts) if ls]
        for j in js[1:]: replace[j] = []
        report.append(f"  {base}: {n} parts, cut at {', '.join(f'{c:.0f}' for c in cuts)} m of {top:.0f}-{low:.0f} m")
    return [x for j, f in enumerate(geo) for x in replace.get(j, [f])], report


def own_outline(key):
    """-> (the resort's own outline, the outlines of its neighbours), as lists of [lat, lon]; the own one holds the resort's weather point."""
    rings = json.loads((ROOT / "data" / f"base_{key}.json").read_text())["boundary"]
    if RESORTS[key].get("state") != "ut":
        return rings, []
    own = [r for r in rings if len(r) > 3 and Polygon(r).buffer(0).contains(Point(RESORTS[key]["wx"]))]
    assert own, f"{key}: no outline around its weather point"
    return own, [r for r in rings if r not in own and len(r) > 3]


def main(key, g=None):
    geo = json.loads((ROOT / "data" / f"osm_{key}.json").read_text())
    own, others = own_outline(key)
    if others:
        mine, theirs = unary_union([Polygon(r).buffer(0) for r in own]), unary_union([Polygon(r).buffer(0) for r in others])
        inside = lambda f, area: sum(LineString(l).intersection(area).length for l in f["lines"] if len(l) > 1)
        n = len(geo); geo = [f for f in geo if not inside(f, theirs) > inside(f, mine)]
        print(f"{key}: {n - len(geo)} pieces of neighbours left out")
    items = json.loads((ROOT / "data" / f"live_{key}.json").read_text())["items"]
    ed = json.loads((ROOT / "data" / "edits.json").read_text()).get(key, {})
    g = g or Ground(key)
    drop = set(ed.get("drop", []))
    geo = [f for f in geo if f["osm"] not in drop]
    for f in geo:
        f["name"] = ed.get("name", {}).get(f["osm"], f["name"])          # a spelling mistake or an old name in OSM
        if f["osm"] in ed.get("show", []):
            f["show"] = True                     # on the resort map, but not on its status list: drawn grey
        w = ed.get("zone", {}).get(f["osm"])
        if w and not f.get("area"):
            f["lines"] = [to_zone(ln, w, g) for ln in f["lines"]]; f["area"] = True
    for osm, c in ed.get("cut", {}).items():
        j = next(j for j, f in enumerate(geo) if f["osm"] == osm); ln = LineString(g.xy(geo[j]["lines"][0]))
        s = ln.project(Point(g.xy([c["at"]])[0]))
        geo[j:j + 1] = [dict(geo[j], name=n, osm=f"{osm}#{i}", lines=[g.ll(np.array(substring(ln, a, b).coords)).round(7).tolist()])
                        for i, (n, a, b) in enumerate(zip(c["names"], (0, s), (s, ln.length)))]
    tf = ROOT / "data" / f"traced_{key}.json"
    traced = json.loads(tf.read_text()) if tf.exists() else []
    geo += traced
    geo, many = split_many(key, geo, items, g)
    geo, report = split_ul(key, geo, items, g)
    report = many + report
    (ROOT / "data" / f"geo_{key}.json").write_text(json.dumps(geo, separators=(",", ":")))
    print(f"{key}: dropped {len(drop)}, zones {len(ed.get('zone', {}))}, traced {len(traced)}, split {len(report)}:")
    print("\n".join(report))
    return geo


if __name__ == "__main__":
    for k in sys.argv[1:]:
        main(k)
