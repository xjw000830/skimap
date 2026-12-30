"""Fetch live lift/run status (resort feeds) and forecasts (weather.gov).

Every resort is turned into the same simple form:
    {"name", "kind": "lift"|"run", "status": "open"|"closed"|"hold"|"expected",
     "difficulty": "green"|"blue"|"blueblack"|"black"|"double"|"park"|None, "area", "groomed", "hours", "type", "note"}
"""
import html, json, re, time, urllib.error, urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

UA = "SkiPrepPage/0.1 (personal use)"


def _report_time(s, form):
    """When the resort made its snow report (snow_at). Times without a zone are Colorado time. None when it does not say."""
    try:
        at = datetime.strptime(s, form)
    except (TypeError, ValueError):
        return None
    return (at if at.tzinfo else at.replace(tzinfo=ZoneInfo("America/Denver"))).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def get_text(url, accept="text/html", timeout=30):
    for more in (2, 5, None):                            # "503 Service Unavailable" is often over after some seconds (weather.gov): ask again, 2 times at most
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept}), timeout=timeout) as r:
                return r.read().decode()
        except urllib.error.HTTPError as e:
            if e.code < 500 or more is None:
                raise
            time.sleep(more)


def get_json(url):
    return json.loads(get_text(url, "application/json, application/geo+json"))


# ---------- status words ----------
def norm_status(s):
    s = (s or "").lower()
    if "open" in s:
        return "open"
    if "hold" in s or "delay" in s:
        return "hold"
    if "expect" in s or "anticip" in s or "schedul" in s:
        return "expected"
    return "closed"


def note_of(words):
    """The resort's own words about a lift or run, for the info card: {"note": ...}, or {} when they say no more than the status.
    Eldora and Copper write a note ("<p>Open to A-Road</p>"); Winter Park and Steamboat put it into the status ("Upper Open")."""
    s = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", words or ""))).strip()
    return {} if re.fullmatch(r"(open|closed|scheduled|expected|anticipated|(on )?hold|delayed)?\W*", s, re.I) else {"note": s}


DIFF = {
    # MtnPowder words
    "easy": "green", "beginner": "green", "intermediate": "blue", "more difficult": "blue",
    "advanced": "black", "difficult": "black", "very difficult": "black", "most difficult": "black",
    "expert": "double", "extreme": "double", "extremely difficult": "double", "double black": "double",
    "terrain park": "park",
    # POWDR words
    "easiest": "green", "beginner_park": "park", "more_difficult": "blue", "most_difficult": "black",
    "experts_only": "double", "expert_only": "double", "extremely_difficult": "double", "freestyle_terrain": "park",
    "extreme": "double", "extreme_terrain": "double", "extreme terrain": "double", "advanced intermediate": "blueblack",
}
ICON = {"greencircle": "green", "bluesquare": "blue", "blueblacksquare": "blueblack", "blackdiamond": "black",
        "doubleblackdiamond": "double", "doubleblack": "double", "extremeterrain": "double",
        "terrainpark": "park", "terrainparks": "park", "park": "park"}


def norm_diff(word, icon=None):
    if icon:
        i = re.sub(r"[^a-z]", "", icon.lower())
        if i in ICON:
            return ICON[i]
    w = (word or "").lower().strip()
    return DIFF.get(w, DIFF.get(w.replace(" ", "_")))


def _span(hours):
    """Opening hours in the resort's words ("9 am - 3:45 pm ", "9A-4P", "09:00 – 16:00") -> ("09:00", "15:45"); unknown: 8:30 to 16:00."""
    t = [f"{int(h) % 12 + 12 * (half == 'p') if half else int(h):02d}:{m or '00'}" for h, m, half in re.findall(r"(\d{1,2})(?::(\d\d))?\s*([ap])?", (hours or "").lower())]
    return tuple(t[:2]) if len(t) > 1 and t[0] < t[1] else ("08:30", "16:00")


def _off(hours):
    """Is it now outside these hours? Then a lift that is "scheduled" is only stopped for the night."""
    t0, t1 = _span(hours)
    return not t0 <= datetime.now(ZoneInfo("America/Denver")).strftime("%H:%M") < t1


