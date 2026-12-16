"""Ground helpers for the map tools: the terrain of a resort, made from its elevation tiles (tools/fetch_dem.py)."""
import glob, math, re, sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from resorts import RESORTS

STEP = 8.0          # m between terrain grid points (for work on the runs; the 3D map has its own, see gen_3d.py)
LINE_STEP = 5.0     # m between line points (lines follow the ground)
Z = 14              # zoom level of the elevation tiles


def merc(lat, lon):
    n = 256 * 2 ** Z
    x = (lon + 180) / 360 * n
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n
    return x, y


def load_dem(dem_dir):
    tiles = {}
    for f in glob.glob(f"{dem_dir}/t_{Z}_*_*.png"):
        x, y = map(int, re.findall(r"_(\d+)_(\d+)\.png$", f)[0])
        a = np.asarray(Image.open(f).convert("RGB")).astype(np.float64)
        tiles[x, y] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    xs, ys = sorted({k[0] for k in tiles}), sorted({k[1] for k in tiles})
    dem = np.zeros((len(ys) * 256, len(xs) * 256))
    for (x, y), a in tiles.items():
        dem[(y - ys[0]) * 256:(y - ys[0] + 1) * 256, (x - xs[0]) * 256:(x - xs[0] + 1) * 256] = a
    return dem, xs[0] * 256, ys[0] * 256


def resample(p, step=LINE_STEP):
    """The same line with a point every `step` metres."""
    seg = np.hypot(*np.diff(p, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(math.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])], 1)


class Ground:
    """The map area in metres (x = east, y = north, from the centre of the bbox), with heights on a grid H
    (ny x nx, row 0 = north edge, step m apart)."""
    def __init__(self, key, step=STEP):
        self.step = step
        s, w, n, e = self.bbox = RESORTS[key]["bbox"]
        self.lat0, self.lon0 = (s + n) / 2, (w + e) / 2
        self.me, self.mn = 111320 * math.cos(math.radians(self.lat0)), 110540        # metres per degree
        self.x0, self.x1 = (w - self.lon0) * self.me, (e - self.lon0) * self.me
        self.y0, self.y1 = (s - self.lat0) * self.mn, (n - self.lat0) * self.mn
        self.nx, self.ny = int((self.x1 - self.x0) / step) + 1, int((self.y1 - self.y0) / step) + 1
        dem, ox, oy = load_dem(ROOT / "data" / "dem" / key)
        gx, gy = np.meshgrid(self.x0 + np.arange(self.nx) * step, self.y1 - np.arange(self.ny) * step)
        mx, my = merc(self.lat0 + gy / self.mn, self.lon0 + gx / self.me)
        self.H = ndimage.gaussian_filter(ndimage.map_coordinates(dem, [my - oy, mx - ox], order=3, mode="nearest"), 6.4 / step)

    def xy(self, ll):
        ll = np.asarray(ll, float)
        return np.stack([(ll[:, 1] - self.lon0) * self.me, (ll[:, 0] - self.lat0) * self.mn], 1)

    def ll(self, xy):
        xy = np.asarray(xy, float)
        return np.stack([self.lat0 + xy[:, 1] / self.mn, self.lon0 + xy[:, 0] / self.me], 1)

    def h(self, xy):
        xy = np.asarray(xy, float)
        return ndimage.map_coordinates(self.H, [(self.y1 - xy[:, 1]) / self.step, (xy[:, 0] - self.x0) / self.step], order=1, mode="nearest")

    def inside(self, xy):
        return (xy[:, 0] > self.x0) & (xy[:, 0] < self.x1) & (xy[:, 1] > self.y0) & (xy[:, 1] < self.y1)
