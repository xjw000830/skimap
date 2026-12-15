"""Fetch live lift/run status (resort feeds) and forecasts (weather.gov).

Every resort is turned into the same simple form:
    {"name", "kind": "lift"|"run", "status": "open"|"closed"|"hold"|"expected",
     "difficulty": "green"|"blue"|"blueblack"|"black"|"double"|"park"|None, "area", "groomed", "hours", "type"}
"""
import json, re, urllib.request
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

UA = "SkiPrepPage/0.1 (personal use)"


def get_json(url, headers=None, timeout=30):
    h = {"User-Agent": UA, "Accept": "application/json, application/geo+json"}
    h.update(headers or {})
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
        return json.load(r)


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
                        "hours": _hours_today(l.get("Hours")), **({"night": True} if night else {})})
        for t in a.get("Trails", []):
            park = "terrain park" in a["Name"].lower()   # not "Winter Park"!
            out.append({"name": t["Name"].strip(), "kind": "run", "status": norm_status(t.get("StatusEnglish") or t.get("Status")),
                        "area": a["Name"].strip(), "difficulty": "park" if park else norm_diff(t.get("Difficulty"), t.get("TrailIcon")),
                        "groomed": t.get("Grooming") == "Yes", "moguls": t.get("Moguls") == "Yes", "glades": t.get("Glades") == "Yes",
                        "ex": re.sub(r"[^a-z]", "", (t.get("TrailIcon") or "").lower()) == "extremeterrain"})
    snow = d.get("SnowReport", {})

    def pick(field):  # first area (summit, mid, base) that reports this value
        for a in ("SummitArea", "MidMountainArea", "BaseArea"):
            v = _num((snow.get(a) or {}).get(field))
            if v is not None:
                return v
        return None

    summary = {"night": any(x.get("night") for x in out),
               "new_24h_in": pick("Last24HoursIn"), "base_depth_in": pick("BaseIn")}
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
        out.append({"name": l["name"].strip(), "kind": "lift", "status": norm_status(l.get("status")),
                    "area": (l.get("sector") or {}).get("name"), "type": (l.get("type") or "").replace("_", " "),
                    "difficulty": None, "hours": l.get("hours") or None})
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
                    "groomed": t.get("groom_status") not in (None, "", "not_groomed"), "glades": bool(p.get("gladed_trail"))})
    summary = {}
    try:  # newest snow report (inches)
        r = sorted(get_json(f"{base}/snow-reports"), key=lambda x: x.get("date", ""))[-1]
        c = r.get("computed") or {}
        summary = {"new_24h_in": _num(c.get("24_hour")), "base_depth_in": _num(r.get("base_depth"))}
    except Exception:
        pass
    return out, summary


def resort_status(cfg):
    kind, arg = cfg["feed"]
    return mtnpowder(arg) if kind == "mtnpowder" else powdr(arg)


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