# ---------- resort feeds ----------
def mtnpowder(resort_id):
    d = get_json(f"https://mtnpowder.com/feed?resortId={resort_id}")
    out = []
    skip_areas = ("food", "services", "activities", "snowshoe", "boundary", "uphill", "nordic")
    for a in d.get("MountainAreas", []):
        if any(w in a["Name"].lower() for w in skip_areas):
            continue
        for l in a.get("Lifts", []):
            st = norm_status(l.get("StatusEnglish") or l.get("Status"))
            # After the lifts stop, the word changes: Winter Park writes "Closed" for every lift, A-Basin and Steamboat
            # write "Scheduled" for the lifts that run the next day. StatusId is the dot on the resorts' own pages:
            # 0 = green (runs on this ski day, only stopped for the night), 1 = red (closed all day).
            night = st in ("closed", "expected") and l.get("StatusId") == 0
            out.append({"name": l["Name"].strip(), "kind": "lift", "status": "open" if night else st,
                        "area": a["Name"].strip(), "type": l.get("LiftType"), "difficulty": None,
                        "hours": _hours_today(l.get("Hours")), **({"night": True} if night else {}), **note_of(l.get("Status"))})
        for t in a.get("Trails", []):
            park = "terrain park" in a["Name"].lower()   # not "Winter Park"!
            out.append({"name": t["Name"].strip(), "kind": "run", "status": norm_status(t.get("StatusEnglish") or t.get("Status")),
                        "area": a["Name"].strip(), "difficulty": "park" if park else norm_diff(t.get("Difficulty"), t.get("TrailIcon")),
                        "groomed": t.get("Grooming") == "Yes", "moguls": t.get("Moguls") == "Yes", "glades": t.get("Glades") == "Yes",
                        "ex": re.sub(r"[^a-z]", "", (t.get("TrailIcon") or "").lower()) == "extremeterrain", **note_of(t.get("Status"))})
    snow = d.get("SnowReport", {})

    def pick(field):  # first area (summit, mid, base) that reports this value
        for a in ("SummitArea", "MidMountainArea", "BaseArea"):
            v = _num((snow.get(a) or {}).get(field))
            if v is not None:
                return v
        return None

    summary = {"night": any(x.get("night") for x in out),
               "new_24h_in": pick("Last24HoursIn"), "base_depth_in": pick("BaseIn"), "snow_at": _report_time(snow.get("LastUpdate"), "%Y-%m-%dT%H:%M:%S%z")}
    return out, summary


def _hours_today(h):
    if not isinstance(h, dict):
        return None
    day = h.get(datetime.now(ZoneInfo("America/Denver")).strftime("%A"))
    return f"{day['Open']} – {day['Close']}" if isinstance(day, dict) and day.get("Open") else None


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def powdr(base):
    lifts = get_json(f"{base}/lifts")
    trails = get_json(f"{base}/trails")
    out = []
    for l in lifts:
        if l.get("season") not in (None, "winter", "all"):   # "all" = open all year
            continue
        st = norm_status(l.get("status"))
        night = st == "expected" and _off(l.get("hours"))      # Snowbird writes "expected" for the lifts of the next day
        out.append({"name": l["name"].strip(), "kind": "lift", "status": "open" if night else st,
                    "area": (l.get("sector") or {}).get("name"), "type": (l.get("type") or "").replace("_", " "),
                    "difficulty": None, "hours": (l.get("hours") or "").strip() or None, **({"night": True} if night else {}), **note_of(l.get("notes"))})
    for t in trails:
        if t.get("season") not in (None, "winter", "all") or t.get("include") is False:
            continue
        if t.get("type") not in (None, "alpine_trail", "terrain_park", "terrain_park_trail"):
            continue
        p = t.get("properties") or {}
        diff = "park" if (t.get("type", "").startswith("terrain_park") or p.get("terrain_parks")) else norm_diff(t.get("difficulty"))
        out.append({"name": t["name"].strip(), "kind": "run", "status": norm_status(t.get("status")),
                    "area": (t.get("sector") or {}).get("name"), "difficulty": diff,
                    "ex": t.get("difficulty") == "extreme_terrain",     # double black "EX": extreme terrain
                    "groomed": t.get("groom_status") not in (None, "", "not_groomed"), "glades": bool(p.get("gladed_trail")),
                    **note_of(t.get("notes"))})
    summary = {"night": any(x.get("night") for x in out)}
    try:  # newest snow report (inches)
        r = sorted(get_json(f"{base}/snow-reports"), key=lambda x: x.get("date", ""))[-1]
        c = r.get("computed") or {}
        summary = {**summary, "new_24h_in": _num(c.get("24_hour")), "base_depth_in": _num(r.get("base_depth")), "snow_at": _report_time(r.get("date"), "%Y-%m-%d %H:%M:%S")}
    except Exception:
        pass
    return out, summary


