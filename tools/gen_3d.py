"""Data for the 3D drawn map (web/map3d.js): terrain heights, forest cover, trees, run and lift lines.

All positions are in metres in a local frame: x = east, y = north, from the centre of the resort's bbox.
The page draws everything in WebGL, so it can turn and tilt the map smoothly.

Usage:
    python3 tools/fetch_dem.py <resort>      (once: elevation tiles into data/dem/<resort>/)
    python3 tools/gen_3d.py <resort> [<dem_dir>]
Output in web/gen/<resort>_3d/:
    meta.json     frame, grid sizes, default view bearing
    height.bin    float32 heights (m), ny x nx, row 0 = north edge, STEP m apart
    cover.png     forest cover, 0-255, row 0 = north edge, COVER_STEP m per pixel
    trees.bin     float32 x, y, h per tree
    lines.json    {osm index: {name, kind, difficulty, area, lines: [[x, y, h, x, y, h, ...], ...]}}
Forest comes from OpenStreetMap forest areas (natural=wood, landuse=forest), downloaded once to
data/wood_<resort>.json. Glade areas keep their trees, but fewer of them.
"""
import json, math, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "tools"))
from resorts import RESORTS
from terrain import load_dem, merc
from fetch_osm import overpass

STEP = 8.0          # m between terrain grid points (mesh)
COVER_STEP = 2.0    # m per forest-cover pixel
TREE_STEP = 9.0     # m between trees
LINE_STEP = 5.0     # m between line points (lines follow the ground)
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


