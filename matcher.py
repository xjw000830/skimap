"""Match resort status names to OpenStreetMap run/lift names.

Steps (first hit wins), each one simple and explainable:
  1. exact match after cleaning (case, punctuation, words like "lift", "trail")
  2. manual aliases (aliases.json) for names that differ a lot, or OSM ids ("way/123") where the resort
     splits one long OSM run into named parts (Winter Park's Village Way)
  3. name variants: "(U)" -> "Upper", "X - Y" -> "X", drop Upper/Lower/Middle
  4. the OSM run is split in parts: "Upper X", "Lower X" all match "X"
  5. close spelling (difflib ratio >= 0.88)
  6. same name but other kind (learning area run <-> carpet lift)
  3b. OSM names with two names in one ("The Taco / Curecanti") match either part;
      resort names "X on Y" (a terrain park X on run Y) also try "X"
  8. a piece claimed by several items goes to the item whose full name equals the piece's name
     (keeps "Jolly Jug" and "Jolly Jug Glades" apart; runs before step 7)
  7. the reverse of 4: the resort lists only "Upper X" but OSM also has "X" / "Lower X" pieces.
     An OSM piece that nothing matched takes the status of the ONE status item with the same base name,
     unless both names have a different position word (OSM "Lower X" is not the resort's "Upper X").
"""
import difflib, json, re, unicodedata
from pathlib import Path

ALIASES = json.loads((Path(__file__).parent / "aliases.json").read_text()) if (Path(__file__).parent / "aliases.json").exists() else {}
STOP = r"\b(lift|chair|chairlift|express|run|trail|the|ski|road|glades?|carpet|surface)\b"
POS = ("upper", "lower", "middle", "mid")
WORDS = {*POS, "uppermiddle", "lowermiddle", "east", "west", "north", "south", "race", ""}     # alone, such a part of a name ("Ha Ha - West") names no run


def key(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))      # "Déjà Vu" = "Deja Vu"
    s = s.lower().replace("&", "and").replace("’", "'").replace("®", "")
    s = re.sub(r"\s#\d+$", "", s)             # lift number: "Avanti Express #2"
    s = re.sub(r"\(u\)", " upper ", s)
    s = re.sub(r"\(l\)", " lower ", s)
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"\bst\.?\b", "saint", s)
    s = re.sub(STOP, " ", s)
    return re.sub(r"[^a-z0-9]", "", s)


def pos_first(k):
    """'xupper' -> 'upperx' so 'Wild Spur Trail Upper' == 'Upper Wild Spur'."""
    for p in POS:
        if k.endswith(p) and len(k) > len(p) + 2:
            return p + k[: -len(p)]
    return k


def pos_word(name):
    k = pos_first(key(name))
    return next((p for p in POS if k.startswith(p) and len(k) > len(p) + 2), None)


def strip_pos(k):
    for p in POS:
        if k.startswith(p) and len(k) > len(p) + 2:
            return k[len(p):]
    return k


def variants(name):
    vs = [name]
    if " - " in name or "/" in name:
        vs += [x.strip() for x in re.split(r" - |/", name) if key(x) not in WORDS]
    if " on " in name:                      # "Central Park on Loverly" -> "Central Park"
        vs.append(name.split(" on ")[0].strip())
    out = []
    for v in vs:
        k = pos_first(key(v))
        out += [k, strip_pos(k)]
    return [v for i, v in enumerate(out) if v and v not in out[:i]]