EPIC = "https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data/{}/{}/latest.json"
EPIC_DIFF = {"Green": "green", "Blue": "blue", "Black": "black", "DoubleBlack": "double", "Extreme": "double", "TerrainPark": "park"}
# Telluride's own words. Its painted map has one diamond on every run that the feed calls DoubleBlack, and two (or EX) on "extreme"
TELLURIDE_DIFF = {"Green": "green", "advanced_novice": "green", "Blue": "blue", "advanced_intermediate": "blueblack", "DoubleBlack": "black", "extreme": "double"}


def telluride_ran(now):
    """Telluride writes "Closed" for each lift when it stops in the afternoon, and gives no hours. So from 3 PM to 9:30 AM: the names of
    the lifts that ran on that ski day = open at the last look before 1 PM, from the project's list of all looks of the day."""
    if "09:30" <= now.strftime("%H:%M") < "15:00":
        return set()
    day = (now - timedelta(hours=10)).strftime("%Y-%m-%d")
    try:
        looks = [json.loads(x) for x in get_text(EPIC.format("telluride", "lifts").replace("latest.json", day + ".ndjson")).splitlines() if x]
    except Exception:                                   # no list: the word of the feed stays
        return set()
    last = {x["name"].strip(): x["status"] for x in looks if x["localTime"] < day + " 13:00"}       # the list goes from early to late
    return {k for k, st in last.items() if norm_status(st) == "open"}


def epic(name):
    """Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte, Park City, Telluride. Their own pages do not answer programs; the public project "Ski Run
    Scraper" saves their list of lifts and runs every 15 minutes, and their snow report (made once a day, about 5:30 AM)."""
    d = get_json(EPIC.format(name, "terrain"))
    try:
        r = get_json(EPIC.format(name, "snow"))
        when = r["lastUpdated"]
        m = re.search(r"(\w+ \d+, \d{4}) at (\d+:\d+ [AP]M)", when)       # Telluride: "2026-12-28T22:47:00.000Z", the time of the last look
        snow = {"new_24h_in": _num(r["snowfall"]["24hour_inches"]), "base_depth_in": _num(r["baseDepth"]["inches"]), "snow_at": _report_time(" ".join(m.groups()), "%B %d, %Y %I:%M %p") if m else _report_time(when, "%Y-%m-%dT%H:%M:%S.%f%z")}
    except Exception:                                   # no snow report: the lifts and runs still count
        snow = {}
    clock = datetime.now(ZoneInfo("America/Denver"))
    now, out, ran = clock.strftime("%H:%M"), [], telluride_ran(clock) if name == "telluride" else set()
    for a in d["GroomingAreas"]:
        area = a["Name"].strip()
        for l in a["Lifts"]:
            st, (t0, t1) = norm_status(l["Status"]), (l.get("OpenTime") or "08:30", l.get("CloseTime") or "16:00")
            # "Scheduled" = runs on the next ski day. Outside the lift's hours it is only stopped for the night.
            night = st == "expected" and not t0 <= now < t1 or st == "closed" and l["Name"].strip() in ran
            out.append({"name": l["Name"].strip(), "kind": "lift", "status": "open" if night else st, "area": area, "type": l.get("Type"),
                        "difficulty": None, "hours": f"{l['OpenTime']} – {l['CloseTime']}" if l.get("OpenTime") and l.get("CloseTime") else None,
                        **({"night": True} if night else {})})
        for t in a["Trails"]:
            if t["Difficulty"] == "Unknown" and re.search(r"\bGate\b", t["Name"]):       # Breckenridge lists its boundary gates too
                continue
            out.append({"name": t["Name"].strip(), "kind": "run", "status": "open" if t["IsOpen"] else "closed", "area": area,
                        "difficulty": (TELLURIDE_DIFF if name == "telluride" else EPIC_DIFF).get(t["Difficulty"]), "ex": t["Difficulty"] == "Extreme", "groomed": bool(t["IsGroomed"])})
    return out, {**snow, "as_of": re.sub(r"\.\d+", "", d["Date"]), "night": any(x.get("night") for x in out)}


LOVELAND_DIFF = {"beginner": "green", "more_difficult": "blue", "most_difficult": "black", "expert": "double", "terrainpark": "park"}