def resample(p, step):
    seg = np.hypot(*np.diff(p, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(math.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], 1)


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


def wood(key, bbox):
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


def main(key, dem_dir):
    r = RESORTS[key]
    s, w, n, e = r["bbox"]
    lat0, lon0 = (s + n) / 2, (w + e) / 2
    me = 111320 * math.cos(math.radians(lat0)); mn = 110540
    x0, x1 = (w - lon0) * me, (e - lon0) * me
    y0, y1 = (s - lat0) * mn, (n - lat0) * mn
    rng = np.random.default_rng(7)
    dem, ox, oy = load_dem(dem_dir)

    def height_at(xs, ys):
        mx, my = merc(lat0 + ys / mn, lon0 + xs / me)
        return ndimage.map_coordinates(dem, [my - oy, mx - ox], order=3, mode="nearest")

    # 1. terrain grid (row 0 = north edge)
    nx, ny = int((x1 - x0) / STEP) + 1, int((y1 - y0) / STEP) + 1
    gx, gy = np.meshgrid(x0 + np.arange(nx) * STEP, y1 - np.arange(ny) * STEP)
    H = ndimage.gaussian_filter(height_at(gx, gy), 0.8).astype(np.float32)
    print(f"terrain {nx}x{ny} points, {H.min():.0f}-{H.max():.0f} m", flush=True)

    # 2. lines: smoothed in metres, a point every 5 m, height from the ground
    gf = ROOT / "data" / f"geo_{key}.json"          # OSM with edits (tools/edit_geo.py), else plain OSM
    geo = json.loads((gf if gf.exists() else ROOT / "data" / f"osm_{key}.json").read_text())
    feats, xy_of = {}, {}
    for idx, g in enumerate(geo):
        out, xy = [], []
        for ln in g["lines"]:
            a = np.array(ln, float)
            p = np.stack([(a[:, 1] - lon0) * me, (a[:, 0] - lat0) * mn], 1)
            if g["kind"] != "lift" and not g.get("area"):     # (a closed area ring breaks rdp: its chord has no length)
                p = chaikin(rdp(p, 2.0), 3)
            p = resample(p, LINE_STEP)
            inside = (p[:, 0] > x0) & (p[:, 0] < x1) & (p[:, 1] > y0) & (p[:, 1] < y1)
            if inside.sum() < 2:
                continue
            p = p[inside]
            h = ndimage.map_coordinates(H, [(y1 - p[:, 1]) / STEP, (p[:, 0] - x0) / STEP], order=1)
            out.append(np.round(np.column_stack([p, h]), 1).ravel().tolist())
            xy.append(p)
        if out:
            feats[idx] = {"name": g["name"], "kind": g["kind"], "difficulty": g.get("difficulty"),
                          "area": bool(g.get("area")), "lines": out}
            if g.get("show"):
                feats[idx]["show"] = True        # drawn though not on the status list (data/edits.json "show")
            xy_of[idx] = (g, xy)

    # 3. forest cover (2 m): OSM forest areas, minus run and lift corridors; glade areas keep thinner forest
    cw, ch = int((x1 - x0) / COVER_STEP), int((y1 - y0) / COVER_STEP)
    Hc = ndimage.zoom(H, (ch / ny, cw / nx), order=1)[:ch, :cw]
    to_px = lambda ring: [(((lo - lon0) * me - x0) / COVER_STEP, (y1 - (la - lat0) * mn) / COVER_STEP) for la, lo in ring]
    wd = wood(key, r["bbox"])
    wimg = Image.new("L", (cw, ch), 0); dw = ImageDraw.Draw(wimg)
    for ring in wd["outer"]:
        if len(ring) > 2: dw.polygon(to_px(ring), fill=255)
    # A hole in a forest is a clearing, except when a mapper cut the whole ski area out of the forest
    # (Eldora: one 2.6 km2 hole holding 66 runs). Such a hole is ignored; the run corridors below clear the runs.
    run_pts = [np.array([q for l in g["lines"] for q in l]) for g, _ in xy_of.values() if g["kind"] == "run" and not g.get("area")]
    for ring in wd["inner"]:
        if len(ring) <= 2: continue
        if ring_area(ring) > 0.5e6:
            n = sum(in_ring(ring, q).mean() > 0.5 for q in run_pts)
            if n >= 5:
                print(f"forest hole of {ring_area(ring) / 1e6:.1f} km2 holds {n} runs: ski area cut-out, kept as forest", flush=True)
                continue
        dw.polygon(to_px(ring), fill=0)
    woods = np.asarray(wimg) > 0
    glade = Image.new("L", (cw, ch), 0); dg = ImageDraw.Draw(glade)
    clear = Image.new("L", (cw, ch), 0); dc = ImageDraw.Draw(clear)
    lift = Image.new("L", (cw, ch), 0); dl = ImageDraw.Draw(lift)
    for idx, (g, xy) in xy_of.items():
        for p in xy:
            pts = list(zip(((p[:, 0] - x0) / COVER_STEP).tolist(), ((y1 - p[:, 1]) / COVER_STEP).tolist()))
            if g["kind"] == "lift":
                dl.line(pts, fill=255, width=int(12 / COVER_STEP))
            elif g.get("area"):
                dg.polygon(pts, fill=255)          # glade: trees stay, fewer of them
            else:
                dc.line(pts, fill=255, width=int(RUN_W.get(g.get("difficulty"), 28) / COVER_STEP), joint="curve")
    bf = ROOT / "data" / f"base_{key}.json"            # no trees on buildings, parking lots and roads (tools/fetch_base.py)
    if bf.exists():
        b = json.loads(bf.read_text())
        for ring in [p["ring"] if isinstance(p, dict) else p for p in b["parking"]] + [x["ring"] for x in b["buildings"]]:
            if len(ring) > 2: dc.polygon(to_px(ring), fill=255, outline=255)
        for rd in b["roads"]:
            dc.line(to_px(rd["line"]), fill=255, width=int(10 / COVER_STEP))
    clear = np.asarray(clear) > 0; lift = np.asarray(lift) > 0; glade = np.asarray(glade) > 0
    forest = woods & ~lift
    clear &= ~glade                     # a run line inside a glade is tree skiing: no cut corridor
    forest &= ndimage.distance_transform_edt(~clear) * COVER_STEP > 3
    forest = ndimage.gaussian_filter(forest.astype(np.float32), 1.5) > 0.5      # smooth edges, small islands stay
    dens = np.where(glade, 0.55, 1.0) * forest                                   # glades: lighter forest colour
    cover = (ndimage.gaussian_filter(dens.astype(np.float32), 0.7) * 255).astype(np.uint8)
    print(f"forest cover {cw}x{ch}, {forest.mean():.0%} of the area", flush=True)

    # 4. trees: jittered grid on the forest
    ty, tx = np.meshgrid(np.arange(0, ch, TREE_STEP / COVER_STEP), np.arange(0, cw, TREE_STEP / COVER_STEP), indexing="ij")
    tx = (tx + rng.uniform(-0.45, 0.45, tx.shape) * TREE_STEP / COVER_STEP).ravel()
    ty = (ty + rng.uniform(-0.45, 0.45, ty.shape) * TREE_STEP / COVER_STEP).ravel()
    ok = (tx >= 0) & (tx < cw - 1) & (ty >= 0) & (ty < ch - 1)
    tx, ty = tx[ok], ty[ok]
    iy, ix = ty.astype(int), tx.astype(int)
    keep = forest[iy, ix] & (rng.uniform(0, 1, tx.shape) < np.where(glade[iy, ix], 0.4, 0.9))
    tx, ty = tx[keep], ty[keep]
    th = ndimage.map_coordinates(Hc, [ty, tx], order=1)
    trees = np.column_stack([x0 + tx * COVER_STEP, y1 - ty * COVER_STEP, th]).astype(np.float32)
    print(f"{len(trees)} trees", flush=True)

    dst = ROOT / "web" / "gen" / f"{key}_3d"; dst.mkdir(parents=True, exist_ok=True)
    H.tofile(dst / "height.bin")
    Image.fromarray(cover).save(dst / "cover.png", optimize=True)
    trees.tofile(dst / "trees.bin")
    (dst / "lines.json").write_text(json.dumps(feats, separators=(",", ":")))
    (dst / "meta.json").write_text(json.dumps({
        "resort": key, "center": [lat0, lon0], "x0": x0, "x1": x1, "y0": y0, "y1": y1,
        "step": STEP, "nx": nx, "ny": ny, "hmin": float(H.min()), "hmax": float(H.max()),
        "cover": {"w": cw, "h": ch, "step": COVER_STEP}, "trees": len(trees), "bearing": r["bearing"]}))
    print(f"saved {dst.relative_to(ROOT)}: {len(feats)} runs and lifts", flush=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else str(ROOT / "data" / "dem" / sys.argv[1]))
