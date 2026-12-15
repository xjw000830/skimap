"""Ski prep page server.

    python3 server.py          then open http://localhost:8765

Routes:
  /                       the page (index.html)
  /api/resorts.json       resort list
  /api/geo/<key>.json     run/lift shapes from OpenStreetMap (data/geo_<key>.json, else data/osm_<key>.json)
  /api/live/<key>.json    lift/run status + weather.gov forecast (cached 10 min)
  /api/live/<key>.json?refresh=1   skip the cache and fetch now
build_site.py writes the same answers as files, for the public page.
"""
import json, sys, threading, time, traceback
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from matcher import match
from resorts import RESORTS
from sources import resort_status, weather

ROOT = Path(__file__).parent
DATA = ROOT / "data"
TTL = 600  # seconds a cached answer stays fresh

_cache, _lock = {}, threading.Lock()
_pool = ThreadPoolExecutor(8)


def geo(key):
    """Run/lift shapes: data/geo_<key>.json (OSM with hand edits, traced runs, Upper/Lower split; see
    tools/edit_geo.py) when it exists, else the plain OSM shapes."""
    f = DATA / f"geo_{key}.json"
    return json.loads((f if f.exists() else DATA / f"osm_{key}.json").read_text())


def resorts():
    return {k: {"name": r["name"], "bearing": r["bearing"],
                "has3d": (ROOT / "web" / "gen" / f"{k}_3d" / "meta.json").exists()} for k, r in RESORTS.items()}


def public(d):
    """A live answer without the fields that only this program uses."""
    return {k: v for k, v in d.items() if k != "_t"}


def _part(fn, *a):
    try:
        return fn(*a), None
    except Exception as e:
        traceback.print_exc()
        return None, f"{type(e).__name__}: {e}"


def live(key, refresh=False):
    with _lock:
        c = _cache.get(key)
    if c and not refresh and time.time() - c["_t"] < TTL:
        return c
    cfg = RESORTS[key]
    f_status = _pool.submit(_part, resort_status, cfg)
    f_wx = _pool.submit(_part, weather, *cfg["wx"])
    (status, err_s), (wx, err_w) = f_status.result(), f_wx.result()

    out = {"key": key, "fetched": datetime.now().astimezone().isoformat(timespec="seconds"), "errors": {}}
    if status:
        items, summary = status
        out.update(items=items, summary=summary)
    else:
        out["errors"]["status"] = err_s
    if wx:
        out["weather"] = wx
    else:
        out["errors"]["weather"] = err_w

    # If one part failed, keep the last good copy of that part (marked as old).
    if c:
        for part in ("items", "summary", "weather"):
            if part not in out and part in c:
                out[part] = c[part]
                out["errors"][part + "_stale_from"] = c["fetched"]
    if "items" in out:          # match again also for an old copy: the shapes (data/geo_<key>.json) may have changed
        m = match(key, out["items"], geo(key))
        for i, it in enumerate(out["items"]):
            it["osm"] = m.get(i, [])
    out["_t"] = time.time()
    with _lock:
        _cache[key] = out
    (DATA / f"live_{key}.json").write_text(json.dumps(out))
    return out


def load_disk_cache():
    for key in RESORTS:
        f = DATA / f"live_{key}.json"
        if f.exists():
            try:
                d = json.loads(f.read_text())
                d["_t"] = 0  # old: refetch on first request, but use as a fallback
                _cache[key] = d
            except Exception:
                pass


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT / "web"), **kw)

    def log_message(self, fmt, *args):
        if args and "/api/" in str(args[0]):
            sys.stderr.write("%s  %s\n" % (self.log_date_time_string(), fmt % args))

    def end_headers(self):
        # page files (html, js, css, map data): the browser must ask again each time, so an edit shows at once
        # (unchanged files still come from its cache, as "304 Not Modified")
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _json(self, obj, code=200, cache=None):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache or "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        parts = u.path.strip("/").removesuffix(".json").split("/")
        if parts[0] != "api":
            return super().do_GET()
        try:
            if parts[1:] == ["resorts"]:
                return self._json(resorts())
            if len(parts) == 3 and parts[2] in RESORTS:
                if parts[1] == "geo":
                    return self._json(geo(parts[2]), cache="max-age=3600")
                if parts[1] == "live":
                    refresh = parse_qs(u.query).get("refresh", ["0"])[0] == "1"
                    return self._json(public(live(parts[2], refresh)))
            self._json({"error": "not found"}, 404)
        except Exception as e:
            traceback.print_exc()
            self._json({"error": str(e)}, 500)


if __name__ == "__main__":
    load_disk_cache()
    PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Ski prep page: http://localhost:{PORT}")
    srv.serve_forever()