def loveland(page):
    """Loveland's public report page: for each lift a heading "Lift 2 - OPEN", then a table of its runs, with pictures for
    difficulty, status and grooming. A run below two lifts counts as open when one of them says so."""
    s = re.sub(r"\s+", " ", get_text(page))
    text = lambda h: html.unescape(re.sub(r"<[^>]+>", "", h)).strip()
    lifts, runs = [], {}
    for head, body in re.findall(r'<h2 id="tablepress-\d+-name"[^>]*>(.*?)</h2>.*?<tbody[^>]*>(.*?)</tbody>', s):
        m = re.fullmatch(r"(.*?)\s*[-–—]\s*(\w[\w ]*)", text(head))
        if not m:
            continue
        area = None
        for cells in (re.findall(r"<td[^>]*>(.*?)</td>", r) for r in re.findall(r"<tr[^>]*>(.*?)</tr>", body)):
            name = text(cells[2]) if len(cells) > 4 else ""
            if not name:
                continue
            area = area or text(cells[4]) or None
            icon = re.search(r"icon_(\w+?)\.png", cells[0])
            r = {"name": name, "kind": "run", "status": "open" if "icon_open" in cells[1] else "closed", "area": text(cells[4]) or None,
                 "difficulty": LOVELAND_DIFF.get(icon.group(1)) if icon else None, "groomed": "grooming" in cells[3]}
            old = runs.setdefault((r["area"], name), r)
            if r["status"] == "open" and old["status"] != "open":
                old.update(status="open", groomed=r["groomed"])
        name = m.group(1)
        lifts.append({"name": name.title() if name.isupper() else name, "kind": "lift", "status": norm_status(m.group(2)), "area": area, "type": None,
                      "difficulty": None, "hours": None})
    if not lifts or not runs:
        raise ValueError("the report page has changed")
    try:                                                # the heading of the snow report: "6:00 AM REPORT – December 23 2026"
        m = re.search(r"(\d+:\d\d [AP]M) REPORT\W+(?:#8211;\s*)?(\w+) (\d+),? (\d{4})", get_text("https://skiloveland.com/snow-report/"))
        at = _report_time(" ".join(m.groups()), "%I:%M %p %B %d %Y")
    except Exception:
        at = None
    snow = re.search(r'<table id="tablepress-1".*?<tbody[^>]*>.*?<td[^>]*>.*?</td>\s*<td[^>]*>(.*?)</td>', s)      # row: time, 24 h, ...
    return lifts + list(runs.values()), {"new_24h_in": _num(text(snow.group(1)).rstrip('"”″')) if snow else None, "base_depth_in": None, "snow_at": at}


ASPEN = "https://www.aspensnowmass.com/AspenSnowmass/{}/Feed?mountain={}"


def aspen(mountains):
    """The open feeds behind Aspen Snowmass's own report pages, per mountain: lifts, runs, snow. mountains = {name in the
    feed: name before the area names, or None}. "X (Lower)" becomes "Lower X", as OpenStreetMap writes it."""
    now, lifts, runs, snow = datetime.now(ZoneInfo("America/Denver")).strftime("%H:%M"), [], {}, []
    for m, label in mountains.items():
        ls = get_json(ASPEN.format("LiftStatus", m) + "&areas=&isSummer=False")["liftStatuses"]
        areas = get_json(ASPEN.format("GroomingReport", m))["areas"]
        rep = get_json(ASPEN.format("SnowReport", m))
        full = lambda a: f"{label}: {a}" if label else a
        for a in areas:
            if a["name"] == "Uphill Routes":
                continue
            for t in a["trails"]:
                name, d = re.sub(r"^(.*?)\s*\((Lower|Middle|Upper|West|East)\)$", r"\2 \1", t["name"].strip()), t["difficulty"].replace("-", " ")
                r = runs.setdefault((full(a["name"]), name), {"name": name, "kind": "run", "status": "closed", "area": full(a["name"]),
                                    "difficulty": norm_diff(d), "ex": d == "extreme", "groomed": False})
                if t["isOpen"]:                          # a few names are listed twice
                    r.update(status="open", groomed=r["groomed"] or bool(t["isGroomed"]))
        mine = []
        for l in ls:
            h = re.fullmatch(r"(\d+):(\d\d) ([AP])M - (\d+):(\d\d) ([AP])M", l["hoursOfOperation"] or "")
            t = [f"{int(h[i]) % 12 + 12 * (h[i + 2] == 'P'):02d}:{h[i + 1]}" for i in (1, 4)] if h else ["09:00", "16:00"]
            mine.append({"name": l["liftName"].strip(), "kind": "lift", "status": norm_status(l["status"]), "area": full(l["area"]), "type": None,
                         "difficulty": None, "hours": " – ".join(t) if h else None, "off": not t[0] <= now < t[1]})
        # After 4 pm Highlands writes "Closed" for every lift; the others leave the status of the day. Then a lift counts as
        # open (ran today) when its area has open runs, if this gives as many lifts as the resort's own report counts.
        if all(l["status"] == "closed" and l["off"] for l in mine):
            ran = [l for l in mine if any(r["status"] == "open" for (a, _), r in runs.items() if a == l["area"])]
            if len(ran) == rep["lifts"]["openCount"]:
                for l in ran:
                    l["status"] = "open"
        lifts += [{**{k: v for k, v in l.items() if k != "off"}, **({"night": True} if l["off"] and l["status"] == "open" else {})} for l in mine]
        snow.append([_num((rep.get(k) or {}).get("inches")) for k in ("snow24Hours", "snowBase")] + [_report_time(rep.get("lastUpdated"), "%I:%M %p %b %d, %Y")])
    most = lambda i: max((s[i] for s in snow if s[i] is not None), default=None)      # of several mountains: the highest number
    return lifts + list(runs.values()), {"night": any(x.get("night") for x in lifts), "new_24h_in": most(0), "base_depth_in": most(1),
                                          "snow_at": max((s[2] for s in snow if s[2] and s[0] == most(0)), default=None)}      # of the mountain with that number


