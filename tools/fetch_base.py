"""Download the ski area boundary, buildings, parking lots and roads from OpenStreetMap (Overpass API).

Output: data/base_<resort>.json
    {"boundary": [ring], "parking": [{"ring": ring, "name": name or null, "type": parking=* or null}], "buildings": [{"ring": ring, "holes": [ring] (courtyards), "h": metres or null, "type": building=*, "park": name (parking garages only)}], "roads": [{"line": line, "kind": highway}],
     "tunnels": [{"line": line, "kind": highway, "name": name or null}]}
    rings and lines are lists of [lat, lon].
boundary: landuse=winter_sports (the ski area's own outline).
buildings: building=*; height from height=* or building:levels=* (3 m a level), else null (gen_base.py guesses it). A garage in a building of its own
           (building=parking, or amenity=parking on the building) has "park": its name, or "".
roads: highway = primary ... residential, unclassified, and service roads that are not parking aisles.
       Tunnels are kept apart ("tunnels"): the map draws roads on the ground, so I-70 in the Eisenhower Tunnel would cross
       Loveland's slopes. A road through a building (tunnel=building_passage) and short or service tunnels (garage ramps) are left out.

Usage: python3 tools/fetch_base.py <resort> [...]
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "tools"))
from resorts import RESORTS
from fetch_osm import overpass
from gen_3d import join_rings

ROADS = "motorway|trunk|primary|secondary|tertiary|unclassified|residential|service"


def height(t):
    for k in ("height", "building:height"):
        m = re.match(r"[\d.]+", t.get(k, ""))
        if m:
            return float(m.group())
    m = re.match(r"\d+", t.get("building:levels", ""))
    return 3.0 * int(m.group()) + 2 if m else None


def length(line):
    """metres along a line of [lat, lon]"""
    import math
    return sum(math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 111320 * math.cos(math.radians(a[0]))) for a, b in zip(line, line[1:]))


def lot_name(t):
    """Copper's Far East Lot has the old name in "name" and the one on the resort's own signs and map in "name:en"."""
    return re.sub(r" lot$", " Lot", t.get("name:en") or t.get("name") or "") or None


def add(out, elements):
    rg = lambda g: [[round(p["lat"], 7), round(p["lon"], 7)] for p in g]
    for el in elements:
        t = el.get("tags", {})
        if t.get("type") == "building": continue              # a house and its parts (towers): the outline of the house is in the list as a way
        if el["type"] == "relation":
            outer = join_rings([rg(m["geometry"]) for m in el.get("members", []) if m.get("geometry") and m.get("role") != "inner"])
            rings = [list(map(list, r)) for r in outer if len(r) > 3]
            holes = [list(map(list, r)) for r in join_rings([rg(m["geometry"]) for m in el.get("members", []) if m.get("geometry") and m.get("role") == "inner"]) if len(r) > 3]
        elif el.get("geometry"):
            rings, holes = [rg(el["geometry"])], []
        else:
            continue
        if t.get("landuse") == "winter_sports":
            out["boundary"] += rings
        elif t.get("amenity") == "parking" and "building" not in t:
            out["parking"] += [{"ring": r, "name": lot_name(t), "type": t.get("parking")} for r in rings if r[0] == r[-1]]
        elif "building" in t:
            park = {"park": t.get("name") or ""} if "parking" in (t.get("amenity"), t["building"]) else {}
            for r in rings:
                if r[0] == r[-1] and t["building"] not in ("no", "roof"): out["buildings"].append({"ring": r, "h": height(t), "type": t["building"], **({"holes": holes} if holes and len(rings) == 1 else {}), **park})
        elif "highway" in t and t.get("tunnel", "no") != "no":
            if t["tunnel"] == "yes" and t["highway"] != "service" and length(rings[0]) >= 80:
                out["tunnels"] += [{"line": r, "kind": t["highway"], "name": t.get("name")} for r in rings]
        elif "highway" in t and t.get("service") not in ("parking_aisle", "driveway", "drive-through"):
            out["roads"] += [{"line": r, "kind": t["highway"]} for r in rings]


def main(key):
    s, w, n, e = RESORTS[key]["bbox"]; bb = f"{s},{w},{n},{e}"
    d = overpass(f"""[out:json][timeout:180];
(way["landuse"="winter_sports"]({bb}); relation["landuse"="winter_sports"]({bb});
 way["building"]({bb}); relation["building"]({bb}); way["amenity"="parking"]({bb}); relation["amenity"="parking"]({bb});
 way["highway"~"^({ROADS})$"]({bb}););
out geom;""")                          # not "geom tags": it leaves out the parts of a lot or house made of several lines
    out = {"boundary": [], "parking": [], "buildings": [], "roads": [], "tunnels": []}
    add(out, d["elements"])
    f = ROOT / "data" / f"base_{key}.json"
    f.write_text(json.dumps(out, separators=(",", ":")))
    print(f"{key}: " + ", ".join(f"{len(v)} {k}" for k, v in out.items()) + f" -> {f.relative_to(ROOT)}")


if __name__ == "__main__":
    for k in sys.argv[1:]:
        main(k)
