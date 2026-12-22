"""Shape of the houses on the 3D map: height, kind and pitched roofs, from the outline of a building (used by tools/gen_base.py).

OpenStreetMap has the outline of nearly every house, but seldom its height (2%) or its roof. So:
height: as tagged; else by the ground area. The steps are the medians of the 572 buildings around the 13 resorts that have a height.
roof:   turn the outline so that its walls run along x and y, and cut it into wings: again and again the largest rectangle
        inside the outline that covers something new. Each wing gets a pitched roof along its long side; where two wings
        cross, the roofs cross too, as on a real house. What no wing covers stays flat.
        An outline that rectangles do not fit (under 70% covered) gets a tent roof if it is round (a yurt); else a roof that
        slopes on all sides and is flat in the middle, if the outline moved inward stays a proper outline; else a flat one.
"""
import numpy as np
import shapely
from shapely.geometry import Polygon

HOUSE, LODGE, FLAT, GARAGE, TENT = range(5)              # kinds, as web/map3d.js draws them
AREA_H = ((150, 5.0), (500, 8.0), (1600, 11.0), (1e9, 14.0))         # m2, m
GARAGE_H = 8.0         # m: three decks
FLAT_TYPES = {"retail", "commercial", "industrial", "warehouse", "supermarket", "school", "hospital", "office", "sports_centre", "transportation"}
MERGE = 1.0            # m: walls closer than this count as one line
THIN = 3.0             # m: narrower wings are left out (bays, chimneys)
WINGS = 10             # at most, per building


def height(h, area):
    return h or next(v for a, v in AREA_H if area < a)


def direction(p):
    """Main direction of the walls (radians, 0 to 90 degrees): the mean of all walls, by length, mod 90 degrees."""
    d = np.diff(p, axis=0); L = np.hypot(*d.T); a = np.arctan2(d[:, 1], d[:, 0]) * 4
    return np.arctan2((L * np.sin(a)).sum(), (L * np.cos(a)).sum()) / 4


def steps(v):
    """The different wall positions, with walls closer than MERGE m as one."""
    v = np.sort(v); cut = np.flatnonzero(np.diff(v) > MERGE) + 1
    return np.array([q.mean() for q in np.split(v, cut)])


def wings(p):
    """Rectangles inside the closed outline p (metres). Returns (angle, [[cx, cy, half length, half width, turned], ...], covered share);
    turned = 1: the ridge runs across the angle."""
    a = direction(p); c, s = np.cos(a), np.sin(a); q = p @ np.array([[c, -s], [s, c]])          # turned by -a
    xs, ys = steps(q[:-1, 0]), steps(q[:-1, 1]); nx, ny = len(xs) - 1, len(ys) - 1
    if nx < 1 or ny < 1 or nx > 45 or ny > 45: return a, [], 0.0
    P = Polygon(q).buffer(0)
    X, Y = np.meshgrid(np.arange(nx), np.arange(ny), indexing="ij")
    cells = shapely.box(xs[X], ys[Y], xs[X + 1], ys[Y + 1]); size = np.diff(xs)[:, None] * np.diff(ys)[None]
    full = shapely.area(shapely.intersection(cells, P)) > 0.8 * size
    # every rectangle of cells that lies inside, by a table of sums
    tab = lambda m: np.pad(m, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    T = tab(np.where(full, 0, 1)); cand = []
    for i in range(nx):
        for j in range(i + 1, nx + 1):
            if xs[j] - xs[i] < THIN: continue
            bad = T[j] - T[i]                                   # not inside, below each y
            k = 0
            while k < ny:
                m = np.searchsorted(bad, bad[k], side="right") - 1          # longest run from k
                if m > k and ys[m] - ys[k] >= THIN: cand.append((i, j, k, m))
                k = max(m, k + 1)
    left = full.copy(); out = []; area = P.area
    while cand and len(out) < WINGS:
        T = tab(np.where(left, size, 0.0))
        new = [T[j, m] - T[i, m] - T[j, k] + T[i, k] for i, j, k, m in cand]
        # the largest gain; a bit of the full area too, so that a wing reaches into the main house and its roof meets the other
        best = max(range(len(cand)), key=lambda t: new[t] + 0.1 * (xs[cand[t][1]] - xs[cand[t][0]]) * (ys[cand[t][3]] - ys[cand[t][2]]) * (new[t] > 0))
        if new[best] < max(12.0, 0.04 * area): break
        i, j, k, m = cand[best]; left[i:j, k:m] = False
        cx, cy, w, h = (xs[i] + xs[j]) / 2, (ys[k] + ys[m]) / 2, (xs[j] - xs[i]) / 2, (ys[m] - ys[k]) / 2
        out.append([cx * c - cy * s, cx * s + cy * c, max(w, h), min(w, h), int(h > w)])
    return a, out, float((size * (full & ~left)).sum() / area)


def slope_in(p):
    """How far (m) the outline can move inward, every wall by the same distance, and stay a proper outline; 0 = not at all.
    web/map3d.js moves the corners the same way (houses(), inward)."""
    q = p[:-1] if Polygon(p).exterior.is_ccw else p[:-1][::-1]
    d = np.roll(q, -1, 0) - q; L = np.hypot(*d.T)
    if L.min() < 0.05: return 0
    n = np.stack([-d[:, 1], d[:, 0]], 1) / L[:, None]; m = np.roll(n, 1, 0); k = 1 + (n * m).sum(1)      # inward directions of both walls at a corner
    if k.min() < 0.15: return 0
    for t in (4, 3, 2, 1.2):
        r = q + (n + m) / k[:, None] * t; P = Polygon(r)
        if P.is_valid and P.exterior.is_ccw and ((np.roll(r, -1, 0) - r) * d).sum(1).min() > 0: return t
    return 0


def model(bd, p, area):
    """(kind, height, angle, wings) of one building (for a roof with slope_in: that one number instead of the wings) of data/base_<resort>.json; p = its closed outline in metres."""
    h, t = height(bd["h"], area), bd.get("type", "yes")
    if "park" in bd: return GARAGE, bd["h"] or GARAGE_H, 0.0, []
    if t in FLAT_TYPES and area > 600: return FLAT, h, 0.0, []
    a, w, share = wings(p)
    if share < 0.7:
        P = Polygon(p); round_ = len(p) > 6 and 4 * np.pi * P.area / P.length ** 2 > 0.85
        if round_ and area < 700: return TENT, h, 0.0, []
        return FLAT, h, 0.0, [] if bd.get("holes") else [t for t in [slope_in(np.asarray(p))] if t]
    return (LODGE if area > 700 else HOUSE), h, float(a), w
