"""Build the 3D map file of a resort: web/gen/<resort>.bin, read by web/map3d.js.

    python3 tools/gen_3d.py <resort> [...]

Needs data/dem/<resort>/ (tools/fetch_dem.py), data/osm_<resort>.json (fetch_osm.py) and, for the base area,
data/base_<resort>.json (tools/fetch_base.py). It first applies the hand edits (tools/edit_geo.py).

The file is one gzip stream; everything is in metres, x = east, y = north, from the centre of the resort's bbox:
    4 bytes    length of the JSON text (little endian)
    JSON       frame and grid sizes; "lines": {index in geo_<resort>.json: {name, kind, difficulty, area, show, lift_type, seats, fast, lines}};
               "base": see tools/gen_base.py. A line is [x, y, dx, dy, dx, dy, ...] in 0.1 m. Its height is not
               stored: it lies on the ground.
    nx x ny x 2 bytes   terrain heights in HQ m above hmin, row 0 = north edge. Each one is stored as the difference
               from the value that its west, north and north-west neighbours predict (w + n - nw), zigzag coded
               (0, -1, 1, -2 -> 0, 1, 2, 3); first all low bytes, then all high bytes. The differences are
               small, so the file is too.
    cw x ch bytes       forest cover, 0 (none) to 15 (dense); about 8 = glade. The page plants the trees from it.
"""
import gzip, json, math, struct, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "tools"))
from resorts import RESORTS
from terrain import Ground, resample
from fetch_osm import overpass
import edit_geo, gen_base

MESH_STEP = 12.0    # m between the heights in the file; the source has about 7 m, and finer steps cannot be seen on the map
COVER_STEP = 3.0    # m per forest-cover pixel
HQ = 0.1            # m: height unit
TREE_LINE = 3650    # m: above it the satellite's "trees" are dark rock
RUN_W = {"novice": 30, "easy": 30, "intermediate": 34, "advanced": 28, "expert": 22, "freeride": 22}    # m: clearing in the forest per run


def rdp(p, eps):
    """Ramer-Douglas-Peucker: drop zig-zags smaller than eps (m)."""
    if len(p) < 3:
        return p
    a, b = p[0], p[-1]
    d = b - a; L = np.hypot(*d) or 1.0
    dist = np.abs(d[1] * (p[:, 0] - a[0]) - d[0] * (p[:, 1] - a[1])) / L
    i = int(dist.argmax())
    if dist[i] <= eps:
        return np.array([a, b])
    return np.vstack([rdp(p[:i + 1], eps)[:-1], rdp(p[i:], eps)])


def chaikin(p, n=3):
    """Round the corners: cut each corner at 1/4 and 3/4, n times (ends stay)."""
    for _ in range(n):
        if len(p) < 3:
            return p
        q = np.empty((2 * (len(p) - 1) + 2, 2))
        q[0], q[-1] = p[0], p[-1]
        q[1:-1:2] = 0.75 * p[:-1] + 0.25 * p[1:]
        q[2:-1:2] = 0.25 * p[:-1] + 0.75 * p[1:]
        p = q
    return p


def join_rings(segs):
    """Join the member ways of a multipolygon into closed rings (end point to end point)."""
    segs = [list(map(tuple, s)) for s in segs]; out = []
    while segs:
        r = segs.pop(0)
        while r[0] != r[-1]:
            for i, sg in enumerate(segs):
                if sg[0] == r[-1]: r += sg[1:]; segs.pop(i); break
                if sg[-1] == r[-1]: r += sg[::-1][1:]; segs.pop(i); break
            else:
                break
        out.append(r)
    return out


def ring_area(r):
    """Area (m2) of a ring of [lat, lon]."""
    kx, ky = 111320 * math.cos(math.radians(r[0][0])), 110540
    x, y = np.array([q[1] for q in r]) * kx, np.array([q[0] for q in r]) * ky
    return abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2


def in_ring(ring, pts):
    """True for each point (rows of [lat, lon]) inside the ring (ray casting)."""
    r = np.asarray(ring); y, x = pts[:, 0], pts[:, 1]; c = np.zeros(len(pts), bool)
    for (ya, xa), (yb, xb) in zip(np.roll(r, 1, axis=0), r):
        if ya == yb: continue
        c ^= ((ya > y) != (yb > y)) & (x < (xb - xa) * (y - ya) / (yb - ya) + xa)
    return c


