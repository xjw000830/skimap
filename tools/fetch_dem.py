"""Download elevation tiles for a resort's map area (once; they are kept in data/dem/<resort>/).

Source: AWS Terrain Tiles (public, no key), Terrarium format, zoom 14 (about 7.5 m per pixel here).
height (m) = R * 256 + G + B / 256 - 32768.

Usage:
    python3 tools/fetch_dem.py <resort> [<resort> ...]
"""
import math, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from resorts import RESORTS

Z = 14
URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
UA = "SkiPrepPage/0.1"


def tile(lat, lon):
    n = 2 ** Z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return int(x), int(y)


def fetch(key):
    s, w, n, e = RESORTS[key]["bbox"]
    x0, y0 = tile(n, w)
    x1, y1 = tile(s, e)
    dst = ROOT / "data" / "dem" / key
    dst.mkdir(parents=True, exist_ok=True)
    got = 0
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            f = dst / f"t_{Z}_{x}_{y}.png"
            if f.exists():
                continue
            req = urllib.request.Request(URL.format(z=Z, x=x, y=y), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                f.write_bytes(r.read())
            got += 1
            time.sleep(0.1)
    print(f"{key}: tiles x {x0}-{x1}, y {y0}-{y1} ({(x1 - x0 + 1) * (y1 - y0 + 1)}), {got} downloaded -> {dst.relative_to(ROOT)}")


if __name__ == "__main__":
    for k in sys.argv[1:]:
        fetch(k)
