"""Where We Skiing: local page server.

    python3 server.py          then open http://localhost:8765

Routes:
  /                       the page (index.html)
  /api/resorts.json       resort list
  /api/live/<key>.json    lift/run status + weather.gov forecast (cached 10 min)
  /api/live/<key>.json?refresh=1   skip the cache and fetch now
  /group                  a group of friends (web/friends.js); the rules are groups.js, run by node
  /live                   positions from the helper app Traccar Client (a locked phone)
  /try                    test page for it: two phones, fake friends (tools/try)
build_site.py writes the same answers as files, for the public page.
"""
import json, shutil, subprocess, sys, threading, time, traceback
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


def resorts():
    """What the page must know about each resort before anything else; at = the middle of each lift, to tell at which resort a friend is."""
    def lifts(k):
        f = DATA / f"geo_{k}.json"
        ls = [x["lines"][0] for x in json.loads(f.read_text()) if x["kind"] == "lift" and x["name"]] if f.exists() else []
        return [[round((a[0] + b[0]) / 2, 3), round((a[1] + b[1]) / 2, 3)] for a, b in ((l[0], l[-1]) for l in ls)]
    return {k: {"name": r["name"], "state": r.get("state", "co"), "pass": r["pass"], "stake": r.get("stake"), "at": lifts(k)} for k, r in RESORTS.items()}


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

    kind, arg = cfg["feed"]
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    out = {"key": key, "feed": arg if kind in ("mtnpowder", "epic") else None,      # web/direct.js asks this feed itself
           "fetched": now, "wx_fetched": now, "errors": {}}
    if status:
        items, summary = status
        out.update(items=items, summary=summary)
    else:
        out["errors"]["status"] = err_s
    if wx:
        out["weather"] = wx
    else:
        out["errors"]["weather"] = err_w

    # If one part failed, keep the last good copy of that part, with its own time (so the page asks again at once).
    if c:
        for part, time_of in (("items", "fetched"), ("summary", "fetched"), ("weather", "wx_fetched")):
            if part not in out and part in c:
                out[part] = c[part]
                out[time_of] = c["errors"].get(part + "_stale_from") or c.get(time_of) or c["fetched"]
    if "items" in out:          # match again also for an old copy: the shapes (data/geo_<key>.json) may have changed
        m = match(key, out["items"], json.loads((DATA / f"geo_{key}.json").read_text()))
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


_node, _node_lock = None, threading.Lock()


def node(path, body):
    """Ask tools/try/server.mjs (started at the first question): one line there, one line back."""
    global _node
    with _node_lock:
        if _node is None or _node.poll() is not None:
            _node = subprocess.Popen([shutil.which("node") or "/opt/homebrew/bin/node", str(ROOT / "tools/try/server.mjs")],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        _node.stdin.write(json.dumps({"path": path, "body": body}) + "\n")
        _node.stdin.flush()
        return json.loads(_node.stdout.readline())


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

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _file(self, text, kind):
        body = text.encode()
        self.send_response(200)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = urlparse(self.path).path.strip("/")
        if path not in ("group", "live", "try"):
            return self._json({"error": "not found"}, 404)
        try:
            r = node(path, self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 5000)).decode())
            self._json(r["body"], r["status"])
        except Exception as e:
            traceback.print_exc()
            self._json({"error": str(e)}, 500)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path in ("/try", "/try/"):
            return self._file((ROOT / "tools/try/index.html").read_text(), "text/html")
        if u.path == "/" and "phone" in parse_qs(u.query):        # a phone of the test page
            fake = (ROOT / "tools/try/phone.js").read_text()
            return self._file((ROOT / "web/index.html").read_text().replace('<script src="count.js">', f"<script>{fake}</script>\n<script src=\"count.js\">"), "text/html")
        parts = u.path.strip("/").removesuffix(".json").split("/")
        if parts[0] != "api":
            return super().do_GET()
        try:
            if parts[1:] == ["resorts"]:
                return self._json(resorts())
            if len(parts) == 3 and parts[2] in RESORTS:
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
    ThreadingHTTPServer.request_queue_size = 128      # several pages that open together ask for many files at once; with the usual 5 some are refused
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Where We Skiing: http://localhost:{PORT}")
    srv.serve_forever()