def osm_wood(key, bbox):
    """OSM forest areas as {"outer": [ring...], "inner": [ring...]}, rings of [lat, lon]; cached in data/."""
    f = ROOT / "data" / f"wood_{key}.json"
    if f.exists():
        return json.loads(f.read_text())
    s, w, n, e = bbox; bb = f"{s},{w},{n},{e}"
    d = overpass(f"""[out:json][timeout:180];
(way["natural"="wood"]({bb}); way["landuse"="forest"]({bb}););
out geom;
(relation["natural"="wood"]({bb}); relation["landuse"="forest"]({bb}););
out ids;""")
    rg = lambda g: [[round(p["lat"], 7), round(p["lon"], 7)] for p in g]
    outer = [rg(el["geometry"]) for el in d["elements"] if el["type"] == "way" and el.get("geometry")]
    inner = []
    rels = [str(el["id"]) for el in d["elements"] if el["type"] == "relation"]
    if rels:   # multipolygons: their parts are separate ways; get them whole (not cut to the bbox)
        r = overpass(f"[out:json][timeout:180]; relation(id:{','.join(rels)}); out geom;")
        for el in r["elements"]:
            ms = [m for m in el.get("members", []) if m.get("geometry")]
            outer += [list(map(list, x)) for x in join_rings([rg(m["geometry"]) for m in ms if m["role"] != "inner"])]
            inner += [list(map(list, x)) for x in join_rings([rg(m["geometry"]) for m in ms if m["role"] == "inner"])]
    out = {"outer": outer, "inner": inner}
    f.write_text(json.dumps(out, separators=(",", ":")))
    print(f"OSM forest: {len(outer)} areas, {len(inner)} holes -> {f.relative_to(ROOT)}", flush=True)
    return out


def woods(key, g, px, size, runs):
    """Forest mask: the satellite tree cover (tools/fetch_cover.py) when the resort has it, else the OSM forest."""
    f = ROOT / "data" / f"trees_{key}.png"
    if f.exists():
        a = np.asarray(Image.open(f)).astype(np.float32) / 255          # 10 m pixels: drawn larger, with round edges
        w, h = size
        a = ndimage.zoom(a, (h / a.shape[0], w / a.shape[1]), order=1)
        H = ndimage.zoom(g.H, (h / g.ny, w / g.nx), order=1)
        return (ndimage.gaussian_filter(a, 5 / COVER_STEP) > 0.5) & (H < TREE_LINE)
    wd = osm_wood(key, g.bbox)
    img = Image.new("L", size, 0); d = ImageDraw.Draw(img)
    for ring in wd["outer"]:
        if len(ring) > 2: d.polygon(px(g.xy(ring)), fill=255)
    # A hole in a forest is a clearing, except when a mapper cut the whole ski area out of the forest
    # (Eldora: one 2.6 km2 hole holding 66 runs). Such a hole is ignored; the run corridors below clear the runs.
    for ring in wd["inner"]:
        if len(ring) <= 2: continue
        if ring_area(ring) > 0.5e6:
            n = sum(in_ring(ring, q).mean() > 0.5 for q in runs)
            if n >= 5:
                print(f"  forest hole of {ring_area(ring) / 1e6:.1f} km2 holds {n} runs: ski area cut-out, kept as forest")
                continue
        d.polygon(px(g.xy(ring)), fill=0)
    return np.asarray(img) > 0


def cover_map(key, g, feats, base):
    """Forest cover 0-15: the forest minus run and lift corridors, roads, parking lots and buildings."""
    size = int((g.x1 - g.x0) / COVER_STEP), int((g.y1 - g.y0) / COVER_STEP)
    px = lambda xy: list(map(tuple, np.column_stack([(xy[:, 0] - g.x0) / COVER_STEP, (g.y1 - xy[:, 1]) / COVER_STEP]).tolist()))
    layer = lambda: Image.new("L", size, 0)
    glade, clear, lift = layer(), layer(), layer()
    dg, dc, dl = map(ImageDraw.Draw, (glade, clear, lift))
    for f, xy in feats:
        for p in xy:
            if f["kind"] == "lift": dl.line(px(p), fill=255, width=int(12 / COVER_STEP))
            elif f["area"]: dg.polygon(px(p), fill=255)                  # glade: trees stay, fewer of them
            else: dc.line(px(p), fill=255, width=int(RUN_W.get(f["difficulty"], 28) / COVER_STEP), joint="curve")
    for ring in [p["p"] for p in base["parking"]] + [b["p"] for b in base["buildings"]] if base else []:
        dc.polygon(px(ring), fill=255, outline=255)
    for p in base["roads"] if base else []:
        dc.line(px(p), fill=255, width=int(10 / COVER_STEP))
    glade, clear, lift = (np.asarray(x) > 0 for x in (glade, clear, lift))
    runs = [g.ll(p) for f, xy in feats if f["kind"] == "run" and not f["area"] for p in xy]
    forest = woods(key, g, px, size, runs) & ~lift
    clear = clear & ~glade                 # a run line inside a glade is tree skiing: no cut corridor
    forest &= ndimage.distance_transform_edt(~clear) * COVER_STEP > 3
    forest = ndimage.gaussian_filter(forest.astype(np.float32), 3 / COVER_STEP) > 0.5      # smooth edges, small islands stay
    dens = np.where(glade, 0.55, 1.0) * forest                                   # glades: lighter forest colour
    return np.round(ndimage.gaussian_filter(dens.astype(np.float32), 1.4 / COVER_STEP) * 15).astype(np.uint8), forest.mean()