SEATS = {2: "double", 3: "triple", 4: "quad", 6: "six", 8: "eight"}


def _lift(name, area, st, hours, night, kind=None, note=None):
    return {"name": name.strip(), "kind": "lift", "status": "open" if night else st, "area": area, "type": kind, "difficulty": None, "hours": hours,
            **({"night": True} if night else {}), **note_of(note)}


def alta(page):
    """Alta's public report page holds its data as JSON: for each lift its runs. A run below two lifts belongs to the first one.
    After the lifts stop, Alta closes everything and marks the runs groomed for the next day. Then a lift with such runs counts as open
    (planned), and so do these runs."""
    s = get_text(page)
    lifts, runs = [], {}
    d = json.JSONDecoder().raw_decode(s, s.index("window.Alta = ") + 14)[0]
    for l in d["liftStatus"]["lifts"]:
        hours = f"{l['opening_at']} – {l['closing_at']}" if l["opening_at"] and l["closing_at"] else None
        night = not l["open"] and _off(hours) and any(r["groomed"] for r in l["runs"])
        lifts.append(_lift(l["name"], l["name"], "open" if l["open"] else "closed", hours, night, SEATS.get(l["capacity"]), l["notes"]))
        for r in l["runs"]:
            up = bool(r["open"] or night and r["groomed"])
            old = runs.setdefault(r["name"].strip(), {"name": r["name"].strip(), "kind": "run", "status": "closed", "area": l["name"], "difficulty": norm_diff(r["difficulty"]) or r["difficulty"],
                                                      "groomed": bool(r["groomed"]), **note_of(r["notes"])})
            if up:
                old["status"] = "open"
    c = d.get("conditions") or {}
    return lifts + list(runs.values()), {"night": any(x.get("night") for x in lifts), "new_24h_in": _num(c.get("last24")), "base_depth_in": _num(c.get("base_depth")),
                                          "snow_at": _report_time(c.get("dated_at"), "%Y-%m-%d %H:%M:%S")}


def brighton(url):
    """The open feed behind Brighton's own report page: areas with lifts, runs and parks."""
    d, out = get_json(url), []
    for a in d["facilities"]["areas"]["area"]:
        many = lambda part, kind: (a.get(part) or {}).get(kind) or []
        for l in many("lifts", "lift"):
            st, hours = norm_status(l["status"]), f"{l['openTime']} – {l['closeTime']}" if l["openTime"] and l["closeTime"] else None
            fast = "high-speed " if "highspeed" in (l["featureIcons"] or []) else ""
            out.append(_lift(l["name"], a["name"], st, hours, st == "expected" and _off(hours), f"{fast}{SEATS[l['capacity']]} chair" if l["capacity"] in SEATS else l["type"], l["comment"]))
        parks = ((a.get("freestyleTerrain") or {}).get("parks") or {}).get("park") or []
        for t in many("trails", "trail") + parks:
            out.append({"name": t["name"].strip(), "kind": "run", "status": norm_status(t["status"]), "area": a["name"],
                        "difficulty": "park" if t in parks else norm_diff(t["difficultyIcon"]), "groomed": bool(t["groomed"]), **note_of(t["comment"])})
    w = d["currentConditions"]["resortLocations"]["location"][0]
    inch = lambda k: _num((w.get(k) or {}).get("inches"))
    return out, {"night": any(x.get("night") for x in out), "new_24h_in": inch("snow24Hours"), "base_depth_in": inch("base"),
                 "snow_at": _report_time(d.get("commentsUpdated"), "%Y-%m-%dT%H:%M:%S%z")}


