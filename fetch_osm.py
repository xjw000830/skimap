"""Download ski run and lift shapes from OpenStreetMap (Overpass API).

Run shapes rarely change, so run this once per season:
    python3 fetch_osm.py
Output: data/osm_<resort>.json (lists of {name, kind, difficulty, coords}).
"""
import re, json, sys, time, urllib.parse, urllib.request
from pathlib import Path

from resorts import RESORTS

MIRRORS = ["https://overpass.kumi.systems/api/interpreter",
           "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass-api.de/api/interpreter"]
UA = "SkiPrepPage/0.1 (personal use)"
OUT = Path(__file__).parent / "data"
MAX_AGE = 14          # days: an answer with older map data is not used


def overpass(query):
    body = urllib.parse.urlencode({"data": query}).encode()
    last = None
    for url in MIRRORS * 3:  # up to 3 rounds over the mirrors
        try:
            req = urllib.request.Request(url, data=body, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as r:
                d = json.load(r)
            made = d.get("osm3s", {}).get("timestamp_osm_base", "")[:10]        # some mirrors stand still for months
            if made < time.strftime("%Y-%m-%d", time.gmtime(time.time() - MAX_AGE * 86400)):
                raise RuntimeError(f"{url} has old data ({made or 'no date'})")
            return d
        except Exception as e:  # busy mirror: try the next one
            last = e
            time.sleep(10)
    raise RuntimeError(f"all Overpass mirrors failed: {last}")


def fetch(key, r):
    s, w, n, e = r["bbox"]
    bb = f"{s},{w},{n},{e}"
    q = f"""[out:json][timeout:120];
(
  way["piste:type"="downhill"]({bb});
  way["aerialway"]({bb});
);
out geom tags;"""
    d = overpass(q)
    feats = []
    for el in d["elements"]:
        t = el.get("tags", {})
        if "aerialway" in t:
            if t["aerialway"] in ("station", "pylon", "goods", "zip_line"):
                continue
            kind = "lift"
        else:
            kind = "run"
        lines = []
        if el["type"] == "way" and "geometry" in el:
            lines.append([[p["lat"], p["lon"]] for p in el["geometry"]])
        elif el["type"] == "relation":
            for m in el.get("members", []):
                if m.get("geometry"):
                    lines.append([[p["lat"], p["lon"]] for p in m["geometry"]])
        if not lines:
            continue
        name = t.get("piste:name") or t.get("name") or ""
        feats.append({
            "osm": f"{el['type']}/{el['id']}",
            "name": name,
            "kind": kind,
            "lift_type": t.get("aerialway") if kind == "lift" else None,
            # seats on a chair or in a cabin ("6/8": the first), and detachable (= high-speed; seldom tagged). The page shows them in the lift card
            **({"seats": int(re.match(r"\d+", t["aerialway:occupancy"]).group()) if re.match(r"\d+", t.get("aerialway:occupancy", "")) else None,
                "fast": {"yes": True, "no": False}.get(t.get("aerialway:detachable"))} if kind == "lift" else {}),
            "difficulty": t.get("piste:difficulty"),
            "area": t.get("area") == "yes" or (el["type"] == "way" and lines[0][0] == lines[0][-1] and len(lines[0]) > 3 and kind == "run"),
            "lines": lines,
        })
    return feats


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    keys = sys.argv[1:] or list(RESORTS)
    for k in keys:
        f = fetch(k, RESORTS[k])
        (OUT / f"osm_{k}.json").write_text(json.dumps(f))
        print(k, sum(x["kind"] == "run" for x in f), "runs,", sum(x["kind"] == "lift" for x in f), "lifts")
        time.sleep(3)