def match(resort, status_items, osm_feats):
    """Return {status_index: [osm_index, ...]}."""
    alias = ALIASES.get(resort, {})
    names_of = lambda s: alias.get(f"{s['kind']}: {s['name']}", alias.get(s["name"], [s["name"]]))     # "lift: Magic Carpet" when a run has the same name
    by_key = {}
    for j, f in enumerate(osm_feats):
        if f["name"]:
            by_key.setdefault((f["kind"], pos_first(key(f["name"]))), []).append(j)
    by_part = {}                             # parts of OSM names like "The Taco / Curecanti"
    for j, f in enumerate(osm_feats):
        if f["name"] and re.search(r" / | - ", f["name"]):
            for part in re.split(r" / | - ", f["name"]):
                if key(part) not in WORDS:
                    by_part.setdefault((f["kind"], pos_first(key(part))), []).append(j)
    keys_by_kind = {}
    for (kind, k) in by_key:
        keys_by_kind.setdefault(kind, []).append(k)

    res = {}
    for i, s in enumerate(status_items):
        kind = s["kind"]
        names = names_of(s)
        if isinstance(names, str):
            names = [names]
        if names == []:  # alias says: not on the map
            continue
        hit = []
        # 1-2: exact (or alias) name
        for n in names:
            if re.fullmatch(r"(way|relation)/\d+(#\d)?", n):      # alias by OSM id: one piece of a long run with one name ("#0", "#1": the halves of a "cut" in data/edits.json)
                hit += [j for j, f in enumerate(osm_feats) if f.get("osm") == n]
            else:
                hit += by_key.get((kind, pos_first(key(n))), [])
        # 3: variants
        if not hit:
            for v in variants(names[0])[1:]:
                hit = by_key.get((kind, v), [])
                if hit:
                    break
        # 3b: one part of a two-name OSM run
        if not hit:
            for v in variants(names[0]):
                hit = by_part.get((kind, v), [])
                if hit:
                    break
        # 4: OSM pieces "upper/lower/middle X"; not for an item that names its own part ("Prima - Upper" is not "Prima - Middle")
        if not hit and not pos_word(names[0]):
            k = strip_pos(pos_first(key(names[0])))
            for p in POS:
                hit += by_key.get((kind, p + k), [])
        # 5: close spelling
        if not hit:
            k = pos_first(key(names[0]))
            if len(k) >= 4:
                close = difflib.get_close_matches(k, keys_by_kind.get(kind, []), n=1, cutoff=0.88)
                if close and pos_word(names[0]) in (None, next((p for p in POS if close[0].startswith(p)), None)):
                    hit = by_key[(kind, close[0])]
        # 6: learning areas are often mapped as a carpet lift (or the reverse)
        if not hit:
            other = "lift" if kind == "run" else "run"
            hit = by_key.get((other, pos_first(key(names[0]))), [])
        if hit:
            res[i] = sorted(set(hit))

    # 8 (before 7): one OSM piece claimed by several items -> the item whose full name IS the piece's name keeps it.
    #    key() drops words like "glade" and "express", so "Jolly Jug Glades" and "Jolly Jug" (or the run "Kokomo
    #    Glade" and the lift "Kokomo Express") look the same; the full name tells them apart.
    full = lambda n: re.sub(r"[^a-z0-9]", "", (n or "").lower().replace("’", "'"))
    claims = {}
    for i, js in res.items():
        for j in js:
            claims.setdefault(j, []).append(i)
    for j, its in claims.items():
        if len(its) < 2:
            continue
        own = [i for i in its if full(osm_feats[j]["name"]) in {full(n) for n in names_of(status_items[i])}
               | {full(status_items[i]["name"])}]
        if own:
            for i in its:
                # lose it only when the item keeps a piece with another name (its own better match),
                # or the piece is of the other kind (a run matched to a lift)
                other = any(full(osm_feats[x]["name"]) != full(osm_feats[j]["name"]) for x in res[i])
                # or it is only a part or use of that run ("Fall Line - Race Trail", "Northwoods - Yeti's Face")
                part = " - " in status_items[i]["name"] and not pos_word(status_items[i]["name"])
                if i not in own and (other or part or status_items[i]["kind"] != osm_feats[j]["kind"]):
                    res[i] = [x for x in res[i] if x != j]
    res = {i: js for i, js in res.items() if js}

    # 7: leftover OSM pieces -> the single status item with the same base name ("X", "Upper X", "Lower X")
    used = {j for js in res.values() for j in js}
    base_items = {}
    for i, s in enumerate(status_items):
        names = names_of(s)
        if names == []:
            continue
        base_items.setdefault((s["kind"], strip_pos(pos_first(key(s["name"])))), set()).add(i)
    for j, f in enumerate(osm_feats):
        if j in used or not f["name"]:
            continue
        its = base_items.get((f["kind"], strip_pos(pos_first(key(f["name"])))), set())
        if len(its) == 1:
            i = next(iter(its))
            pf, pi = pos_word(f["name"]), pos_word(status_items[i]["name"])
            if pf and pi and pf != pi:      # an OSM "Lower X" never takes the status of "Upper X"
                continue
            res.setdefault(i, []).append(j)
            res[i].sort()
    return res
