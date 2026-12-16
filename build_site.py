"""Build the public page as plain files: the page itself, plus the answers of server.py as api/*.json.

    python3 build_site.py [out folder, default _site]

Cloudflare runs this after each push to main and publishes the result (README.md, "Public page").
PREVIOUS (environment, optional) = address of the page that is online now (default: whereweskiing.com). When a feed fails, its last good
data are taken from there, and the page says how old they are.
"""
import hashlib, json, os, shutil, sys
from pathlib import Path

import server
from resorts import RESORTS
from sources import get_json


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":")))


def version(folder, files):
    """Short code that changes when one of the files changes."""
    h = hashlib.sha256()
    for f in sorted(files):
        h.update(str(f.relative_to(folder)).encode() + f.read_bytes())
    return h.hexdigest()[:12]


def main(out):
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(server.ROOT / "web", out)
    prev = os.environ.get("PREVIOUS", "https://whereweskiing.com").rstrip("/")
    if prev:
        for key in RESORTS:
            try:
                write(server.DATA / f"live_{key}.json", get_json(f"{prev}/api/live/{key}.json"))
            except Exception as e:
                print(f"{key}: no earlier copy ({e})")
    server.load_disk_cache()
    write(out / "api" / "resorts.json", server.resorts())
    good = 0
    for key in RESORTS:
        d = server.public(server.live(key, refresh=True))
        write(out / "api" / "live" / f"{key}.json", d)
        its = d.get("items", [])
        print(f"{key}: {sum(i['status'] == 'open' for i in its)} of {len(its)} open, "
              f"{len(d.get('weather', {}).get('hourly', []))} hours of weather, errors: {d['errors'] or 'none'}", flush=True)
        good += not d["errors"]
    # sw.js (use without signal) must know when the page or the maps change
    files = {f for f in out.rglob("*") if f.is_file() and "api" not in f.parts}
    maps = {f for f in files if "gen" in f.parts or f.name == "places.json"}
    sw = out / "sw.js"
    sw.write_text(sw.read_text().replace("__PAGE__", version(out, files - maps)).replace("__MAPS__", version(out, maps))
                  .replace('"__RESORTS__"', ", ".join(f'"{k}"' for k in RESORTS)))
    if not good:
        sys.exit("Every feed failed: nothing is published, the old page stays.")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "_site"))
