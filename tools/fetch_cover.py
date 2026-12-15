"""Get the tree cover of a resort's map area from ESA WorldCover 2021 (satellite, 10 m, CC BY 4.0, no key).

For a resort where OpenStreetMap has little forest. Only the needed tiles of the big file are read (HTTP ranges).
Output: data/trees_<resort>.png (white = trees; row 0 = north edge of the bbox, one pixel = 1/12000 degree).
tools/gen_3d.py uses this file, when it exists, in place of the OSM forest.

Usage: python3 tools/fetch_cover.py <resort> [...]
"""
import io, sys, urllib.request, zlib
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from resorts import RESORTS

URL = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{lat:02d}W{lon:03d}_Map.tif"
N = 12000           # pixels per degree; one file covers 3 x 3 degrees
TREES = 10          # class number of tree cover


class Remote(io.RawIOBase):
    """A file on a web server, read in parts."""
    def __init__(self, url):
        self.url, self.at, self.got = url, 0, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.at
    def seek(self, p, how=0):
        self.at = p + (0, self.at, self.size)[how]
        return self.at
    def read(self, n=-1):
        end = self.size if n < 0 else min(self.size, self.at + n)
        if end <= self.at: return b""
        req = urllib.request.Request(self.url, headers={"Range": f"bytes={self.at}-{end - 1}"})
        with urllib.request.urlopen(req, timeout=120) as r:
            b = r.read()
        self.at += len(b); self.got += len(b)
        return b
    def readinto(self, buf):
        b = self.read(len(buf)); buf[:len(b)] = b
        return len(b)


def main(key):
    s, w, n, e = RESORTS[key]["bbox"]
    la, lo = int(s // 3 * 3), int(w // 3 * 3)                # south-west corner of the 3 x 3 degree file
    f = Remote(URL.format(lat=la, lon=-lo))
    r0, r1 = round((la + 3 - n) * N), round((la + 3 - s) * N)
    c0, c1 = round((w - lo) * N), round((e - lo) * N)
    out = np.zeros((r1 - r0, c1 - c0), np.uint8)
    with tifffile.TiffFile(io.BufferedReader(f, 1 << 16)) as t:
        p = t.pages[0]; T = p.tilewidth; across = -(-p.imagewidth // T)
        for j in range(r0 // T, (r1 - 1) // T + 1):
            for i in range(c0 // T, (c1 - 1) // T + 1):
                k = j * across + i
                f.seek(p.dataoffsets[k])
                a = np.frombuffer(zlib.decompress(f.read(p.databytecounts[k])), np.uint8).reshape(T, T)
                if p.predictor == 2:                     # values are stored as differences along the row
                    a = np.cumsum(a, axis=1, dtype=np.uint8)
                y0, y1, x0, x1 = max(r0, j * T), min(r1, (j + 1) * T), max(c0, i * T), min(c1, (i + 1) * T)
                out[y0 - r0:y1 - r0, x0 - c0:x1 - c0] = a[y0 - j * T:y1 - j * T, x0 - i * T:x1 - i * T]
    dst = ROOT / "data" / f"trees_{key}.png"
    Image.fromarray(((out == TREES) * 255).astype(np.uint8)).save(dst, optimize=True)
    print(f"{key}: {out.shape[1]}x{out.shape[0]} pixels, {(out == TREES).mean():.0%} trees, {f.got / 1e6:.1f} MB read -> {dst.relative_to(ROOT)}")


if __name__ == "__main__":
    for k in sys.argv[1:]:
        main(k)