def coded(H):
    """Heights as the zigzag differences described above."""
    q = np.round((H - H.min()) / HQ).astype(np.int32)
    p = np.zeros_like(q)
    p[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]; p[0, 1:] = q[0, :-1]; p[1:, 0] = q[:-1, 0]
    d = q - p; z = np.where(d >= 0, 2 * d, -2 * d - 1)
    assert z.max() < 65536
    return (z & 255).astype(np.uint8).tobytes() + (z >> 8).astype(np.uint8).tobytes()


def house(b):
    """[lowest ground, middle ground, height, kind, outline, angle, wings, courtyards]; a wing is [x, y, half length, half width, turned],
    0.1 m, x and y from the first point of the outline; or one number instead of the wings: the roof slopes inward that far (m). Empty parts at the end are left out."""
    p0 = b["p"][0]; w = b["w"] if len(b["w"]) == 1 and not isinstance(b["w"][0], list) else [int(round(v)) for x, y, l, s, t in b["w"] for v in ((x - p0[0]) * 10, (y - p0[1]) * 10, l * 10, s * 10, t)]
    out = [b["h0"], b["hm"], b["h"], b["k"], dm(b["p"]), b["a"], w, [dm(q) for q in b["holes"]]]
    while len(out) > 5 and not out[-1]: out.pop()
    return out


def dm(p):
    """A line or ring as [x, y, dx, dy, ...] in 0.1 m."""
    a = np.round(np.asarray(p) * 10).astype(int)
    return np.vstack([a[:1], np.diff(a, axis=0)]).ravel().tolist()


def main(key):
    g, mesh = Ground(key), Ground(key, MESH_STEP)        # mesh: the heights for the file
    feats = {}                                           # index in geo_<key>.json -> (info, lines in metres)
    for idx, f in enumerate(edit_geo.main(key, g)):
        xy = []
        for ln in f["lines"]:
            p = g.xy(ln)
            if f["kind"] != "lift" and not f.get("area"):     # (a closed area ring breaks rdp: its chord has no length)
                p = chaikin(rdp(p, 2.0), 3)
            p = resample(p); p = p[g.inside(p)]
            if len(p) > 1: xy.append(p)
        if xy:
            info = {"name": f["name"], "kind": f["kind"], "difficulty": f.get("difficulty"), "area": bool(f.get("area"))}
            if f.get("show"): info["show"] = True        # drawn though not on the status list (data/edits.json "show")
            if f["kind"] == "lift":                       # for the sign in the lift card: chair_lift, gondola, t-bar, ...; seats; high-speed
                info.update({k: f[k] for k in ("lift_type", "seats", "fast") if f.get(k) is not None})
            feats[idx] = (info, xy)
    base = gen_base.shapes(key, g, [p for _, xy in feats.values() for p in xy])
    cover, share = cover_map(key, g, feats.values(), base)
    head = {"center": [g.lat0, g.lon0], "bearing": RESORTS[key]["bearing"], **({"tilt": RESORTS[key]["tilt"]} if "tilt" in RESORTS[key] else {}), "x0": g.x0, "x1": g.x1, "y0": g.y0, "y1": g.y1,
            "step": MESH_STEP, "nx": mesh.nx, "ny": mesh.ny, "hmin": float(mesh.H.min()), "hmax": float(mesh.H.max()), "hq": HQ,
            "cw": cover.shape[1], "ch": cover.shape[0], "cstep": COVER_STEP,
            "lines": {i: {**f, "lines": [dm(p) for p in xy]} for i, (f, xy) in feats.items()},
            "base": base and {"boundary": [dm(p) for p in base["boundary"]], "roads": [dm(p) for p in base["roads"]], "road_class": base["road_class"],
                              "tunnels": [{**t, "p": dm(t["p"])} for t in base["tunnels"]],
                              "parking": [{**p, "p": dm(p["p"]), "rows": [dm(r) for r in p["rows"]]} for p in base["parking"]],
                              "houses": [house(b) for b in base["buildings"]],
                              "buildings": []}}         # the name before Dec 2026: a page that is still open with the old program needs it
    text = json.dumps(head, separators=(",", ":"), ensure_ascii=False).encode()
    dst = ROOT / "web" / "gen" / f"{key}.bin"; dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(gzip.compress(struct.pack("<I", len(text)) + text + coded(mesh.H) + cover.tobytes(), 9, mtime=0))
    print(f"  {len(feats)} runs and lifts, {share:.0%} forest, " + (", ".join(f"{len(v)} {k}" for k, v in base.items()) if base else "no base area")
          + f" -> {dst.relative_to(ROOT)}, {dst.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    for k in sys.argv[1:]:
        main(k)
