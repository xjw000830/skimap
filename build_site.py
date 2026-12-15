"""Build the public page as plain files: the page itself, plus the answers of server.py as api/*.json.

    python3 build_site.py [out folder, default _site]

.github/workflows/publish.yml runs this on a timer and publishes the result with GitHub Pages.
PREVIOUS (environment, optional) = address of the page that is online now. When a feed fails, its last good
data are taken from there, and the page says how old they are.
"""
import json, os, shutil, sys
from pathlib import Path

import server
from resorts import RESORTS
from sources import get_json


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":")))


def main(out):
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(server.ROOT / "web", out)
    prev = os.environ.get("PREVIOUS", "").rstrip("/")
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
        write(out / "api" / "geo" / f"{key}.json", server.geo(key))
        d = server.public(server.live(key, refresh=True))
        write(out / "api" / "live" / f"{key}.json", d)
        its = d.get("items", [])
        print(f"{key}: {sum(i['status'] == 'open' for i in its)} of {len(its)} open, "
              f"{len(d.get('weather', {}).get('hourly', []))} hours of weather, errors: {d['errors'] or 'none'}", flush=True)
        good += not d["errors"]
    if not good:
        sys.exit("Every feed failed: nothing is published, the old page stays.")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "_site"))