BASIN_DIFF = {"easy": "green", "moderate": "blue", "difficult": "black", "most-difficult": "double", "terrain-park": "park"}


def snowbasin(page):
    """Snowbasin's public report page: one table of lifts, then a table of runs for each area, with pictures for difficulty and status.
    At night it keeps the status of the day."""
    s = re.sub(r"\s+", " ", get_text(page))
    text = lambda h: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h))).strip()
    lifts, runs = [], []
    for head, body in re.findall(r'<h3 class="accordion__heading"><a[^>]*>(.*?)<span.*?</h3>(.*?)(?=<h3 class="accordion__heading">|$)', s):
        area = text(head)
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", body):
            c = re.findall(r"<td[^>]*>(.*?)</td>", row)
            if area == "Lifts" and len(c) == 4:
                st, hours = norm_status(text(c[2])), text(c[3]) or None
                lifts.append(_lift(text(c[0]), "Lifts", st, hours, st == "open" and _off(hours), text(c[1])))
            elif area not in ("Lifts", "Access Gates") and len(c) == 4 and (icon := re.search(r"mc__icon-([\w-]+)", c[0])):
                runs.append({"name": text(c[0]), "kind": "run", "status": norm_status(text(c[1])), "area": area, "difficulty": BASIN_DIFF.get(icon.group(1)),
                             "groomed": "mc__icon-groomed" in c[2] + c[3]})
    if not lifts or not runs:
        raise ValueError("the report page has changed")
    number = lambda word: next((_num(m) for m in re.findall(r'mc__num-sm">([\d.]+)(?:(?!mc__num-sm).)*?mc__h4">' + word, s)), None)
    m, at = re.search(r"Last Updated: (\w{3})\w* (\d+) (\d+:\d\d [AP]M)", s), None
    if m:                                               # without the year: the newest one that is not in the future
        y = datetime.now(ZoneInfo("America/Denver")).year
        at = max((t for t in (_report_time(f"{m[1]} {m[2]} {y - k} {m[3]}", "%b %d %Y %I:%M %p") for k in (0, 1)) if t and t[:10] <= datetime.now(timezone.utc).strftime("%Y-%m-%d")), default=None)
    return lifts + runs, {"night": any(x.get("night") for x in lifts), "new_24h_in": number("24 hours"), "base_depth_in": number("Base"), "snow_at": at}


def powdermountain(url):
    """The open feed behind Powder Mountain's own report page. "FORECAST" = open on this or the next ski day. Its gates are left out."""
    d, out = get_json(url), []
    say = {"FORECAST": "expected", "OPEN": "open", "DELAYED": "hold"}
    for a in d["status"]["sectorsData"]:
        area = a["name"].strip()
        for x in a.get("lifts", []) + a.get("trails", []):
            if x.get("trailType") == "GATE":
                continue
            t = (x.get("openingTimesTh") or [{}])[0]
            hours = f"{t['beginTime']} – {t['endTime']}" if t.get("beginTime") and t.get("endTime") else None
            st = say.get(x["openingStatus"], norm_status(x["openingStatus"]))
            night = st == "expected" and _off(hours)
            if x["type"] == "SKI_LIFT":
                seats = SEATS.get((x.get("capacity") or {}).get("value"))
                word = f"{'high-speed ' if x['liftType'].startswith('DETACHABLE') else ''}{seats} chair" if seats and "CHAIR" in x["liftType"] else x["liftType"].replace("_", " ").capitalize()
                out.append(_lift(x["name"], area, st, hours, night, word))
            else:
                out.append({"name": x["name"].strip(), "kind": "run", "status": "open" if night else st, "area": area, "difficulty": norm_diff(None, x["trailLevel"]),
                            "groomed": "GROOMED" in (x.get("groomingStatus") or "") and "NOT" not in x["groomingStatus"]})
    w = d["conditions"]["currentSnow"]
    inch = lambda k: _num((w.get(k) or {}).get("countryValue"))
    return out, {"night": any(x.get("night") for x in out), "new_24h_in": inch("freshSnowFallDepth24H"), "base_depth_in": inch("snowTotalDepth"), "snow_at": _report_time(re.sub(r"\.\d+", "", w.get("lastModified") or ""), "%Y-%m-%dT%H:%M:%S%z")}


