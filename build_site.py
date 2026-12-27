"""Build the public page as plain files: the page itself, plus the answers of server.py as api/*.json.

    python3 build_site.py [out folder, default _site]

Cloudflare runs this after each push to main and publishes the result (README.md, "Public page"). For any other branch it makes a
test page at its own address; WORKERS_CI_BRANCH (set by Cloudflare) tells which branch it is, and the test page gets its own name and icon.
PREVIOUS (environment, optional) = address of the page that is online now (default: whereweskiing.com). When a feed fails, its last good
data are taken from there, and the page says how old they are.
"""
import hashlib, json, os, re, shutil, subprocess, sys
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


def number():
    """Version of the page, shown in its menu: "5.3" = the 3rd saved change (commit) after 5.0. The small number counts by itself; a new
    main number is a line in versions.json, for something big and new: "after" = the last commit before it. "Visitor numbers.html" counts the same way."""
    git = lambda *a: subprocess.run(["git", *a], cwd=server.ROOT, capture_output=True, text=True, timeout=60, check=True).stdout.strip()
    try:
        if git("rev-parse", "--is-shallow-repository") == "true":       # only the newest changes were copied: get all, to count them
            git("fetch", "--unshallow", "--filter=blob:none")
        done = git("rev-list", "HEAD").split()
        big = [b for b in json.loads((server.ROOT / "versions.json").read_text()) if b["after"] is None or b["after"] in done[1:]][-1]
        return f"{big['main']}.{(done.index(big['after']) if big['after'] else len(done)) - 1}"
    except Exception as e:
        print(f"no version number ({e})")
        return "unknown"


def look_like_test(out):
    """Another name and icon, so the test page and the real one can both be on a home screen."""
    for f in (server.ROOT / "test_look").iterdir():
        shutil.copy(f, out / f.name)
    for name, pairs in {
        "index.html": [('app-title" content="We Skiing"', 'app-title" content="Ski TEST"'), ("<title>", "<title>TEST · "), ('"icon-180.png?v=2"', '"icon-180.png?v=test3"'),
                       ('<svg class="sign"><use href="#sign"/></svg>', '<img src="icon-180.png" alt="" style="height:1em;border-radius:.2em">')],
        "app.js": [("<b>We Skiing</b>", "<b>Ski TEST</b>")],
        "manifest.json": [('"name": "We Skiing"', '"name": "Ski TEST"'), ('"short_name": "We Skiing"', '"short_name": "Ski TEST"')],
    }.items():
        text = (out / name).read_text()
        for old, new in pairs:
            assert text.count(old) == 1, f"{name}: {old}"
            text = text.replace(old, new)
        (out / name).write_text(text)


def one_name_each():
    """Stop when a script has two functions with one name at one depth: JavaScript says nothing and uses only the last one. In 7.3 this broke the map
    as soon as somebody turned the position on."""
    for f in sorted((server.ROOT / "web").glob("*.js")):
        names = re.findall(r"^( *)(?:async )?function\*? ([\w$]+)", f.read_text(), re.M)
        if twice := sorted({n for d, n in names if names.count((d, n)) > 1}):
            sys.exit(f"{f.name}: two functions have the name {', '.join(twice)}. Nothing is published, the old page stays.")


def main(out):
    one_name_each()
    shutil.rmtree(out, ignore_errors=True)
    shutil.copytree(server.ROOT / "web", out)
    if os.environ.get("WORKERS_CI_BRANCH", "main") != "main":
        look_like_test(out)
    page, mark = out / "index.html", '<meta name="version" content="test">'
    assert mark in page.read_text()
    num = number()
    page.write_text(page.read_text().replace(mark, f'<meta name="version" content="{num}">'))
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
    sums = {str(f.relative_to(out)): hashlib.sha256(f.read_bytes()).hexdigest()[:12] for f in sorted(files) if f not in (sw, page)}
    sw.write_text(sw.read_text().replace('"__SUMS__"', json.dumps(sums)).replace("__NUMBER__", num).replace("__PAGE__", version(out, files - maps)).replace("__MAPS__", version(out, maps))
                  .replace('"__RESORTS__"', ", ".join(f'"{k}"' for k in RESORTS)))
    if not good:
        sys.exit("Every feed failed: nothing is published, the old page stays.")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "_site"))
