"""Ground helpers for the map tools: elevation tiles, and the finished 3D terrain of a resort."""
import glob, json, math, re
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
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


class Ground:
    """Height of the ground from the 3D map grid; x = east, y = north (m)."""
    def __init__(self, key):
        d = ROOT / "web" / "gen" / f"{key}_3d"
        self.m = json.loads((d / "meta.json").read_text())
        self.H = np.fromfile(d / "height.bin", np.float32).reshape(self.m["ny"], self.m["nx"])
        lat0, lon0 = self.m["center"]
        self.lat0, self.lon0, self.me = lat0, lon0, 111320 * math.cos(math.radians(lat0))

    def xy(self, ll):
        ll = np.asarray(ll, float)
        return np.stack([(ll[:, 1] - self.lon0) * self.me, (ll[:, 0] - self.lat0) * 110540], 1)

    def ll(self, xy):
        xy = np.asarray(xy, float)
        return np.stack([self.lat0 + xy[:, 1] / 110540, self.lon0 + xy[:, 0] / self.me], 1)

    def h(self, xy):
        m = self.m; xy = np.asarray(xy, float)
        return ndimage.map_coordinates(self.H, [(m["y1"] - xy[:, 1]) / m["step"], (xy[:, 0] - m["x0"]) / m["step"]], order=1, mode="nearest")