def _today_hours(words):
    """Sundance: "Daily: 9:00am - 4:30pm, Mon/Wed/Fri/Sat: 4:30pm - 9:00pm" -> today "9:00am – 9:00pm"; on a day without hours: the first ones."""
    parts = re.findall(r"([^,:]+): (\d+:\d\d[ap]m) [-–] (\d+:\d\d[ap]m)", words)
    day = datetime.now(ZoneInfo("America/Denver")).strftime("%a")
    own = [p for p in parts if "Daily" in p[0] or day in p[0]] or parts[:1]
    return f"{own[0][1]} – {own[-1][2]}" if own else None


def sundance(page):
    """Sundance's public report page: tables of lifts, trails (with a row for each area) and terrain parks. The gates are left out.
    It keeps the status of the day at night, says nothing about grooming, and gives no time: "Snow totals are updated daily at 5 AM"."""
    s = re.sub(r"\s+", " ", get_text(page))
    text = lambda h: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h))).strip()
    lifts, runs, area = [], [], None
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", s):
        if "rowgroup" in row:
            area = text(row)
        kind, c = re.search(r'data-status="(lift-status|grooming|terrain-parks)\.', row), [text(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", row)]
        if not kind or re.search(r" Gate \d$", c[0]):
            continue
        st = norm_status(c[1])
        if kind[1] == "lift-status":
            hours = _today_hours(c[2])
            lifts.append(_lift(c[0], "Lifts", st, hours, st == "open" and _off(hours)))
        elif kind[1] == "grooming":
            runs.append({"name": c[0], "kind": "run", "status": st, "area": area, "difficulty": re.search(r"difficulty-indicator--(\w+)", row)[1], "groomed": False})
        else:                                           # the park on the run Stampede is not the run
            runs.append({"name": c[0] + " Park", "kind": "run", "status": st, "area": "Terrain Parks", "difficulty": "park", "groomed": False})
    if not lifts or not runs:
        raise ValueError("the report page has changed")
    number = lambda k: next((_num(m) for m in re.findall(rf'data-lookup="snow-weather\.{k}_snow">([\d.]+)<', s)), None)
    return lifts + runs, {"night": any(x.get("night") for x in lifts), "new_24h_in": number("24hr"), "base_depth_in": number("base"), "snow_at": None}


def monarch(page):
    """Monarch's public conditions page: a table of lifts, then a table of trails for each area, all with their column in data-label.
    It gives no hours of the lifts. One diamond is a drawing, two diamonds are a picture."""
    s = re.sub(r"\s+", " ", get_text(page))
    text = lambda h: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h))).strip()
    area, items = "Lifts", []
    for head, row in re.findall(r"<h\d[^>]*>(.*?)</h\d>|<tr[^>]*>(.*?)</tr>", s):
        area = text(head) or area
        c = dict(re.findall(r'<td[^>]*data-label="([^"]+)"[^>]*>(.*?)</td>', row))
        if "Lift Name" in c:
            items.append(_lift(text(c["Lift Name"]), "Lifts", norm_status(text(c["Status"])), None, False, None))
        elif "Trail" in c:
            name, _, more = text(c["Trail"]).partition(" (")          # "Butterfly ( Lessons Only )"
            d = c["Difficulty"]
            items.append({"name": name, "kind": "run", "status": norm_status(text(c["Status"])), "area": area.removesuffix(" Terrain"),
                          "difficulty": "green" if "<circle" in d else "blue" if "<rect" in d else "park" if "<ellipse" in d else "double" if "<img" in d else "black" if "<path" in d else None,
                          "groomed": "<svg" in c["Groomed"], **note_of(more.strip(" )"))})
    if not any(x["kind"] == "lift" for x in items) or not any(x["kind"] == "run" for x in items):
        raise ValueError("the conditions page has changed")
    snow = dict(zip(*[[text(x) for x in re.findall(rf"<{t}[^>]*>(.*?)</{t}>", m)] for m in [s[s.rfind("<thead", 0, s.find("Overnight")):s.find("Season total")]] for t in ("td", "th")]))
    at = re.search(r"Last Updated: (\w+ \d+, \d{4}) - (\d+:\d\d [AP]M)", s)
    number = lambda k: _num((snow.get(k) or "").rstrip('"”″'))
    return items, {"new_24h_in": number("24 hours"), "base_depth_in": number("Base"), "snow_at": _report_time(" ".join(at.groups()), "%B %d, %Y %I:%M %p") if at else None}


