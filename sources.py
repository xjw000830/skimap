"""Fetch live lift/run status (resort feeds) and forecasts (weather.gov).

Every resort is turned into the same simple form:
    {"name", "kind": "lift"|"run", "status": "open"|"closed"|"hold"|"expected",
     "difficulty": "green"|"blue"|"blueblack"|"black"|"double"|"park"|None, "area", "groomed", "hours", "type", "note"}
"""
import html, json, re, urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

UA = "SkiPrepPage/0.1 (personal use)"


def get_text(url, accept="text/html", timeout=30):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept}), timeout=timeout) as r:
        return r.read().decode()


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
        "terrainpark": "park", "park": "park"}


def norm_diff(word, icon=None):
    if icon:
        i = re.sub(r"[^a-z]", "", icon.lower())
        if i in ICON:
            return ICON[i]
    w = (word or "").lower().strip()
    return DIFF.get(w, DIFF.get(w.replace(" ", "_")))


# ---------- resort feeds ----------
def mtnpowder(resort_id):
    d = get_json(f"https://mtnpowder.com/feed?resortId={resort_id}")
    out = []
    skip_areas = ("food", "services", "activities", "snowshoe", "boundary", "uphill")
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
               "new_24h_in": pick("Last24HoursIn"), "base_depth_in": pick("BaseIn"), "snow_day": _day(snow.get("LastUpdate"))}
    return out, summary


def _hours_today(h):
    if not isinstance(h, dict):
        return None
    day = h.get(datetime.now(ZoneInfo("America/Denver")).strftime("%A"))
    return f"{day['Open']} – {day['Close']}" if isinstance(day, dict) and day.get("Open") else None


def _day(s):
    """The day of the resort's snow report, "2026-12-21", or None. The page looks for snow after 5 AM on that day (sensorSnow in web/app.js)."""
    return s[:10] if re.match(r"\d{4}-\d\d-\d\d", s or "") else None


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
        out.append({"name": l["name"].strip(), "kind": "lift", "status": norm_status(l.get("status")),
                    "area": (l.get("sector") or {}).get("name"), "type": (l.get("type") or "").replace("_", " "),
                    "difficulty": None, "hours": l.get("hours") or None, **note_of(l.get("notes"))})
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
    summary = {}
    try:  # newest snow report (inches)
        r = sorted(get_json(f"{base}/snow-reports"), key=lambda x: x.get("date", ""))[-1]
        c = r.get("computed") or {}
        summary = {"new_24h_in": _num(c.get("24_hour")), "base_depth_in": _num(r.get("base_depth")), "snow_day": _day(r.get("date"))}
    except Exception:
        pass
    return out, summary


EPIC = "https://raw.githubusercontent.com/jacobschulman/ski-run-scraper/main/data/{}/{}/latest.json"
EPIC_DIFF = {"Green": "green", "Blue": "blue", "Black": "black", "DoubleBlack": "double", "Extreme": "double", "TerrainPark": "park"}


def epic(name):
    """Vail, Beaver Creek, Breckenridge, Keystone, Crested Butte. Their own pages do not answer programs; the public project "Ski Run
    Scraper" saves their list of lifts and runs every 15 minutes, and their snow report (made once a day, about 5:30 AM)."""
    d = get_json(EPIC.format(name, "terrain"))
    try:
        r = get_json(EPIC.format(name, "snow"))
        m = re.search(r"(\w+ \d+, \d{4}) at (\d+:\d+ [AP]M)", r["lastUpdated"])
        at = datetime.strptime(" ".join(m.groups()), "%B %d, %Y %I:%M %p").replace(tzinfo=ZoneInfo("America/Denver"))
        snow = {"new_24h_in": _num(r["snowfall"]["24hour_inches"]), "base_depth_in": _num(r["baseDepth"]["inches"]), "snow_at": at.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"), "snow_day": at.strftime("%Y-%m-%d")}
    except Exception:                                   # no snow report: the lifts and runs still count
        snow = {}
    now, out = datetime.now(ZoneInfo("America/Denver")).strftime("%H:%M"), []
    for a in d["GroomingAreas"]:
        area = a["Name"].strip()
        for l in a["Lifts"]:
            st, (t0, t1) = norm_status(l["Status"]), (l.get("OpenTime") or "08:30", l.get("CloseTime") or "16:00")
            # "Scheduled" = runs on the next ski day. Outside the lift's hours it is only stopped for the night.
            night = st == "expected" and not t0 <= now < t1
            out.append({"name": l["Name"].strip(), "kind": "lift", "status": "open" if night else st, "area": area, "type": l.get("Type"),
                        "difficulty": None, "hours": f"{l['OpenTime']} – {l['CloseTime']}" if l.get("OpenTime") and l.get("CloseTime") else None,
                        **({"night": True} if night else {})})
        for t in a["Trails"]:
            if t["Difficulty"] == "Unknown" and re.search(r"\bGate\b", t["Name"]):       # Breckenridge lists its boundary gates too
                continue
            out.append({"name": t["Name"].strip(), "kind": "run", "status": "open" if t["IsOpen"] else "closed", "area": area,
                        "difficulty": EPIC_DIFF.get(t["Difficulty"]), "ex": t["Difficulty"] == "Extreme", "groomed": bool(t["IsGroomed"])})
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
    snow = re.search(r'<table id="tablepress-1".*?<tbody[^>]*>.*?<td[^>]*>.*?</td>\s*<td[^>]*>(.*?)</td>', s)      # row: time, 24 h, ...
    return lifts + list(runs.values()), {"new_24h_in": _num(text(snow.group(1)).rstrip('"”″')) if snow else None, "base_depth_in": None}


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
        snow.append([_num((rep.get(k) or {}).get("inches")) for k in ("snow24Hours", "snowBase")])
    most = lambda i: max((s[i] for s in snow if s[i] is not None), default=None)      # of several mountains: the highest number
    return lifts + list(runs.values()), {"night": any(x.get("night") for x in lifts), "new_24h_in": most(0), "base_depth_in": most(1)}


def resort_status(cfg):
    kind, arg = cfg["feed"]
    return {"mtnpowder": mtnpowder, "powdr": powdr, "epic": epic, "loveland": loveland, "aspen": aspen}[kind](arg)


# ---------- weather.gov ----------
def depth(station):
    """Snow depth of each hour of the last 2 days at a SNOTEL sensor: [[time in ms, inches], ...]. The same as depth in web/direct.js."""
    winter, now = timezone(timedelta(hours=-7)), datetime.now(timezone.utc)            # its clock is always winter time
    day = lambda h: (now + timedelta(hours=h)).astimezone(winter).strftime("%Y-%m-%d")
    s = json.loads(get_text("https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?elements=SNWD&duration=HOURLY"
                            f"&stationTriplets={station}:CO:SNTL&beginDate={day(-48)}&endDate={day(24)}", "application/json", timeout=8))
    values = s[0]["data"][0]["values"] if s and s[0].get("data") else []
    out = [[int(datetime.strptime(v["date"], "%Y-%m-%d %H:%M").replace(tzinfo=winter).timestamp() * 1000), v["value"]]
           for v in values if v.get("value") is not None]
    return [x for x in out if x[0] <= now.timestamp() * 1000]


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