def resort_status(cfg):
    kind, arg = cfg["feed"]
    return {"mtnpowder": mtnpowder, "powdr": powdr, "epic": epic, "loveland": loveland, "aspen": aspen, "alta": alta, "brighton": brighton,
            "snowbasin": snowbasin, "powdermountain": powdermountain, "sundance": sundance, "monarch": monarch}[kind](arg)


# ---------- weather.gov ----------
def weather(lat, lon):
    pt = get_json(f"https://api.weather.gov/points/{lat:.4f},{lon:.4f}")["properties"]
    daily = get_json(pt["forecast"])["properties"]
    hourly = get_json(pt["forecastHourly"])["properties"]
    grid = get_json(pt["forecastGridData"])["properties"]
    elev_m = (daily.get("elevation") or {}).get("value")

    periods = [{"name": p["name"], "start": p["startTime"], "end": p["endTime"], "day": p["isDaytime"],
                "detail": p["detailedForecast"]} for p in daily["periods"]]

    # Hourly series for the whole forecast (about 7 days) from the grid data. The hourly
    # forecast ends a few hours earlier; it only adds a short text ("Light Snow") per hour.
    g = lambda k: _hourly_series((grid.get(k) or {}).get("values", []))
    temp, feel, wind, gust = g("temperature"), g("apparentTemperature"), g("windSpeed"), g("windGust")
    sky, wdir = g("skyCover"), g("windDirection")
    short = {_t(p["startTime"]): p["shortForecast"] for p in hourly["periods"]}
    now = _t(datetime.now(timezone.utc).isoformat())
    f = lambda c: round(c * 9 / 5 + 32)
    mph = lambda k: round(k * 0.621371)
    hours = [{
        "t": datetime.fromtimestamp(t, timezone.utc).isoformat(), "temp_f": f(temp[t]),
        "feel_f": f(feel[t]) if t in feel else None, "wind_mph": mph(wind.get(t, 0)),
        "gust_mph": mph(gust[t]) if t in gust else None, "dir": _compass(wdir.get(t)),
        "sky": round(sky[t]) if t in sky else None, "short": short.get(t),
    } for t in sorted(temp) if t >= now]

    # Snow comes as blocks (6 h each at present). A block's number is the TOTAL new snow in that block.
    snow = [{"t": v["validTime"].split("/")[0], "h": max(1, _dur_hours(v["validTime"].split("/")[1])),
             "in": round((v["value"] or 0) / 25.4, 1)}
            for v in (grid.get("snowfallAmount") or {}).get("values", [])]
    snow = [x for x in snow if _t(x["t"]) + 3600 * x["h"] > now]

    return {"lat": lat, "lon": lon, "elev_ft": round(elev_m * 3.28084) if elev_m else None,
            "periods": periods, "hourly": hours, "snow": snow,
            "grid": pt["forecastGridData"],              # web/direct.js asks here for a newer forecast
            "link": f"https://forecast.weather.gov/MapClick.php?lat={lat}&lon={lon}"}


def _t(iso):
    """ISO time -> UTC timestamp rounded down to the hour."""
    t = datetime.fromisoformat(iso).astimezone(timezone.utc)
    return int(t.replace(minute=0, second=0, microsecond=0).timestamp())


def _dur_hours(d):
    """ISO 8601 duration like 'PT6H' or 'P1DT6H' -> hours."""
    m = re.match(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?)?", d)
    return int(m.group(1) or 0) * 24 + int(m.group(2) or 0) if m else 1


def _hourly_series(values):
    """Grid data come as (start/duration, value) intervals -> {hour: value}."""
    out = {}
    for v in values:
        if v["value"] is None:
            continue
        start, dur = v["validTime"].split("/")
        t0 = _t(start)
        for k in range(max(1, _dur_hours(dur))):
            out[t0 + 3600 * k] = v["value"]
    return out


def _compass(deg):
    if deg is None:
        return ""
    return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][round(deg / 45) % 8]
